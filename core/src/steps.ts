/**
 * One step of reasoning at a time: everything a single rule and a single constraint say about a board.
 *
 * The propagation solver runs its rules to the end and keeps the one reason it happened to find. Looking for
 * the shortest proof needs every step that is open at each point, so the same rules are written here a second
 * time, as functions from a board to what they rule out. The tests hold the two versions to each other.
 *
 * As long as the board still holds an answer, every rule here only gains from knowing more: a step that is open
 * stays open, or is already done, however many other values are crossed out first. The proof search and the
 * depth of a proof both rest on that.
 */
import type { Atomic, Constraint, ConstraintId, Puzzle, VarId } from "./model";
import type { Rule } from "./propagate";

/** The values left for each variable, as bits. Bit `k` stands for `Steps.values[k]` in every variable. */
export type Board = readonly number[];

/** Values ruled out of one variable. */
export interface Hit {
  var: VarId;
  mask: number;
}

/** A rule applied to one constraint, at one place in it. */
export interface Move {
  /** Position in `Steps.moves`. */
  id: number;
  rule: Rule;
  constraint: ConstraintId;
  /** What this rules out on a given board, leaving out what is already gone. */
  ruledOut(board: Board): Hit[];
}

export interface Steps {
  /** Every value in the puzzle, in ascending order. */
  values: number[];
  start: Board;
  moves: Move[];
  /** For each variable, the moves that may have more to say once it loses a value. */
  watching: Move[][];
}

/** Bits are held in a 32-bit integer. */
const MAX_VALUES = 30;
export const isSingle = (mask: number): boolean => mask !== 0 && (mask & (mask - 1)) === 0;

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

function allows(c: Atomic, x: number, y: number): boolean {
  switch (c.kind) {
    case "eqConst": return x === c.value;
    case "neqConst": return x !== c.value;
    case "eq": return x === y;
    case "neq": return x !== y;
    case "lt": return x < y;
    case "gt": return x > y;
    case "adjacent": return Math.abs(x - y) === 1;
    case "offset": return y - x === c.by;
  }
}

/** One variable of a constraint, and which of its values the constraint excludes on a board. */
interface Side {
  var: VarId;
  excluded(board: Board): number;
}

function mentions(c: Constraint): VarId[] {
  if (c.kind === "allDifferent") return [...c.vars];
  const atoms = c.kind === "either" ? [c.left, c.right] : [c];
  return [...new Set(atoms.flatMap((a) => ("b" in a ? [a.a, a.b] : [a.a])))];
}

/** Expects a puzzle that `validatePuzzle` accepts. */
export function stepsOf(p: Puzzle): Steps {
  const values = [...new Set(p.variables.flatMap((v) => v.domain))].sort((a, b) => a - b);
  if (values.length > MAX_VALUES) throw new Error(`the puzzle has ${values.length} different values, and the most is ${MAX_VALUES}`);
  const maskOf = (keep: (value: number) => boolean) => values.reduce((mask, value, k) => (keep(value) ? mask | (1 << k) : mask), 0);
  const start = p.variables.map((v) => maskOf((x) => v.domain.includes(x)));
  const moves: Move[] = [];
  const watching: Move[][] = p.variables.map(() => []);

  function add(rule: Rule, constraint: ConstraintId, ruledOut: (board: Board) => Hit[]) {
    const move: Move = { id: moves.length, rule, constraint, ruledOut };
    moves.push(move);
    for (const v of mentions(p.constraints[constraint])) watching[v].push(move);
  }

  function sidesOf(c: Atomic): Side[] {
    if (!("b" in c)) {
      const bad = maskOf((x) => !allows(c, x, 0));
      return [{ var: c.a, excluded: () => bad }];
    }
    const side = (v: VarId, other: VarId, ok: (x: number, y: number) => boolean): Side => {
      // For each value of `v`, the values of the other variable that go with it.
      const partners = values.map((x) => maskOf((y) => ok(x, y)));
      return {
        var: v,
        excluded: (board) => {
          let mask = 0;
          for (let k = 0; k < partners.length; k++) if ((partners[k] & board[other]) === 0) mask |= 1 << k;
          return mask;
        },
      };
    };
    return [side(c.a, c.b, (x, y) => allows(c, x, y)), side(c.b, c.a, (y, x) => allows(c, x, y))];
  }

  /** Removes one set of values from each of these variables. */
  const strike = (board: Board, vars: readonly VarId[], gone: number): Hit[] => {
    const out: Hit[] = [];
    for (const v of vars) if (gone & board[v]) out.push({ var: v, mask: gone & board[v] });
    return out;
  };
  const enforce = (board: Board, sides: readonly Side[]): Hit[] => {
    const out: Hit[] = [];
    for (const s of sides) {
      const mask = s.excluded(board) & board[s.var];
      if (mask) out.push({ var: s.var, mask });
    }
    return out;
  };
  const impossible = (board: Board, [side]: readonly Side[]) => (board[side.var] & ~side.excluded(board)) === 0;

  function eitherOr(l: Atomic, r: Atomic, id: ConstraintId) {
    const [left, right] = [sidesOf(l), sidesOf(r)];
    add("either-unit", id, (board) => {
      if (impossible(board, left)) return enforce(board, right);
      return impossible(board, right) ? enforce(board, left) : [];
    });
    const shared = left.flatMap((x) => right.filter((y) => y.var === x.var).map((y) => [x, y]));
    if (shared.length > 0)
      add("either-both", id, (board) => shared.flatMap(([x, y]) => strike(board, [x.var], x.excluded(board) & y.excluded(board))));
  }

  function allDifferent(vars: readonly VarId[], id: ConstraintId) {
    const without = (...skip: VarId[]) => vars.filter((v) => !skip.includes(v));
    for (const v of vars) {
      const others = without(v);
      add("naked-single", id, (board) => (isSingle(board[v]) ? strike(board, others, board[v]) : []));
    }
    const listed = vars.reduce((mask, v) => mask | start[v], 0);
    for (let bit = 1; bit <= listed; bit <<= 1) {
      if ((listed & bit) === 0) continue;
      add("hidden-single", id, (board) => {
        let possible = 0;
        let place = -1;
        for (const v of vars) {
          possible |= board[v];
          if ((board[v] & bit) === 0) continue;
          if (place >= 0) return [];
          place = v;
        }
        // With values to spare, a value may go unused, so having one place left proves nothing.
        if (place < 0 || popcount(possible) > vars.length) return [];
        return strike(board, [place], ~bit);
      });
    }
    // Two variables with two values between them. When one of the two is already settled, forgetting what
    // settled it leaves a plain pair, so this is the same rule leaning on fewer facts.
    vars.forEach((a, i) => {
      for (const b of vars.slice(0, i)) {
        const others = without(a, b);
        if (others.length > 0)
          add("naked-pair", id, (board) => (popcount(board[a] | board[b]) === 2 ? strike(board, others, board[a] | board[b]) : []));
      }
    });
  }

  p.constraints.forEach((c, id) => {
    if (c.kind === "allDifferent") return allDifferent(c.vars, id);
    if (c.kind === "either") return eitherOr(c.left, c.right, id);
    const sides = sidesOf(c);
    add(RULE_OF[c.kind], id, (board) => enforce(board, sides));
  });
  return { values, start, moves, watching };
}

export function popcount(mask: number): number {
  let n = 0;
  for (; mask !== 0; mask &= mask - 1) n++;
  return n;
}

export function strikeOut(board: Board, hits: readonly Hit[]): Board {
  const next = [...board];
  for (const h of hits) next[h.var] &= ~h.mask;
  return next;
}
