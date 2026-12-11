import type { IndirDef, IndirDefArg, IndirectionMap } from './helpers.js';

export class DynamicIndirect<Context, Names extends string, RuleDefs extends IndirectionMap<Names>> {
  protected __context: Context | undefined = undefined;
  /**
   * The implementation of each rule, created once so that calling a rule does not create it again.
   */
  protected readonly implementations: Record<string, (context: Context, ...args: any[]) => unknown> =
    Object.create(null);

  public constructor(rules: RuleDefs) {
    const helpers: IndirDefArg = { SUBRULE: this.subrule };
    for (const rule of Object.values(<Record<string, IndirDef<Context>>>rules)) {
      this.implementations[rule.name] = rule.fun(helpers);
    }
  }

  /**
   * Call a rule with the given context and arguments.
   */
  public callRule(rule: IndirDef<Context>, context: Context, args: unknown[]): unknown {
    this.setContext(context);
    return this.subrule(rule, ...args);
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
