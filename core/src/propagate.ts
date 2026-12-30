/**
 * The propagation solver. It only deduces: it never guesses a value to see what happens.
 *
 * Every fact it derives has the form "this variable is not this value", and is recorded as one `Inference`
 * naming the rule, the constraint, and the earlier inferences it relied on. Those links form a graph, from
 * which later milestones can cut proofs. Rules can be switched off, to find out which ones a puzzle needs.
 */
import { validatePuzzle, type Atomic, type Constraint, type ConstraintId, type Puzzle, type VarId } from "./model";

/** Every rule, simplest first. A rule is tried only when no earlier one has anything left to say. */
export const RULES = [
  "is", //            a variable is, or is not, a given value
  "equal", //         a value the equal variable cannot take
  "not-equal", //     the other variable is settled on this value
  "order", //         no smaller, or larger, value is left for the other variable
  "adjacent", //      no neighbouring value is left for the other variable
  "offset", //        the value the given distance away is gone from the other variable
  "naked-single", //  another variable of the group is settled on this value
  "hidden-single", // only this variable of the group can take some other value
  "either-unit", //   one side of an either-or is impossible, so the other must hold
  "either-both", //   both sides of an either-or rule this value out
  "naked-pair", //    two other variables of the group share the same two values
] as const;
export type Rule = (typeof RULES)[number];

/** Position of an inference in the trace. */
export type InferenceId = number;

export interface Inference {
  id: InferenceId;
  /** The value ruled out. */
  removes: { var: VarId; value: number };
  rule: Rule;
  constraint: ConstraintId;
  /** The earlier removals relied on, ascending, without repeats. Empty if the constraint alone is enough. */
  premises: InferenceId[];
  /** Only for "either-both": what each side relied on. Together they make up `premises`. */
  branches?: { left: InferenceId[]; right: InferenceId[] };
}

export type Conflict =
  /** Every value of one variable was removed. `premises` are those removals. */
  | { kind: "no-value-left"; var: VarId; constraint: ConstraintId; premises: InferenceId[] }
  /** An all-different has fewer values left than variables. `premises` removed the missing values. */
  | { kind: "too-few-values"; rule: "hidden-single"; constraint: ConstraintId; premises: InferenceId[] };

export type Verdict =
  | { status: "contradiction"; conflict: Conflict }
  | { status: "solved"; values: number[] }
  /** The enabled rules can go no further. This says nothing about how many solutions there are. */
  | { status: "stalled" };

export interface Propagation {
  verdict: Verdict;
  /** The values left for each variable. */
  domains: number[][];
  /** Every inference made, in order. */
  trace: Inference[];
}

export interface PropagateOptions {
  /** The rules to use. All of them by default. */
  rules?: Iterable<Rule>;
}

const RULE_OF: Record<Atomic["kind"], Rule> = {
  eqConst: "is",
  neqConst: "is",
  eq: "equal",
  neq: "not-equal",
  lt: "order",
  gt: "order",
  adjacent: "adjacent",
  offset: "offset",
};

/** Do these values satisfy the constraint? `y` is ignored by the kinds that have one variable. */
function allows(c: Atomic, x: number, y: number): boolean {
  switch (c.kind) {
    case "eqConst": return x === c.value;
    case "neqConst": return x !== c.value;
    case "eq": return x === y;
    case "neq": return x !== y;
    case "lt": return x < y;
    case "gt": return x > y;
    case "adjacent": return x === y + 1 || y === x + 1;
    case "offset": return x + c.by === y;
  }
}

const varsOf = (c: Atomic): VarId[] => ("b" in c ? [c.a, c.b] : [c.a]);
const merge = (...lists: InferenceId[][]): InferenceId[] => [...new Set(lists.flat())].sort((x, y) => x - y);

/** Thrown to leave the rules at once when a conflict is found. Never escapes `propagate`. */
class Stop {
  constructor(readonly conflict: Conflict) {}
}

export function propagate(p: Puzzle, options: PropagateOptions = {}): Propagation {
  validatePuzzle(p);
  const enabled = new Set<Rule>(options.rules ?? RULES);
  const trace: Inference[] = [];
  /** For each variable, the values left. */
  const left: Set<number>[] = p.variables.map((v) => new Set(v.domain));
  /** For each variable, which inference removed each lost value. */
  const removedBy: Map<number, InferenceId>[] = p.variables.map(() => new Map());

  const only = (v: VarId): number | undefined => (left[v].size === 1 ? [...left[v]][0] : undefined);
  /** The removals that leave a variable with no more than its present values. */
  const whyDomain = (v: VarId): InferenceId[] => [...removedBy[v].values()];
  /** The removals that keep a value out of these variables. Starting domains need no reason. */
  const whyGone = (value: number, vars: readonly VarId[]): InferenceId[] =>
    vars.flatMap((v) => removedBy[v].get(value) ?? []);

  function remove(v: VarId, value: number, rule: Rule, constraint: ConstraintId, premises: InferenceId[], branches?: Inference["branches"]) {
    if (!left[v].delete(value)) return;
    const id = trace.length;
    trace.push({ id, removes: { var: v, value }, rule, constraint, premises: merge(premises), ...(branches && { branches }) });
    removedBy[v].set(value, id);
    if (left[v].size === 0) throw new Stop({ kind: "no-value-left", var: v, constraint, premises: merge(whyDomain(v)) });
  }

  /** If this value of `v` cannot satisfy the constraint, the removals that make it so. Otherwise null. */
  function whyExcluded(c: Atomic, v: VarId, value: number): InferenceId[] | null {
    if (!("b" in c)) return allows(c, value, 0) ? null : [];
    const other = v === c.a ? c.b : c.a;
    const fits = (o: number) => (v === c.a ? allows(c, value, o) : allows(c, o, value));
    for (const o of left[other]) if (fits(o)) return null;
    return [...removedBy[other]].filter(([o]) => fits(o)).map(([, id]) => id);
  }

  /** If the constraint can no longer hold at all, a set of removals that shows it, none of them spare. */
  function whyImpossible(c: Atomic): InferenceId[] | null {
    if (!("b" in c)) {
      for (const x of left[c.a]) if (allows(c, x, 0)) return null;
      return [...removedBy[c.a]].filter(([x]) => allows(c, x, 0)).map(([, id]) => id);
    }
    for (const x of left[c.a]) for (const y of left[c.b]) if (allows(c, x, y)) return null;
    // Each pair of starting values that would do has lost one or both of its values. Start from every such
    // removal, then drop each one the rest can do without.
    const pairs: InferenceId[][] = [];
    for (const x of p.variables[c.a].domain)
      for (const y of p.variables[c.b].domain)
        if (allows(c, x, y)) pairs.push([...whyGone(x, [c.a]), ...whyGone(y, [c.b])]);
    const kept = new Set(pairs.flat());
    // Later removals go first, so the reason leans on facts known early.
    for (const id of [...kept].sort((x, y) => y - x)) {
      kept.delete(id);
      if (!pairs.every((pair) => pair.some((q) => kept.has(q)))) kept.add(id);
    }
    return [...kept];
  }

  /** Removes every value the constraint excludes. `because` is what makes the constraint hold, if not given. */
  function enforce(c: Atomic, rule: Rule, id: ConstraintId, because: InferenceId[] = []) {
    for (const v of varsOf(c))
      for (const value of [...left[v]]) {
        const why = whyExcluded(c, v, value);
        if (why) remove(v, value, rule, id, [...because, ...why]);
      }
  }

  function nakedSingle(vars: readonly VarId[], id: ConstraintId) {
    for (const v of vars) {
      const value = only(v);
      if (value === undefined) continue;
      for (const o of vars) if (o !== v && left[o].has(value)) remove(o, value, "naked-single", id, whyDomain(v));
    }
  }

  function hiddenSingle(vars: readonly VarId[], id: ConstraintId) {
    const possible = new Set(vars.flatMap((v) => [...left[v]]));
    // With values to spare, a value may go unused, so having one place left proves nothing.
    if (possible.size > vars.length) return;
    const lost = new Set(vars.flatMap((v) => [...removedBy[v].keys()]).filter((value) => !possible.has(value)));
    const whyAllUsed = [...lost].flatMap((value) => whyGone(value, vars));
    if (possible.size < vars.length)
      throw new Stop({ kind: "too-few-values", rule: "hidden-single", constraint: id, premises: merge(whyAllUsed) });
    for (const value of possible) {
      const places = vars.filter((v) => left[v].has(value));
      if (places.length !== 1) continue;
      const why = [...whyAllUsed, ...whyGone(value, vars)];
      for (const o of [...left[places[0]]]) if (o !== value) remove(places[0], o, "hidden-single", id, why);
    }
  }

  function nakedPair(vars: readonly VarId[], id: ConstraintId) {
    const twos = vars.filter((v) => left[v].size === 2);
    for (const [i, a] of twos.entries())
      for (const b of twos.slice(0, i)) {
        // An earlier pair may have cut either one down since the list was made.
        if (left[a].size !== 2 || left[b].size !== 2) continue;
        const pair = [...left[a]];
        if (!pair.every((value) => left[b].has(value))) continue;
        const why = [...whyDomain(a), ...whyDomain(b)];
        for (const o of vars)
          if (o !== a && o !== b) for (const value of pair) if (left[o].has(value)) remove(o, value, "naked-pair", id, why);
      }
  }

  function eitherUnit(l: Atomic, r: Atomic, id: ConstraintId) {
    const noLeft = whyImpossible(l);
    if (noLeft) return enforce(r, "either-unit", id, noLeft);
    const noRight = whyImpossible(r);
    if (noRight) enforce(l, "either-unit", id, noRight);
  }

  /** Looks one step into each side, with today's domains. Neither side is ever assumed and followed. */
  function eitherBoth(l: Atomic, r: Atomic, id: ConstraintId) {
    for (const v of varsOf(l).filter((x) => varsOf(r).includes(x)))
      for (const value of [...left[v]]) {
        const noLeft = whyExcluded(l, v, value);
        const noRight = noLeft && whyExcluded(r, v, value);
        if (noLeft && noRight)
          remove(v, value, "either-both", id, [...noLeft, ...noRight], { left: merge(noLeft), right: merge(noRight) });
      }
  }

  function apply(rule: Rule, c: Constraint, id: ConstraintId) {
    if (c.kind === "allDifferent") {
      if (rule === "naked-single") nakedSingle(c.vars, id);
      else if (rule === "hidden-single") hiddenSingle(c.vars, id);
      else if (rule === "naked-pair") nakedPair(c.vars, id);
    } else if (c.kind === "either") {
      if (rule === "either-unit") eitherUnit(c.left, c.right, id);
      else if (rule === "either-both") eitherBoth(c.left, c.right, id);
    } else if (rule === RULE_OF[c.kind]) enforce(c, rule, id);
  }

  /** Runs the first rule that has something new to say. False when none does. */
  function step(): boolean {
    for (const rule of RULES) {
      if (!enabled.has(rule)) continue;
      const before = trace.length;
      p.constraints.forEach((c, id) => apply(rule, c, id));
      if (trace.length > before) return true;
    }
    return false;
  }

  /** With rules switched off, every variable can be settled while a constraint nobody looked at is broken. */
  function satisfied(values: number[]): boolean {
    const ok = (c: Atomic) => allows(c, values[c.a], "b" in c ? values[c.b] : 0);
    return p.constraints.every((c) => {
      if (c.kind === "allDifferent") return new Set(c.vars.map((v) => values[v])).size === c.vars.length;
      return c.kind === "either" ? ok(c.left) || ok(c.right) : ok(c);
    });
  }

  let verdict: Verdict = { status: "stalled" };
  try {
    while (step());
    if (left.every((d) => d.size === 1)) {
      const values = left.map((d) => [...d][0]);
      if (satisfied(values)) verdict = { status: "solved", values };
    }
  } catch (e) {
    if (!(e instanceof Stop)) throw e;
    verdict = { status: "contradiction", conflict: e.conflict };
  }
  return { verdict, domains: left.map((d) => [...d]), trace };
}
