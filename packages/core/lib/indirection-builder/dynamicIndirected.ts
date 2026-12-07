import type { IndirDef, IndirDefArg, IndirectionMap } from './helpers.js';

export class DynamicIndirect<Context, Names extends string, RuleDefs extends IndirectionMap<Names>> {
  protected __context: Context | undefined = undefined;
  /**
   * The implementation of each rule, created once so that calling a rule does not create it again.
   */
  protected readonly implementations: Record<string, (context: Context, ...args: any[]) => unknown> =
    Object.create(null);

  /**
   * The number of rule calls in progress, so a call nested in a rule can restore the context of that rule.
   */
  private callDepth = 0;

  public constructor(rules: RuleDefs) {
    const helpers: IndirDefArg = { SUBRULE: this.subrule };
    for (const rule of Object.values(<Record<string, IndirDef<Context>>>rules)) {
      this.implementations[rule.name] = rule.fun(helpers);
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
    const implementation = this.implementations[rule.name];
    if (!implementation) {
      throw new Error(`Rule ${rule.name} not found`);
    }
    return <any> implementation(this.getSafeContext(), ...args);
  };
}
