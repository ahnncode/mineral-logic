/**
 * The reference solver: plain backtracking, written to be obviously right rather than fast.
 *
 * It exists to check the propagation solver, so it shares no logic with it. The only import is types.
 */
import type { Atomic, Constraint, Puzzle, VarId } from "./model";

export interface CountOptions {
  /** Stop after finding this many solutions. */
  solutionLimit?: number;
  /** Stop after visiting this many search nodes. A node count, unlike a clock, gives the same answer every run. */
  nodeLimit?: number;
}

export interface CountResult {
  /**
   * exact: the whole space was searched, so `solutions` is all of them.
   * capped: stopped at `solutionLimit`, and at least one more solution exists.
   * unknown: ran out of nodes. `solutions` holds any found so far, and nothing else is known.
   */
  status: "exact" | "capped" | "unknown";
  count: number;
  /** Each solution lists one value per variable, in variable order. */
  solutions: number[][];
  nodes: number;
}

function atomicHolds(c: Atomic, values: readonly number[]): boolean {
  switch (c.kind) {
    case "eqConst": return values[c.a] === c.value;
    case "neqConst": return values[c.a] !== c.value;
    case "eq": return values[c.a] === values[c.b];
    case "neq": return values[c.a] !== values[c.b];
    case "lt": return values[c.a] < values[c.b];
    case "gt": return values[c.a] > values[c.b];
    case "adjacent": return Math.abs(values[c.a] - values[c.b]) === 1;
    case "offset": return values[c.b] - values[c.a] === c.by;
  }
}

/** Is this constraint satisfied by a complete assignment? */
export function holds(c: Constraint, values: readonly number[]): boolean {
  if (c.kind === "either") return atomicHolds(c.left, values) || atomicHolds(c.right, values);
  if (c.kind === "allDifferent") {
    for (let i = 0; i < c.vars.length; i++)
      for (let j = 0; j < i; j++) if (values[c.vars[i]] === values[c.vars[j]]) return false;
    return true;
  }
  return atomicHolds(c, values);
}

const atomicVars = (c: Atomic): VarId[] => ("b" in c ? [c.a, c.b] : [c.a]);

/**
 * Counts solutions by trying every value of every variable, in order. A constraint is tested as soon as its
 * last variable has a value. An all-different is split into pairs, so a repeat is noticed when it happens.
 */
export function countSolutions(p: Puzzle, options: CountOptions = {}): CountResult {
  const { solutionLimit = Infinity, nodeLimit = Infinity } = options;

  const testsAt: Constraint[][] = p.variables.map(() => []);
  const testWhenKnown = (c: Constraint, vars: VarId[]) => testsAt[Math.max(...vars)].push(c);
  for (const c of p.constraints) {
    if (c.kind === "allDifferent") {
      c.vars.forEach((a, i) => c.vars.slice(0, i).forEach((b) => testWhenKnown({ kind: "neq", a, b }, [a, b])));
    } else if (c.kind === "either") testWhenKnown(c, [...atomicVars(c.left), ...atomicVars(c.right)]);
    else testWhenKnown(c, atomicVars(c));
  }

  const values: number[] = [];
  const solutions: number[][] = [];
  let nodes = 0;
  let status: CountResult["status"] = "exact";

  const search = (v: VarId): void => {
    if (v === p.variables.length) {
      if (solutions.length >= solutionLimit) status = "capped";
      else solutions.push([...values]);
      return;
    }
    for (const value of p.variables[v].domain) {
      if (status !== "exact") return;
      if (nodes === nodeLimit) {
        status = "unknown";
        return;
      }
      nodes++;
      values[v] = value;
      if (testsAt[v].every((c) => holds(c, values))) search(v + 1);
    }
  };
  search(0);
  return { status, count: solutions.length, solutions, nodes };
}
