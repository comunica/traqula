/**
 * A value that is either available synchronously, or as a native promise.
 */
export type Awaitable<T> = T | Promise<T>;

export function isPromise(value: unknown): value is Promise<unknown> {
  return value instanceof Promise;
}

/**
 * Applies a function to a value, once it resolved when it is a promise.
 * @param value the value, or a promise of it.
 * @param apply the function to apply.
 * @return the result, or a promise of it.
 */
export function mapAwaitable<Value, Result>(
  value: Awaitable<Value>,
  apply: (value: Value) => Result,
): Awaitable<Result> {
  return isPromise(value) ? value.then(apply) : apply(value);
}

/**
 * The own enumerable string keys of a value: the keys a for-in loop visits that are not inherited.
 * A traversal can start at any value, which for null or undefined has no keys.
 * @param value the value to get the keys of.
 * @return the keys of the value.
 */
function ownKeys(value: unknown): string[] {
  return value === null || value === undefined ? [] : Object.keys(value);
}

/**
 * A key of the given object, or any other string.
 * Unlike `keyof Obj | string`, the IDE keeps suggesting the keys of the object.
 */
export type ObjectKeyHint<Obj> = (keyof Obj & string) | (string & NonNullable<unknown>);

/**
 * The keys of an object, also when it is a union of objects, or the indexes of an array.
 */
export type ChildKey<Holder> = Holder extends readonly unknown[] ? number :
    (Holder extends unknown ? keyof Holder & string : never);

/**
 * The value at a {@link ChildKey}, also when the holder is a union of objects, undefined for those without the key.
 */
export type ChildValue<Holder, Key> = Holder extends readonly (infer Element)[] ? Element :
    (Holder extends unknown ? (Key extends keyof Holder ? Holder[Key] : undefined) : never);

/**
 * Visits the value at a key of an object, or at an index of an array, when it is an object or array.
 */
type VisitKey = <Holder extends object>(holder: Holder, key: ChildKey<Holder>) => void;

/**
 * Returns the value at a key, to visit the children within it.
 * When transforming, it is a shallow copy put in its place, so changes do not reach the original.
 */
type StepIntoKey = <Holder extends object, Key extends ChildKey<Holder>>(holder: Holder, key: Key) =>
ChildValue<Holder, Key>;

/**
 * The functions a {@link VisitChildren} visits the children of an object with.
 */
export interface VisitChildrenHelpers {
  /** Visits the value at a key, when it is an object or array. */
  visitKey: VisitKey;
  /** Returns the value at a key, to visit the children within it. */
  stepIntoKey: StepIntoKey;
}

/**
 * Visits the children of an object through its {@link VisitChildrenHelpers}.
 * Checked as a method, so the callback of a type also serves the types that extend it.
 */
export type VisitChildren<Obj = object> = {
  // eslint-disable-next-line ts/method-signature-style
  visitChildren(this: void, object: Obj, helpers: VisitChildrenHelpers): void;
}['visitChildren'];

/**
 * How a traversal calls the {@link VisitChildren} of one node.
 */
interface VisitChildrenOptions {
  /** The callback visiting the children of the node. */
  visitChildren: VisitChildren;
  /** The keys of the node that are not visited. */
  ignoreKeys: Set<string> | undefined;
  /** The keys of the node that are shallowly copied, and not visited. */
  shallowKeys: Set<string> | undefined;
  /** Whether stepping into a key puts a shallow copy in its place. */
  copiesSteps: boolean;
}

/**
 * Calls the {@link VisitChildren} of a node.
 */
type VisitChildrenOf = (node: object, options: VisitChildrenOptions) => void;

/**
 * The context with every key of a {@link TransformContext} defined, in a fixed order.
 * Contexts of one shape keep the property reads of a traversal fast, also when transformers with different
 * defaults run in the same process.
 * @param context the context to complete.
 * @return the completed context.
 */
export function canonicalContext<Context extends TransformContext>(context: Context): Context {
  return <Context> {
    shortcut: undefined,
    continue: undefined,
    ignoreKeys: undefined,
    visitChildren: undefined,
    shallowKeys: undefined,
    copy: undefined,
    reTransform: undefined,
    ...context,
  };
}

/**
 * @typeParam Obj - The object this context applies to, its keys are suggested by the IDE.
 */
export interface VisitContext<Obj = object> {
  /**
   * Whether you should stop iterating after this object. Default false.
   */
  shortcut?: boolean;
  /**
   * Whether you should continue iterating deeper with this object. Default true.
   */
  continue?: boolean;
  /**
   * Object keys that can be ignored, meaning they do not get visited.
   */
  ignoreKeys?: Set<ObjectKeyHint<Obj>>;
  /**
   * Visits the children of this object instead of its keys, replacing the visitChildren of a default.
   * A callback visiting no children in the default context makes a transformer only visit what nodes allow.
   */
  visitChildren?: VisitChildren<Obj>;
}

/**
 * @typeParam Obj - The object this context applies to, its keys are suggested by the IDE.
 */
export interface TransformContext<Obj = object> extends VisitContext<Obj> {
  /**
   * Object keys that will be shallowly copied but not traversed.
   * When the same key is ignored through {@link ignoreKeys}, the copy will still be made.
   */
  shallowKeys?: Set<ObjectKeyHint<Obj>>;
  /**
   * Whether the visited object should be shallowly copied or not. Defaults to true.
   */
  copy?: boolean;
  /**
   * Only used by {@link TransformerObject.transformObjectPreOrder}.
   * Whether to re-call the transform callback onto the result of the current transform callback.
   */
  reTransform?: boolean;
}

export type PreOrderMappingReturn = Omit<TransformContext, 'copy'> & {
  /**
   * The value to replace the current one with.
   */
  newValue: unknown;
};

export interface SelectiveTraversalContext<Nodes> {
  /**
   * Nodes you should visit next. Defaults to empty list
   */
  next?: Nodes[];
  /**
   * Whether you should stop visiting after visiting this object. Default false.
   */
  shortcut?: boolean;
}

/**
 * Base transformer class for recursively visiting and transforming object trees.
 * Operates on plain JavaScript objects without requiring specific type structure.
 *
 * Uses an iterative (stack-based) algorithm instead of recursion to handle deep trees safely.
 * {@link transformObject} and {@link visitObject} traverse depth-first, processing
 * deeper objects before their parents (post-order), so a callback sees the already transformed
 * descendants of the object it maps.
 * {@link transformObjectPreOrder} traverses the same tree in the opposite order - transforming an object
 * before its descendants (pre-order) - so a callback decides what the descendants we iterate into are.
 *
 * For type-aware traversal based on `type` and `subType` fields,
 * see {@link TransformerTyped} and {@link TransformerSubTyped}.
 */
export class TransformerObject {
  protected maxStackSize = 1_000_000;

  /**
   * The number of times {@link transformObjectPreOrder} may hand the same position in the tree back to the
   * traversal - by remapping it, or by wrapping it in an array - before we assume the rules do not converge.
   */
  protected maxNodeRewrites = 1_000;

  protected readonly defaultContext: TransformContext;

  /**
   * Creates stateless transformer.
   * @param defaultContext
   */
  public constructor(defaultContext: TransformContext = {}) {
    this.defaultContext = canonicalContext(defaultContext);
  }

  public clone(newDefaultContext: TransformContext = {}): TransformerObject {
    return new TransformerObject({ ...this.defaultContext, ...newDefaultContext });
  }

  /**
   * Function to shallow clone any type.
   * @param obj
   * @protected
   */
  public cloneObj<T>(obj: T): T {
    if (obj === null || typeof obj !== 'object') {
      return obj;
    }
    if (Array.isArray(obj)) {
      return <T> [ ...obj ];
    }

    const proto = Object.getPrototypeOf(obj);

    // Fast path: plain object
    if (proto === Object.prototype || proto === null) {
      // Spread or assign preserves fast properties
      return { ...obj };
    }

    // Otherwise, preserve prototype for custom objects
    return Object.assign(Object.create(proto), obj);
  }

  /**
   * Creates the {@link VisitChildrenHelpers} of a traversal.
   * Stepping into a key twice for the same node gives the same copy.
   * @param pushChild adds a child to the traversal, with the object holding it and its key.
   * @return calls the visitChildren of a node, after shallowly copying its shallowKeys.
   */
  private createVisitChildrenOf(
    pushChild: (child: object, holder: object, key: string) => void,
  ): VisitChildrenOf {
    let currentNode: object | undefined;
    let currentOptions: VisitChildrenOptions | undefined;
    const currentCopies = new Set<object>();
    const isSkipped = (holder: unknown, key: string): boolean => holder === currentNode &&
      (currentOptions!.ignoreKeys?.has(key) === true || currentOptions!.shallowKeys?.has(key) === true);
    const visitKey = <VisitKey> ((holder: Record<string, unknown> | undefined, key: string): void => {
      const value = holder?.[key];
      if (value !== null && typeof value === 'object' && !isSkipped(holder, key)) {
        pushChild(value, <object> holder, String(key));
      }
    });
    const stepIntoKey = <StepIntoKey> ((holder: Record<string, unknown> | undefined, key: string): unknown => {
      const value = holder?.[key];
      if (value === null || typeof value !== 'object') {
        return value;
      }
      // Nothing within a skipped key is visited, so the callback gets a container without children
      if (isSkipped(holder, key)) {
        return Array.isArray(value) ? [] : {};
      }
      if (!currentOptions!.copiesSteps || currentCopies.has(value)) {
        return value;
      }
      const copy = this.cloneObj(value);
      currentCopies.add(copy);
      (<Record<string, unknown>> holder)[key] = copy;
      return copy;
    });
    const helpers: VisitChildrenHelpers = { visitKey, stepIntoKey };
    return (node, options) => {
      if (options.shallowKeys !== undefined) {
        const holder = <Record<string, unknown>> node;
        for (const key of options.shallowKeys) {
          const value = holder[key];
          if (value !== null && typeof value === 'object' && Object.hasOwn(holder, key)) {
            holder[key] = this.cloneObj(value);
          }
        }
      }
      currentNode = node;
      currentOptions = options;
      options.visitChildren(node, helpers);
      if (currentCopies.size > 0) {
        currentCopies.clear();
      }
    };
  }

  /**
   * Recursively transforms all objects that are not arrays. Mapper is called on deeper objects first.
   *
   * `transformObject` never inspects the values a mapper returns; a returned promise is stored as-is.
   * `transformObjectAsync` awaits any thenable a mapper returns, so it cannot store one as a value.
   * @param startObject object to start iterating from
   * @param postMapper postMapper to transform the various objects - argument is a copy of the original
   * @param preVisitor callback that is evaluated before iterating deeper.
   *   If continues is false, we do not iterate deeper, current object is still mapped. - default: true
   *   If shortcut is true, we do not iterate deeper, nor do we branch out, this postMapper will be the last one called.
   *    - Default false
   */
  public transformObject(
    startObject: object,
    postMapper: (copy: object, orig: object) => unknown,
    preVisitor: (orig: object) => TransformContext = () => ({}),
  ): unknown {
    return this.runTransformObject(startObject, postMapper, preVisitor, false);
  }

  /**
   * Async variant of {@link transformObject}, supporting promise-returning callbacks.
   * The traversal is strictly sequential (depth-first, one suspension point) - it does not parallelise siblings.
   *
   * `transformObject` never inspects the values a mapper returns; a returned promise is stored as-is.
   * `transformObjectAsync` awaits any thenable a mapper returns, so it cannot store one as a value.
   * @param startObject object to start iterating from
   * @param postMapper postMapper to transform the various objects - argument is a copy of the original
   * @param preVisitor callback that is evaluated before iterating deeper.
   */
  public async transformObjectAsync(
    startObject: object,
    postMapper: (copy: object, orig: object) => Awaitable<unknown>,
    preVisitor: (orig: object) => Awaitable<TransformContext> = () => ({}),
  ): Promise<unknown> {
    return this.runTransformObject(startObject, postMapper, preVisitor, true);
  }

  protected runTransformObject(
    startObject: object,
    postMapper: (copy: object, orig: object) => Awaitable<unknown>,
    preVisitor: (orig: object) => Awaitable<TransformContext>,
    allowAsync: boolean,
  ): unknown {
    const defaults = this.defaultContext;
    const defaultCopyFlag = defaults.copy ?? true;
    const defaultContinues = defaults.continue ?? true;
    const defaultIgnoreKeys = defaults.ignoreKeys;
    const defaultVisitChildren = defaults.visitChildren;
    const defaultShallowKeys = defaults.shallowKeys;
    const defaultDidShortCut = defaults.shortcut ?? false;

    // Code handles own stack instead of using recursion - this optimizes it for deep operations.
    let didShortCut = false;
    const resultWrap = { res: startObject };

    // Work stack: nodes still to visit. Parallel arrays, length S.
    //   stack[i]        - original node to visit
    //   stackParent[i]  - copy to write the result into, under stackParentKey[i]
    // Seeded with the root under resultWrap.res, so the root's mapped value has
    // somewhere to land. S is the DFS frontier (all unvisited siblings on all levels),
    // not the depth — this is what maxStackSize bounds.
    const stack = [ startObject ];
    const stackParent: object[] = [ resultWrap ];
    const stackParentKey: string[] = [ 'res' ];

    // Post-map stack: visited, awaiting postMapper. Parallel arrays, length M.
    //   handleMapperOnLen[i] - stack.length snapshotted after popping node i, before pushing its children.
    //     The frontier returning to this value means i's subtree is done.
    //   mapperParent/Key[i]  - where postMapper's return value goes (may differ from the copy, hence a separate write)
    // M is the current ancestor chain, so M <= nesting depth and is usually far
    // below S. maxStackSize bounds M too, capping depth so a cycle overflows instead of growing without bound.
    // Watermarks are non-decreasing bottom-to-top; a match at the top
    // flushes and cascades to the parent.
    const handleMapperOnLen: number[] = [];
    const mapperCopyStack: object[] = [];
    const mapperOrigStack: object[] = [];
    const mapperParent: object[] = [];
    const mapperParentKey: string[] = [];

    // Returns a promise only when a postMapper suspended - it keeps unwinding itself once that resolves.
    function handleMapper(): PromiseLike<void> | undefined {
      let top = handleMapperOnLen.length - 1;
      while (top >= 0 && stack.length === handleMapperOnLen[top]) {
        top--;
        handleMapperOnLen.pop();
        const copyToMap = mapperCopyStack.pop()!;
        const origToMap = mapperOrigStack.pop()!;
        const parent = <Record<string, unknown>> mapperParent.pop()!;
        const parentKey = mapperParentKey.pop()!;
        const mapped = postMapper(copyToMap, origToMap);
        if (allowAsync && isPromise(mapped)) {
          return mapped.then((value): PromiseLike<void> | undefined => {
            parent[parentKey] = value;
            return handleMapper();
          });
        }
        parent[parentKey] = mapped;
      }
      return undefined;
    }

    const pushChild = (val: object, parent: object, key: string): void => {
      stack.push(val);
      stackParentKey.push(key);
      stackParent.push(parent);
    };
    // Created on first use, so traversals without visitChildren do not pay for it
    let visitChildrenOf: VisitChildrenOf | undefined;

    // Everything after the preVisitor call - split out so it can also run from inside a resolved promise.
    const expand = (curObject: object, curParent: object, curKey: string, context: TransformContext): void => {
      const copyFlag = context.copy ?? defaultCopyFlag;
      const continues = context.continue ?? defaultContinues;
      const ignoreKeys = context.ignoreKeys ?? defaultIgnoreKeys;
      const visitChildren = context.visitChildren ?? defaultVisitChildren;
      const shallowKeys = context.shallowKeys ?? defaultShallowKeys;
      didShortCut = context.shortcut ?? defaultDidShortCut;

      const copy = copyFlag ? this.cloneObj(curObject) : curObject;

      // Register that you want to be visited
      handleMapperOnLen.push(stack.length);
      mapperCopyStack.push(copy);
      mapperOrigStack.push(curObject);
      mapperParent.push(curParent);
      mapperParentKey.push(curKey);

      // Extend stack if needed. When shortcutted, should still unwind the stack, but no longer add to it.
      if (continues && !didShortCut) {
        if (visitChildren) {
          visitChildrenOf ??= this.createVisitChildrenOf(pushChild);
          visitChildrenOf(copy, { visitChildren, ignoreKeys, shallowKeys, copiesSteps: copyFlag });
          return;
        }
        const keys = ownKeys(copy);
        for (const key of keys) {
          const val = (<Record<string, unknown>> copy)[key];

          // If shallow copy required, do
          const onlyShallow = shallowKeys && shallowKeys?.has(key);
          if (onlyShallow) {
            // Do not add stack entry - assign straight away
            (<Record<string, unknown>> copy)[key] = this.cloneObj(val);
          }
          if (ignoreKeys && ignoreKeys.has(key)) {
            // Do not add stack entry
            continue;
          }
          if (!onlyShallow && val !== null && typeof val === 'object') {
            // Do add stack entry.
            stack.push(val);
            stackParentKey.push(key);
            stackParent.push(copy);
          }
        }
      }
    };

    // The loop is wrapped so it can return at a suspension point and be called again to resume.
    const wrappedExecutionLoop = (): unknown => {
      while (stack.length > 0 && stack.length < this.maxStackSize && handleMapperOnLen.length < this.maxStackSize) {
        const curObject = stack.pop()!;
        const curParent = stackParent.pop()!;
        const curKey = stackParentKey.pop()!;

        // Only add to the stack when you did not shortcut
        if (!didShortCut) {
          if (Array.isArray(curObject)) {
            const newArr = [ ...curObject ];
            handleMapperOnLen.push(stack.length);
            mapperCopyStack.push(newArr);
            mapperOrigStack.push(curObject);
            mapperParent.push(curParent);
            mapperParentKey.push(curKey);

            for (let index = curObject.length - 1; index >= 0; index--) {
              const val = <unknown> curObject[index];
              if (val !== null && typeof val === 'object') {
                stack.push(val);
                stackParent.push(newArr);
                stackParentKey.push(index.toString());
              }
            }
            const pending = handleMapper();
            if (pending) {
              return pending.then(wrappedExecutionLoop);
            }
            continue;
          }

          // Perform pre visit before expanding the stack
          const context = preVisitor(<any>curObject);
          if (allowAsync && isPromise(context)) {
            return context.then((context) => {
              expand(curObject, curParent, curKey, context);
              const pending = handleMapper();
              return pending ? pending.then(wrappedExecutionLoop) : wrappedExecutionLoop();
            });
          }
          expand(curObject, curParent, curKey, <TransformContext>context);
        }
        const pending = handleMapper();
        if (pending) {
          return pending.then(wrappedExecutionLoop);
        }
      }
      if (stack.length >= this.maxStackSize || handleMapperOnLen.length >= this.maxStackSize) {
        throw new Error('Transform object stack overflowed');
      }
      return resultWrap.res;
    };

    return wrappedExecutionLoop();
  }

  /**
   * Recursively transforms all objects that are not arrays, calling the preMapper on an object _before_
   * iterating into its descendants, and iterating into the *result* of that preMapper.
   * It should be noted that the preMapper is called using a *shallow* copy of the object.
   * Meaning manipulation of nested objects changes the original!
   * @param startObject object to start iterating from
   * @param preMapper mapper to transform the various objects -
   *   first argument is a copy of the original if default setup says to copy.
   *   It returns a {@link PreOrderMappingReturn}: the value taking the place of the object - the value we
   *   iterate into - together with the {@link TransformContext} steering that iteration. Since the mapper
   *   is the one deciding what the descendants of that value are, it hands us that context itself, there is
   *   no separate preVisitor. Whether we copy is therefore not up to the mapper either,
   *   the default context of this transformer decides that.
   *   The returned value is only handed back to the traversal - and thus mapped again - when the mapper
   *   asked for {@link TransformContext.reTransform}, in any other case we iterate straight into its
   *   descendants. An array is the exception: it is never mapped as a whole, its elements are handed back
   *   and mapped in turn. Either way the rules have to settle a position within {@link maxNodeRewrites}
   *   hand-backs of that position, or we assume they do not converge and throw.
   *   A {@link VisitContext.shortcut} simply ends the traversal - since an object is already mapped when we
   *   iterate into it, there is nothing left to unwind - leaving the objects still on the stack in the place
   *   they have in the (shallow) copy of their parent.
   *
   *   `transformObjectPreOrder` never inspects the values a mapper returns; a returned promise is stored as-is.
   *   `transformObjectPreOrderAsync` awaits any thenable a mapper returns, so it cannot store one as a value.
   */
  public transformObjectPreOrder(
    startObject: object,
    preMapper: (copy: object, orig: object) => PreOrderMappingReturn,
  ): unknown {
    return this.runTransformObjectPreOrder(startObject, preMapper, false);
  }

  /**
   * Async variant of {@link transformObjectPreOrder}, supporting promise-returning callbacks.
   * The traversal is strictly sequential (depth-first, one suspension point) - it does not parallelise siblings.
   *
   * `transformObjectPreOrder` never inspects the values a mapper returns; a returned promise is stored as-is.
   * `transformObjectPreOrderAsync` awaits any thenable a mapper returns, so it cannot store one as a value.
   * @param startObject object to start iterating from
   * @param preMapper mapper to transform the various objects.
   */
  public async transformObjectPreOrderAsync(
    startObject: object,
    preMapper: (copy: object, orig: object) => Awaitable<PreOrderMappingReturn>,
  ): Promise<unknown> {
    return this.runTransformObjectPreOrder(startObject, preMapper, true);
  }

  protected runTransformObjectPreOrder(
    startObject: object,
    preMapper: (copy: object, orig: object) => Awaitable<PreOrderMappingReturn>,
    allowAsync: boolean,
  ): unknown {
    const defaults = this.defaultContext;
    const defaultCopyFlag = defaults.copy ?? true;
    const defaultContinues = defaults.continue ?? true;
    const defaultIgnoreKeys = defaults.ignoreKeys;
    const defaultVisitChildren = defaults.visitChildren;
    const defaultShallowKeys = defaults.shallowKeys;
    const defaultDidShortCut = defaults.shortcut ?? false;
    const defaultReTransform = defaults.reTransform ?? false;

    // Code handles own stack instead of using recursion - this optimizes it for deep operations.
    // Contrary to {@link transformObject}, an object is mapped when it is popped of the stack,
    // so its result can be assigned to its parent right away - no reverse (post-map) stack needed.
    let didShortCut = false;
    const resultWrap = { res: <unknown> startObject };

    // Work stack: nodes still to visit. Parallel arrays, length S.
    //   stack[i]             - original node to visit
    //   stackParent[i]       - object to write the mapped value into, under stackParentKey[i]
    //   stackRewriteCount[i] - how many times this position was already handed back (remap/array-wrap),
    //     bounded by maxNodeRewrites so non-converging rules throw instead of looping forever.
    //   stackDepth[i]        - nesting depth of the position. With no ancestor stack to bound, maxStackSize
    //     bounds this too, so a cycle overflows instead of growing without bound.
    // Seeded with the root under resultWrap.res. S is the DFS frontier (all unvisited siblings on all
    // levels), not the depth — this is what maxStackSize bounds.
    const stack = [ startObject ];
    const stackParent: object[] = [ resultWrap ];
    const stackParentKey: string[] = [ 'res' ];
    // Counts for ech object how many times it has been rewritten
    const stackRewriteCount: number[] = [ 0 ];
    const stackDepth: number[] = [ 0 ];

    function pushArrayOnStack(array: unknown[], rewriteCount: number, depth: number): void {
      // Register all containing objects in the stack to be handled.
      // The elements inherit the count of the array: an array is not mapped as a whole, so it does not
      // settle the position it takes, a rule wrapping its argument in one has to keep climbing.
      for (let index = array.length - 1; index >= 0; index--) {
        const val = array[index];
        if (val !== null && typeof val === 'object') {
          stack.push(val);
          stackParent.push(array);
          stackParentKey.push(index.toString());
          stackRewriteCount.push(rewriteCount);
          stackDepth.push(depth + 1);
        }
      }
    }

    // The depth of the children pushed, set before pushing them, so pushChild is created once
    let childDepth = 0;
    const pushChild = (val: object, parent: object, key: string): void => {
      stack.push(val);
      stackParent.push(parent);
      stackParentKey.push(key);
      stackRewriteCount.push(0);
      stackDepth.push(childDepth);
    };
    // Created on first use, so traversals without visitChildren do not pay for it
    let visitChildrenOf: VisitChildrenOf | undefined;

    const applyResult = (
      mapperResult: PreOrderMappingReturn,
      curParent: Record<string, unknown>,
      curKey: string,
      rewriteCount: number,
      depth: number,
    ): void => {
      const newValue = mapperResult.newValue;

      // The object is mapped, the value takes its place in the tree
      curParent[curKey] = newValue;

      const continues = mapperResult.continue ?? defaultContinues;
      const ignoreKeys = mapperResult.ignoreKeys ?? defaultIgnoreKeys;
      const visitChildren = mapperResult.visitChildren ?? defaultVisitChildren;
      const shallowKeys = mapperResult.shallowKeys ?? defaultShallowKeys;
      const reTransform = mapperResult.reTransform ?? defaultReTransform;
      didShortCut = mapperResult.shortcut ?? defaultDidShortCut;

      // Register values of returned object onto the stack
      // If primitive, or we do not go further, cannot do
      if (!continues || didShortCut || (newValue === null || typeof newValue !== 'object')) {
        return;
      }
      // We cannot retransform an array since the API never gives array to the callback.
      // Its elements are handed back to the traversal instead, and are mapped in turn.
      if (Array.isArray(newValue)) {
        pushArrayOnStack(newValue, rewriteCount + 1, depth);
        return;
      }
      // If we need to re transform, register the object instead of its children.
      if (reTransform) {
        stack.push(newValue);
        stackParent.push(curParent);
        stackParentKey.push(curKey);
        stackRewriteCount.push(rewriteCount + 1);
        stackDepth.push(depth);
        return;
      }
      const newAsRecord = <Record<string, unknown>> newValue;
      childDepth = depth + 1;
      if (visitChildren) {
        visitChildrenOf ??= this.createVisitChildrenOf(pushChild);
        visitChildrenOf(newAsRecord, { visitChildren, ignoreKeys, shallowKeys, copiesSteps: defaultCopyFlag });
        return;
      }
      // In any other case, push the children, ignoring ignoreKeys and shallowKeys.
      // Creating shallow copies of shallowKeys, even when they are ignored.
      const keys = ownKeys(newAsRecord);
      for (const key of keys) {
        const val = newAsRecord[key];
        if (val !== null && typeof val === 'object') {
          if (shallowKeys?.has(key)) {
            newAsRecord[key] = this.cloneObj(val);
          } else if (ignoreKeys === undefined || !ignoreKeys.has(key)) {
            pushChild(val, newAsRecord, key);
          }
        }
      }
    };

    // The loop is wrapped so it can return at a suspension point and be called again to resume.
    // Since there is nothing left to unwind, a shortcut simply ends the traversal.
    // Objects still on the stack keep the place they have in the (shallow) copy of their parent.
    const wrappedExecutionLoop = (): unknown => {
      // The didShortCut flag is flipped inside applyResult (a separate closure), which the rule cannot see.
      // eslint-disable-next-line no-unmodified-loop-condition
      while (!didShortCut && stack.length > 0 && stack.length < this.maxStackSize) {
        const curObject = stack.pop()!;
        // Parent is always a raw object (not an array since we handle that differently)
        const curParent = <Record<string, unknown>> stackParent.pop()!;
        const curKey = stackParentKey.pop()!;
        const rewriteCount = stackRewriteCount.pop()!;
        const depth = stackDepth.pop()!;

        if (rewriteCount >= this.maxNodeRewrites) {
          throw new Error(`Pre order transform did not converge: rewrote the same position ${this.maxNodeRewrites} times.`, { cause: curObject });
        }
        if (depth >= this.maxStackSize) {
          throw new Error('Transform object stack overflowed');
        }

        if (Array.isArray(curObject)) {
          const newArr = [ ...curObject ];
          curParent[curKey] = newArr;
          pushArrayOnStack(newArr, rewriteCount, depth);
          continue;
        }

        // Map the object before its descendants, so that the mapper can decide what its descendants are.
        const copy = defaultCopyFlag ? this.cloneObj(curObject) : curObject;
        const mapperResult = preMapper(copy, curObject);
        if (allowAsync && isPromise(mapperResult)) {
          return mapperResult.then((result): unknown => {
            applyResult(result, curParent, curKey, rewriteCount, depth);
            return wrappedExecutionLoop();
          });
        }
        applyResult(<PreOrderMappingReturn>mapperResult, curParent, curKey, rewriteCount, depth);
      }
      if (stack.length >= this.maxStackSize) {
        throw new Error('Transform object stack overflowed');
      }
      return resultWrap.res;
    };

    return wrappedExecutionLoop();
  }

  /**
   * Visitor that visits all objects. Visits deeper objects first.
   *
   * `visitObjectAsync` awaits any thenable a visitor returns before visiting the next node.
   */
  public visitObject(
    startObject: object,
    visitor: (orig: object) => void,
    preVisitor: (orig: object) => VisitContext = () => ({}),
  ): void {
    this.runVisitObject(startObject, visitor, preVisitor, false);
  }

  /**
   * Async variant of {@link visitObject}, supporting promise-returning callbacks.
   * The traversal is strictly sequential (depth-first, one suspension point) - it does not parallelise siblings.
   */
  public async visitObjectAsync(
    startObject: object,
    visitor: (orig: object) => Awaitable<void>,
    preVisitor: (orig: object) => Awaitable<VisitContext> = () => ({}),
  ): Promise<void> {
    await this.runVisitObject(startObject, visitor, preVisitor, true);
  }

  private runVisitObjectWithoutPromises(
    startObject: object,
    visitor: (orig: object) => void,
    preVisitor: (orig: object) => VisitContext,
  ): void {
    const defaults = this.defaultContext;
    const defaultContinues = defaults.continue ?? true;
    const defaultIgnoreKeys = defaults.ignoreKeys;
    const defaultVisitChildren = defaults.visitChildren;
    const defaultShortcut = defaults.shortcut ?? false;
    const maxStackSize = this.maxStackSize;

    let didShortCut = false;
    const stack = [ startObject ];
    const handleVisitorOnLen: number[] = [];
    const visitorStack: (object | undefined)[] = [];
    let visitChildrenOf: VisitChildrenOf | undefined;

    while (stack.length > 0 && stack.length < maxStackSize && handleVisitorOnLen.length < maxStackSize) {
      const curObject = stack.pop()!;
      if (!didShortCut) {
        if (Array.isArray(curObject)) {
          handleVisitorOnLen.push(stack.length);
          visitorStack.push(undefined);
          for (let i = curObject.length - 1; i >= 0; i--) {
            const val = <unknown> curObject[i];
            if (val !== null && typeof val === 'object') {
              stack.push(val);
            }
          }
        } else {
          const context = preVisitor(curObject);
          didShortCut = context.shortcut ?? defaultShortcut;
          const continues = context.continue ?? defaultContinues;
          const ignoreKeys = context.ignoreKeys ?? defaultIgnoreKeys;
          const visitChildren = context.visitChildren ?? defaultVisitChildren;
          handleVisitorOnLen.push(stack.length);
          visitorStack.push(curObject);
          if (continues && !didShortCut) {
            if (visitChildren) {
              visitChildrenOf ??= this.createVisitChildrenOf((val: object): void => {
                stack.push(val);
              });
              visitChildrenOf(curObject, { visitChildren, ignoreKeys, shallowKeys: undefined, copiesSteps: false });
            } else {
              const keys = ownKeys(curObject);
              for (const key of keys) {
                if (ignoreKeys && ignoreKeys.has(key)) {
                  continue;
                }
                const val = (<Record<string, unknown>> curObject)[key];
                if (val && typeof val === 'object') {
                  stack.push(val);
                }
              }
            }
          }
        }
      }
      let top = handleVisitorOnLen.length - 1;
      while (top >= 0 && stack.length === handleVisitorOnLen[top]) {
        handleVisitorOnLen.pop();
        const toVisit = visitorStack.pop();
        top--;
        if (toVisit !== undefined) {
          visitor(toVisit);
        }
      }
    }
    if (stack.length >= maxStackSize || handleVisitorOnLen.length >= maxStackSize) {
      throw new Error('Transform object stack overflowed');
    }
  }

  protected runVisitObject(
    startObject: object,
    visitor: (orig: object) => Awaitable<void>,
    preVisitor: (orig: object) => Awaitable<VisitContext>,
    allowAsync: boolean,
  ): unknown {
    if (!allowAsync) {
      this.runVisitObjectWithoutPromises(
        startObject,
        <(orig: object) => void> visitor,
        <(orig: object) => VisitContext> preVisitor,
      );
      return undefined;
    }
    const defaults = this.defaultContext;
    const defaultContinues = defaults.continue ?? true;
    const defaultIgnoreKeys = defaults.ignoreKeys;
    const defaultVisitChildren = defaults.visitChildren;
    const defaultShortcut = defaults.shortcut ?? false;

    let didShortCut = false;

    // Work stack: nodes still to preVisit. Single array, length S.
    // Unlike {@link transformObject} there is no copying, so a parent/key is not tracked - we only visit.
    // Seeded with the root. S is the DFS frontier (all unvisited siblings on all levels),
    // not the depth — this is what maxStackSize bounds.
    const stack = [ startObject ];

    // Visit stack: preVisited, awaiting the actual visitor. Parallel arrays, length M.
    //   handleVisitorOnLen[i] - stack.length snapshotted after popping node i, before pushing its children.
    //     The frontier returning to this value means i's subtree is done, so i can be visited.
    //   visitorStack[i]       - the node to hand to the visitor, undefined for an array since those are not visited
    // M is the current ancestor chain, so M <= nesting depth and is usually far below S.
    // maxStackSize bounds M too, capping depth so a cycle overflows instead of growing without bound.
    const handleVisitorOnLen: number[] = [];
    const visitorStack: (object | undefined)[] = [];

    // Returns a promise only when a visitor suspended - it keeps unwinding itself once that resolves.
    function handleVisitor(): PromiseLike<void> | undefined {
      let top = handleVisitorOnLen.length - 1;
      while (top >= 0 && stack.length === handleVisitorOnLen[top]) {
        handleVisitorOnLen.pop();
        const toVisit = visitorStack.pop();
        top--;
        if (toVisit === undefined) {
          continue;
        }
        const visited = visitor(toVisit);
        if (allowAsync && isPromise(visited)) {
          return visited.then((): PromiseLike<void> | undefined => handleVisitor());
        }
      }
      return undefined;
    }

    const pushChild = (val: object): void => {
      stack.push(val);
    };
    // A visit copies nothing, also not the shallowKeys
    // Created on first use, so traversals without visitChildren do not pay for it
    let visitChildrenOf: VisitChildrenOf | undefined;

    // Everything after the preVisitor call - split out so it can also run from inside a resolved promise.
    const expand = (curObject: object, context: VisitContext): void => {
      didShortCut = context.shortcut ?? defaultShortcut;
      const continues = context.continue ?? defaultContinues;
      const ignoreKeys = context.ignoreKeys ?? defaultIgnoreKeys;
      const visitChildren = context.visitChildren ?? defaultVisitChildren;

      // Register that you want to be visited
      handleVisitorOnLen.push(stack.length);
      visitorStack.push(curObject);

      // Extend stack if needed. When shortcutted, should still unwind the stack, but no longer add to it.
      if (continues && !didShortCut) {
        if (visitChildren) {
          visitChildrenOf ??= this.createVisitChildrenOf(pushChild);
          visitChildrenOf(curObject, { visitChildren, ignoreKeys, shallowKeys: undefined, copiesSteps: false });
          return;
        }
        const keys = ownKeys(curObject);
        for (const key of keys) {
          if (ignoreKeys && ignoreKeys.has(key)) {
            continue;
          }
          const val = (<Record<string, unknown>> curObject)[key];
          if (val && typeof val === 'object') {
            stack.push(val);
          }
        }
      }
    };

    // The loop is wrapped so it can return at a suspension point and be called again to resume.
    const wrappedExecutionLoop = (): unknown => {
      while (stack.length > 0 && stack.length < this.maxStackSize && handleVisitorOnLen.length < this.maxStackSize) {
        const curObject = stack.pop()!;

        if (!didShortCut) {
          if (Array.isArray(curObject)) {
            // Arrays join the ancestor chain, so a cycle of arrays overflows it too.
            handleVisitorOnLen.push(stack.length);
            visitorStack.push(undefined);
            for (let i = curObject.length - 1; i >= 0; i--) {
              const val = <unknown> curObject[i];
              if (val !== null && typeof val === 'object') {
                stack.push(val);
              }
            }
            const pending = handleVisitor();
            if (pending) {
              return pending.then(wrappedExecutionLoop);
            }
            continue;
          }

          // Perform pre visit before expanding the stack
          const context = preVisitor(curObject);
          if (allowAsync && isPromise(context)) {
            return context.then((ctx): unknown => {
              expand(curObject, ctx);
              const pending = handleVisitor();
              return pending ? pending.then(wrappedExecutionLoop) : wrappedExecutionLoop();
            });
          }
          expand(curObject, <VisitContext>context);
        }
        const pending = handleVisitor();
        if (pending) {
          return pending.then(wrappedExecutionLoop);
        }
      }
      if (stack.length >= this.maxStackSize || handleVisitorOnLen.length >= this.maxStackSize) {
        throw new Error('Transform object stack overflowed');
      }
      return undefined;
    };

    return wrappedExecutionLoop();
  }
}
