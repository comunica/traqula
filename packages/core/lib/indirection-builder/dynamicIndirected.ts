import type { IndirDef, IndirDefArg, IndirectionMap } from './helpers.js';

export class DynamicIndirect<Context, Names extends string, RuleDefs extends IndirectionMap<Names>> {
  protected __context: Context | undefined = undefined;
  /**
   * The rules registered when this object was built, by name.
   */
  private readonly registeredRules: Record<string, IndirDef<Context>> = Object.create(null);
  /**
   * The implementation of each rule called so far, created on its first call so that building stays cheap.
   */
  protected readonly implementations: Record<string, (context: Context, ...args: any[]) => unknown> =
    Object.create(null);

  private readonly helpers: IndirDefArg;

  /**
   * The number of rule calls in progress, so a call nested in a rule can restore the context of that rule.
   */
  private callDepth = 0;

  public constructor(rules: RuleDefs) {
    this.helpers = { SUBRULE: this.subrule };
    for (const rule of Object.values(<Record<string, IndirDef<Context>>>rules)) {
      this.registeredRules[rule.name] = rule;
      this[<keyof (typeof this)>rule.name] = <any> ((context: Context, ...args: any): any => {
        const callerContext = this.__context;
        this.setContext(context);
        this.callDepth++;
        try {
          return this.subrule(rule, ...args);
        } finally {
          // An outermost call keeps its context, which asynchronous rules still use after it returns
          this.callDepth--;
          if (this.callDepth > 0) {
            this.__context = callerContext;
          }
        }
      });
    }
  }

  public setContext(context: Context): void {
    this.__context = context;
  }

  protected getSafeContext(): Context {
    return <Context> this.__context;
  }

  protected readonly subrule: IndirDefArg['SUBRULE'] = (rule, ...args) => {
    const implementation = this.implementations[rule.name] ?? this.createImplementation(rule.name);
    return <any> implementation(this.getSafeContext(), ...args);
  };

  /**
   * Creates the implementation of a registered rule.
   * @param name the name of the rule.
   * @return the implementation of the rule.
   */
  private createImplementation(name: string): (context: Context, ...args: any[]) => unknown {
    const rule = this.registeredRules[name];
    if (!rule) {
      throw new Error(`Rule ${name} not found`);
    }
    const implementation = rule.fun(this.helpers);
    this.implementations[name] = implementation;
    return implementation;
  }
}
