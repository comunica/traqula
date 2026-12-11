import { AstCoreFactory } from '../AstCoreFactory.js';
import type { SourceLocationInlinedSource } from '../types.js';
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
 * Join the arguments of a print call, without allocating a new string for the common single string argument.
 */
function joinArgs(args: unknown[]): string {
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
   * The ENSUREs registered since the last print (the first toEnsureCount entries),
   * handled in order when something is printed.
   * Kept as data (instead of closures) so registering an ENSURE does not allocate,
   * and never truncated (only the count is reset) so its backing store is reused.
   */
  protected toEnsure: PendingEnsure[] = [];
  protected toEnsureCount = 0;
  /**
   * Should not contain empty strings
   * @protected
   */
  protected readonly stringBuilder: string[] = [];
  /**
   * The implementation of each rule, created once so that generating a node does not create it again.
   */
  protected readonly implementations: Record<string, (ast: any, context: Context, ...args: any[]) => void> =
    Object.create(null);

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
          this.toEnsureCount = 0;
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

  protected readonly subrule: RuleDefArg['SUBRULE'] = this.createSubrule();

  /**
   * Create the SUBRULE helper.
   * It is a regular function reading `arguments`, so generating a node does not allocate an array of arguments.
   */
  private createSubrule(): RuleDefArg['SUBRULE'] {
    // eslint-disable-next-line ts/no-this-alias
    const self = this;
    return <RuleDefArg['SUBRULE']> <unknown> function subrule(rule: GeneratorRule, ast: any): void {
      const implementation = self.implementations[rule.name];
      if (!implementation) {
        throw new Error(`Rule ${rule.name} not found`);
      }

      const context = self.getSafeContext();
      let sourceLoc: { end: number } | undefined;
      if (self.factory.isLocalized(ast)) {
        // The common source and autoGenerate locations are handled like handleLoc does,
        // but without creating a closure for each generated node.
        const loc = ast.loc;
        const type = loc.sourceLocationType;
        if (type === 'source') {
          self.catchup(loc.start);
          sourceLoc = loc;
        } else if (type !== 'autoGenerate') {
          const args: unknown[] = [];
          for (let index = 2; index < arguments.length; index++) {
            // eslint-disable-next-line prefer-rest-params
            args.push(arguments[index]);
          }
          self.handleLoc(ast, () => implementation(ast, context, ...args));
          return;
        }
      }
      const argCount = arguments.length;
      if (argCount <= 2) {
        implementation(ast, context);
      } else if (argCount === 3) {
        // eslint-disable-next-line prefer-rest-params
        implementation(ast, context, arguments[2]);
      } else {
        const args: unknown[] = [];
        for (let index = 2; index < argCount; index++) {
          // eslint-disable-next-line prefer-rest-params
          args.push(arguments[index]);
        }
        implementation(ast, context, ...args);
      }
      if (sourceLoc !== undefined) {
        self.catchup(sourceLoc.end);
      }
    };
  }

  protected readonly handleLoc: RuleDefArg['HANDLE_LOC'] = (localized, handle) => {
    const loc = localized.loc;
    switch (loc.sourceLocationType) {
      case 'noMaterialize':
        return;
      case 'stringReplace':
        this.catchup(loc.start);
        this.print(loc.newSource);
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
   * Handle the pending ENSUREs, in the order they were registered, given the string that will be printed next.
   */
  private handleEnsured(willPrint: string): void {
    const count = this.toEnsureCount;
    if (count === 0) {
      return;
    }
    const pending = this.toEnsure;
    for (let index = 0; index < count; index++) {
      const ensured = pending[index];
      if (ensured === spaceOrNewline) {
        const first = willPrint.codePointAt(0);
        // Not ' ' or '\n'
        if (first !== 32 && first !== 10 && !this.endsWithSpaceOrNewline()) {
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
    this.toEnsureCount = 0;
  }

  /**
   * Register an ENSURE that will be handled on the next print.
   */
  private registerEnsure(toEnsure: PendingEnsure): void {
    const count = this.toEnsureCount;
    // An ENSURE equal to the one registered right before it is always satisfied once that one is handled.
    if (count === 0 || this.toEnsure[count - 1] !== toEnsure) {
      this.toEnsure[count] = toEnsure;
      this.toEnsureCount = count + 1;
    }
  }

  /**
   * Print a single string: handle the pending ENSUREs and append it to the output.
   */
  private printString(toPrint: string): void {
    this.handleEnsured(toPrint);
    if (toPrint.length > 0) {
      this.stringBuilder.push(toPrint);
    }
  }

  protected readonly print: RuleDefArg['PRINT'] = (...args) => {
    this.printString(joinArgs(args));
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
   * Whether the generated output ends with a space or a newline: same as endsWithEither(spaceOrNewline).
   */
  private endsWithSpaceOrNewline(): boolean {
    const builder = this.stringBuilder;
    if (builder.length === 0) {
      return false;
    }
    const last = builder.at(-1)!;
    const code = last.codePointAt(last.length - 1);
    return code === 32 || code === 10;
  }

  protected readonly ensure: RuleDefArg['ENSURE'] = (...args) => {
    // Check whether already present
    const toEnsure = joinArgs(args);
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
   * Same as ENSURE_EITHER(' ', '\n')
   */
  private ensureSpaceOrNewline(): void {
    if (!this.endsWithSpaceOrNewline()) {
      this.registerEnsure(spaceOrNewline);
    }
  }

  private static isBlank(charCode: number | undefined): boolean {
    // ' ' or '\t'
    return charCode === 32 || charCode === 9;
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
    if (this.toEnsureCount === 0 && index >= 0 && index === builder.length - 1 && end === builder[index].length) {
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
    const builder = this.stringBuilder;
    return builder.length > 0 && builder.at(-1)!.endsWith('\n');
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
        this.print(newlineAlternative);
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
   */
  private printWordString(word: string): void {
    this.ensureSpaceOrNewline();
    this.printString(word);
    this.ensureSpaceOrNewline();
  }

  private readonly printWord: RuleDefArg['PRINT_WORD'] = (...args) => {
    this.printWordString(joinArgs(args));
  };

  private readonly printWords: RuleDefArg['PRINT_WORD'] = (...args) => {
    for (const arg of args) {
      this.printWord(arg);
    }
  };

  private readonly printOnEmpty: RuleDefArg['PRINT_ON_EMPTY'] = (...args) => {
    this.newLine();
    this.printString(joinArgs(args));
  };

  private readonly printOnOwnLine: RuleDefArg['PRINT_ON_OWN_LINE'] = (...args) => {
    this.newLine();
    this.printString(joinArgs(args));
    this.newLine();
  };
}
