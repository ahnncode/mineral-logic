/**
 * The constraint model: a finite-domain puzzle described as plain data.
 *
 * There are no closures here, so a puzzle and the reasons recorded against it can be stored, compared, and
 * later checked by something that shares no code with the solver.
 */

/** Position of a variable in `Puzzle.variables`. */
export type VarId = number;
/** Position of a constraint in `Puzzle.constraints`. */
export type ConstraintId = number;

export interface Variable {
  name: string;
  /** The values it may take: distinct integers. */
  domain: readonly number[];
}

/** A constraint on one or two variables. Only these may appear inside an either-or. */
export type Atomic =
  | { kind: "eqConst"; a: VarId; value: number }
  | { kind: "neqConst"; a: VarId; value: number }
  | { kind: "eq"; a: VarId; b: VarId }
  | { kind: "neq"; a: VarId; b: VarId }
  | { kind: "lt"; a: VarId; b: VarId }
  | { kind: "gt"; a: VarId; b: VarId }
  /** The two values differ by exactly one. */
  | { kind: "adjacent"; a: VarId; b: VarId }
  /** `b` is exactly `by` more than `a`. */
  | { kind: "offset"; a: VarId; b: VarId; by: number };

export type Constraint =
  | Atomic
  | { kind: "allDifferent"; vars: readonly VarId[] }
  /** At least one side holds. Both may: this is an inclusive or. */
  | { kind: "either"; left: Atomic; right: Atomic };

export interface Puzzle {
  variables: readonly Variable[];
  constraints: readonly Constraint[];
}

/** Throws if the puzzle is malformed. A puzzle that is well formed but has no solution is fine. */
export function validatePuzzle(p: Puzzle): void {
  p.variables.forEach((v, i) => {
    const at = `variable ${i} (${v.name})`;
    if (v.domain.length === 0) throw new Error(`${at} has an empty domain`);
    if (!v.domain.every(Number.isSafeInteger)) throw new Error(`${at} has a value that is not an integer`);
    if (new Set(v.domain).size !== v.domain.length) throw new Error(`${at} lists a value twice`);
  });
  const known = (v: VarId, at: string) => {
    if (!Number.isInteger(v) || v < 0 || v >= p.variables.length) throw new Error(`${at} uses unknown variable ${v}`);
  };
  const atomic = (c: Atomic, at: string) => {
    known(c.a, at);
    if ("b" in c) {
      known(c.b, at);
      if (c.a === c.b) throw new Error(`${at} relates variable ${c.a} to itself`);
    }
    if ("value" in c && !Number.isSafeInteger(c.value)) throw new Error(`${at} has a value that is not an integer`);
    if ("by" in c && !Number.isSafeInteger(c.by)) throw new Error(`${at} has an offset that is not an integer`);
  };
  p.constraints.forEach((c, i) => {
    const at = `constraint ${i} (${c.kind})`;
    if (c.kind === "allDifferent") {
      c.vars.forEach((v) => known(v, at));
      if (new Set(c.vars).size !== c.vars.length) throw new Error(`${at} lists a variable twice`);
    } else if (c.kind === "either") {
      atomic(c.left, `${at} left side`);
      atomic(c.right, `${at} right side`);
    } else atomic(c, at);
  });
}
