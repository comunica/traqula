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
 * The alternatives PRINT_WORD ensures around each word.
 * Handled apart from ENSURE_EITHER(' ', '\n') because PRINT_WORD registers it around every word.
 */
const spaceOrNewline: readonly string[] = [ ' ', '\n' ];

function isSpaceOrNewline(char: string | undefined): boolean {
  return char === ' ' || char === '\n';
}

/**
 * Join the arguments of a print, without allocating a new string for a single string argument.
 */
function joinArguments(args: string[]): string {
  return args.length === 1 ? args[0] : args.join('');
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
   * The ENSUREs waiting for the next print: the string of an ENSURE, or the alternatives of an ENSURE_EITHER.
   */
  protected toEnsure: (string | readonly string[])[] = [];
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
          this.toEnsure.length = 0;
          this.origSource = context.origSource;
          this.generatedUntil = context?.offset ?? 0;
          this.handledInlineSource = undefined;
          this.setContext(context);

          this.subrule(rule, input, args);

          this.catchup(this.origSource.length);
          this.handeEnsured('');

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
    // Handles source and autoGenerate locations like handleLoc does, without creating a closure for each node.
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
   * Kept out of SUBRULE: a closure there would make every SUBRULE call capture its arguments.
   */
  private generateThroughHandleLoc(
    implementation: (ast: any, context: Context, ...args: any[]) => void,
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

  private handeEnsured(toPrint: string): void {
    if (this.toEnsure.length === 0) {
      return;
    }
    for (const ensured of this.toEnsure) {
      if (ensured === spaceOrNewline) {
        // Same as the ENSURE_EITHER case below, but cheaper: PRINT_WORD registers this around every word.
        if (!isSpaceOrNewline(toPrint[0]) && !isSpaceOrNewline(this.lastChar())) {
          this.stringBuilder.push(' ');
        }
      } else if (typeof ensured === 'string') {
        if (!toPrint.startsWith(ensured) && !this.doesEndWith(ensured)) {
          this.stringBuilder.push(ensured);
        }
      } else if (!this.isEitherPresent(ensured, toPrint)) {
        this.stringBuilder.push(ensured[0]);
      }
    }
    this.toEnsure.length = 0;
  }

  /**
   * Whether the output ends with, or the next print starts with, one of the alternatives.
   * Kept out of handeEnsured: a closure there would make every print capture toPrint.
   */
  private isEitherPresent(alternatives: readonly string[], toPrint: string): boolean {
    return alternatives.some(subStr => toPrint.startsWith(subStr) || this.doesEndWith(subStr));
  }

  private printString(toPrint: string): void {
    this.handeEnsured(toPrint);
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
    let remaining = subsStr.length;
    for (let index = this.stringBuilder.length - 1; index >= 0 && remaining > 0; index--) {
      const entry = this.stringBuilder[index];
      const startIdx = remaining - entry.length;
      const part = subsStr.slice(startIdx > 0 ? startIdx : 0, remaining);
      if (!entry.endsWith(part)) {
        return false;
      }
      remaining -= part.length;
    }
    return remaining === 0;
  }

  /**
   * The last character of the generated output. Entries of the stringBuilder are never empty.
   */
  private lastChar(): string | undefined {
    const last = this.stringBuilder.at(-1);
    return last?.[last.length - 1];
  }

  protected readonly ensure: RuleDefArg['ENSURE'] = (...args) => {
    // Check whether already present
    const toEnsure = joinArguments(args);
    if (!this.doesEndWith(toEnsure)) {
      this.toEnsure.push(toEnsure);
    }
  };

  protected readonly ensureEither: RuleDefArg['ENSURE_EITHER'] = (...args) => {
    if (args.length === 1) {
      this.ensure(...args);
    } else if (args.length > 1 &&
      // Not already matched?
      !args.some(subStr => this.doesEndWith(subStr))) {
      this.toEnsure.push(args);
    }
  };

  /**
   * Same as ENSURE_EITHER(' ', '\n'), without allocating its arguments.
   */
  private ensureSpaceOrNewline(): void {
    if (!isSpaceOrNewline(this.lastChar())) {
      this.toEnsure.push(spaceOrNewline);
    }
  }

  private static isBlank(char: string | undefined): boolean {
    return char === ' ' || char === '\t';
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
      while (end > 0 && DynamicGenerator.isBlank(entry[end - 1])) {
        end--;
      }
      if (end > 0) {
        break;
      }
    }
    const trimmed = index >= 0 ? builder[index].slice(0, end) : '';
    builder.length = index > 0 ? index : 0;
    this.printString(trimmed);
  }

  /**
   * Whether the generated output ends with a newline.
   */
  private endsWithNewline(): boolean {
    return this.lastChar() === '\n';
  }

  protected readonly newLine: RuleDefArg['NEW_LINE'] = (arg) => {
    const indentation = this.getSafeContext()[traqulaIndentation] ?? 0;
    const force = arg?.force ?? false;
    if (indentation < 0) {
      const newlineAlternative = this.getSafeContext()[traqulaNewlineAlternative];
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

  private readonly printWord: RuleDefArg['PRINT_WORD'] = (...args) => {
    this.ensureSpaceOrNewline();
    this.printString(joinArguments(args));
    this.ensureSpaceOrNewline();
  };

  private readonly printWords: RuleDefArg['PRINT_WORD'] = (...args) => {
    for (const arg of args) {
      this.printWord(arg);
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
