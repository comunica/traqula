import { AstCoreFactory } from '../AstCoreFactory.js';
import type { Localized, SourceLocationInlinedSource } from '../types.js';
import { traqulaIndentation, traqulaNewlineAlternative } from '../utils.js';
import type { GenRuleMap } from './builderTypes.js';
import type { GeneratorRule, RuleDefArg } from './generatorTypes.js';

export interface GeneratorContext {
  [traqulaIndentation]?: number;
  [traqulaNewlineAlternative]?: string;
}

/**
 * An ENSURE that still waits for the next print:
 * either the string registered through ENSURE,
 * or the alternatives registered through ENSURE_EITHER (the first one is printed when none is present).
 */
type PendingEnsure = string | readonly string[];

/**
 * The alternatives PRINT_WORD ensures around each word.
 */
const spaceOrNewline: readonly string[] = [ ' ', '\n' ];

/**
 * The implementation of a generator rule, as created by its gImpl.
 */
type RuleImplementation<Context> = (ast: any, context: Context, ...args: any[]) => void;

const codePointTab = 9;
const codePointNewline = 10;
const codePointSpace = 32;

/**
 * Whether the given code point is a space or a newline.
 * @param codePoint the code point, or undefined when there is no character
 * @return whether the character is ' ' or '\n'
 */
function isSpaceOrNewline(codePoint: number | undefined): boolean {
  return codePoint === codePointSpace || codePoint === codePointNewline;
}

/**
 * Join the arguments of a print or ENSURE call, without allocating a new string for a single string argument.
 * @param args the arguments of the call
 * @return the arguments joined into one string
 */
function joinArguments(args: unknown[]): string {
  return args.length === 1 && typeof args[0] === 'string' ? args[0] : args.join('');
}

export class DynamicGenerator<Context, Names extends string, RuleDefs extends GenRuleMap<Names>> {
  protected readonly factory = new AstCoreFactory();
  protected __context: Context | undefined = undefined;
  protected origSource = '';
  /**
   * Reference to the latest SourceLocationInlinedSource this generator handled (used for idempotency)
   * @protected
   */
  protected handledInlineSource: SourceLocationInlinedSource | undefined;
  protected generatedUntil = 0;
  /**
   * The ENSUREs registered since the last print, handled in order when something is printed.
   * Kept as data instead of closures, so registering an ENSURE does not allocate.
   */
  protected readonly toEnsure: PendingEnsure[] = [];
  /**
   * Should not contain empty strings
   * @protected
   */
  protected readonly stringBuilder: string[] = [];
  /**
   * The implementation of each rule, created once so that generating a node does not create it again.
   */
  protected readonly implementations: Record<string, RuleImplementation<Context>> = Object.create(null);

  public constructor(rules: RuleDefs) {
    const helpers: RuleDefArg = {
      SUBRULE: this.subrule,
      PRINT: this.print,
      ENSURE: this.ensure,
      ENSURE_EITHER: this.ensureEither,
      NEW_LINE: this.newLine,
      HANDLE_LOC: this.handleLoc,
      CATCHUP: this.catchup,

      PRINT_WORD: this.printWord,
      PRINT_WORDS: this.printWords,
      PRINT_ON_EMPTY: this.printOnEmpty,
      PRINT_ON_OWN_LINE: this.printOnOwnLine,
    };
    // eslint-disable-next-line ts/no-unnecessary-type-assertion
    for (const rule of <GeneratorRule[]> Object.values(rules)) {
      this.implementations[rule.name] = rule.gImpl(helpers);
      // Define function implementation
      this[<keyof (typeof this)> rule.name] =
        <any> ((input: any, context: Context & { origSource: string; offset?: number }, args: any) => {
          this.stringBuilder.length = 0;
          this.toEnsure.length = 0;
          this.origSource = context.origSource;
          this.generatedUntil = context?.offset ?? 0;
          this.handledInlineSource = undefined;
          this.setContext(context);

          this.subrule(rule, input, args);

          this.catchup(this.origSource.length);
          this.handleEnsured('');

          return this.stringBuilder.join('');
        });
    }
  }

  public setContext(context: Context): void {
    this.__context = context;
  }

  protected getSafeContext(): Context & GeneratorContext {
    return <Context & GeneratorContext> this.__context;
  }

  protected readonly subrule: RuleDefArg['SUBRULE'] = (rule, ast, ...args) => {
    const implementation = this.implementations[rule.name];
    if (!implementation) {
      throw new Error(`Rule ${rule.name} not found`);
    }

    const context = this.getSafeContext();
    // Source and autoGenerate locations are handled like handleLoc does, without creating a closure for each node.
    if (!this.factory.isLocalized(ast) || ast.loc.sourceLocationType === 'autoGenerate') {
      implementation(ast, context, ...args);
    } else if (ast.loc.sourceLocationType === 'source') {
      const loc = ast.loc;
      this.catchup(loc.start);
      implementation(ast, context, ...args);
      this.catchup(loc.end);
    } else {
      this.generateThroughHandleLoc(implementation, ast, context, ...args);
    }
  };

  /**
   * Generate a node through handleLoc, for the location types SUBRULE does not handle itself.
   * Kept apart from SUBRULE, so SUBRULE does not capture its arguments in a closure and can forward them as is.
   * @param implementation the implementation of the rule to generate
   * @param ast the node to generate
   * @param context the generator context
   * @param args the extra arguments given to SUBRULE
   */
  private generateThroughHandleLoc(
    implementation: RuleImplementation<Context>,
    ast: Localized,
    context: Context,
    ...args: unknown[]
  ): void {
    this.handleLoc(ast, () => implementation(ast, context, ...args));
  }

  protected readonly handleLoc: RuleDefArg['HANDLE_LOC'] = (localized, handle) => {
    const loc = localized.loc;
    switch (loc.sourceLocationType) {
      case 'noMaterialize':
        return;
      case 'stringReplace':
        this.catchup(loc.start);
        this.printString(loc.newSource);
        this.generatedUntil = loc.end;
        return;
      case 'nodeReplace':
        this.catchup(loc.start);
        this.generatedUntil = loc.end;
        return handle();
      case 'source': {
        this.catchup(loc.start);
        const ret = handle();
        this.catchup(loc.end);
        return ret;
      }
      case 'inlinedSource': {
        // Idempotence: calling handleLoc on the same AST multiple times should be the same as doing it once.
        if (this.handledInlineSource === loc) {
          return handle();
        }
        this.handledInlineSource = loc;
        // Like normal, catch up until the start of what this node represents.
        this.catchup(loc.start);
        // Save pointer location of current source and register new source.
        const origSource = this.origSource;
        const origPointer = this.generatedUntil;
        this.origSource = loc.newSource;
        this.generatedUntil = 0;
        // Catchup the new source to where this node starts representing the source.
        this.catchup(loc.startOnNew);

        const ret = this.handleLoc(loc, handle);

        // Catchup so the entire new source is generated outside what this node represents.
        this.generatedUntil = loc.endOnNew;
        this.catchup(this.origSource.length);
        // Recover the original source and register that you generated the range of this node.
        this.origSource = origSource;
        this.generatedUntil = Math.max(origPointer, loc.end);
        return ret;
      }
      // AutoGenerate
      default:
        return handle();
    }
  };

  /**
   * Catchup until, excluding
   */
  protected readonly catchup: RuleDefArg['CATCHUP'] = (until) => {
    const start = this.generatedUntil;
    if (start < until) {
      this.printString(this.origSource.slice(start, until));
    }
    this.generatedUntil = Math.max(this.generatedUntil, until);
  };

  /**
   * Handle the pending ENSUREs in the order they were registered, then clear them.
   * @param willPrint the string that will be printed next
   */
  private handleEnsured(willPrint: string): void {
    const pending = this.toEnsure;
    if (pending.length === 0) {
      return;
    }
    for (const ensured of pending) {
      if (ensured === spaceOrNewline) {
        if (!isSpaceOrNewline(willPrint.codePointAt(0)) && !isSpaceOrNewline(this.lastCodePoint())) {
          this.stringBuilder.push(' ');
        }
      } else if (typeof ensured === 'string') {
        if (!willPrint.startsWith(ensured) && !this.doesEndWith(ensured)) {
          this.stringBuilder.push(ensured);
        }
      } else if (!DynamicGenerator.startsWithEither(willPrint, ensured) && !this.endsWithEither(ensured)) {
        this.stringBuilder.push(ensured[0]);
      }
    }
    pending.length = 0;
  }

  /**
   * Register an ENSURE that will be handled on the next print.
   * @param toEnsure the string to ensure, or the alternatives of an ENSURE_EITHER
   */
  private registerEnsure(toEnsure: PendingEnsure): void {
    // An ENSURE equal to the one registered right before it is always satisfied once that one is handled.
    if (this.toEnsure.at(-1) !== toEnsure) {
      this.toEnsure.push(toEnsure);
    }
  }

  /**
   * Handle the pending ENSUREs and append the given string to the output, unless it is empty.
   * @param toPrint the string to print
   */
  private printString(toPrint: string): void {
    this.handleEnsured(toPrint);
    if (toPrint.length > 0) {
      this.stringBuilder.push(toPrint);
    }
  }

  protected readonly print: RuleDefArg['PRINT'] = (...args) => {
    this.printString(joinArguments(args));
  };

  /**
   * Whether the generated output ends with the given string.
   * Compares against the tail entries of the stringBuilder without concatenating them.
   */
  private doesEndWith(subsStr: string): boolean {
    const builder = this.stringBuilder;
    let remaining = subsStr.length;
    for (let index = builder.length - 1; index >= 0 && remaining > 0; index--) {
      const entry = builder[index];
      const part = subsStr.slice(Math.max(remaining - entry.length, 0), remaining);
      if (!entry.endsWith(part)) {
        return false;
      }
      remaining -= part.length;
    }
    return remaining === 0;
  }

  /**
   * Whether the generated output ends with one of the given strings.
   * @param alternatives the strings to check
   * @return whether one of them matches
   */
  private endsWithEither(alternatives: readonly string[]): boolean {
    for (const alternative of alternatives) {
      if (this.doesEndWith(alternative)) {
        return true;
      }
    }
    return false;
  }

  /**
   * Whether the given string starts with one of the given alternatives.
   * @param str the string to check
   * @param alternatives the possible prefixes
   * @return whether one of them matches
   */
  private static startsWithEither(str: string, alternatives: readonly string[]): boolean {
    for (const alternative of alternatives) {
      if (str.startsWith(alternative)) {
        return true;
      }
    }
    return false;
  }

  /**
   * The code point the generated output ends with, read from the last stringBuilder entry (never empty).
   * @return the code point, or undefined when nothing was generated yet
   */
  private lastCodePoint(): number | undefined {
    const last = this.stringBuilder.at(-1);
    return last?.codePointAt(last.length - 1);
  }

  protected readonly ensure: RuleDefArg['ENSURE'] = (...args) => {
    // Check whether already present
    const toEnsure = joinArguments(args);
    if (!this.doesEndWith(toEnsure)) {
      this.registerEnsure(toEnsure);
    }
  };

  protected readonly ensureEither: RuleDefArg['ENSURE_EITHER'] = (...args) => {
    if (args.length === 1) {
      this.ensure(...args);
    } else if (args.length > 1 &&
      // Not already matched?
      !this.endsWithEither(args)) {
      this.registerEnsure(args);
    }
  };

  /**
   * Same as ENSURE_EITHER(' ', '\n'), without allocating an array of arguments.
   */
  private ensureSpaceOrNewline(): void {
    if (!isSpaceOrNewline(this.lastCodePoint())) {
      this.registerEnsure(spaceOrNewline);
    }
  }

  private static isBlank(codePoint: number | undefined): boolean {
    return codePoint === codePointSpace || codePoint === codePointTab;
  }

  /**
   * Remove trailing spaces and tabs from the generated output.
   * Only looks at the tail of the stringBuilder, so the cost does not depend on the size of the output.
   */
  private pruneEndingBlanks(): void {
    const builder = this.stringBuilder;
    let index = builder.length - 1;
    let end = 0;
    for (; index >= 0; index--) {
      const entry = builder[index];
      end = entry.length;
      while (end > 0 && DynamicGenerator.isBlank(entry.codePointAt(end - 1))) {
        end--;
      }
      if (end > 0) {
        break;
      }
    }
    if (this.toEnsure.length === 0 && index >= 0 && index === builder.length - 1 && end === builder[index].length) {
      // Nothing to prune and no ENSURE to handle: printing the last entry again would not change anything.
      return;
    }
    const trimmed = index >= 0 ? builder[index].slice(0, end) : '';
    // Pop instead of setting the length: cheaper, and keeps the backing store.
    const newLength = index > 0 ? index : 0;
    while (builder.length > newLength) {
      builder.pop();
    }
    // Like a regular print: pending ENSUREs are handled before the trimmed entry is added again.
    this.printString(trimmed);
  }

  /**
   * Whether the generated output ends with a newline.
   */
  private endsWithNewline(): boolean {
    return this.lastCodePoint() === codePointNewline;
  }

  protected readonly newLine: RuleDefArg['NEW_LINE'] = (arg) => {
    const context = this.getSafeContext();
    const indentation = context[traqulaIndentation] ?? 0;
    const force = arg?.force ?? false;
    if (indentation < 0) {
      const newlineAlternative = context[traqulaNewlineAlternative];
      if (newlineAlternative !== undefined &&
        // If we force, it means we would print \n no matter. - otherwise check whether we have printed the char
        (force || !this.doesEndWith(newlineAlternative))) {
        this.printString(newlineAlternative);
      }
      return;
    }
    this.pruneEndingBlanks();
    if (force || !this.endsWithNewline()) {
      // Pointer not on empty newline, print newline.
      this.printString(`\n${' '.repeat(indentation)}`);
    } else {
      // Pointer is on empty newline (trailing blanks were pruned above) -> set correct indentation
      this.printString(' '.repeat(indentation));
    }
  };

  /**
   * Print a single string as a word: ensure a space or newline before and after it.
   * @param word the word to print
   */
  private printWordString(word: string): void {
    this.ensureSpaceOrNewline();
    this.printString(word);
    this.ensureSpaceOrNewline();
  }

  private readonly printWord: RuleDefArg['PRINT_WORD'] = (...args) => {
    this.printWordString(joinArguments(args));
  };

  private readonly printWords: RuleDefArg['PRINT_WORD'] = (...args) => {
    for (const arg of args) {
      this.printWordString(arg);
    }
  };

  private readonly printOnEmpty: RuleDefArg['PRINT_ON_EMPTY'] = (...args) => {
    this.newLine();
    this.printString(joinArguments(args));
  };

  private readonly printOnOwnLine: RuleDefArg['PRINT_ON_OWN_LINE'] = (...args) => {
    this.newLine();
    this.printString(joinArguments(args));
    this.newLine();
  };
}
