/**
 * Proofs, and the search for the shortest one.
 *
 * A proof starts from the values already crossed out on a board and settles one variable or more. A step is one
 * rule applied to one constraint, however many values it crosses out. The shortest proof has the fewest steps;
 * among those, the one using the fewest clues is chosen.
 *
 * This file searches over proofs, never over answers: no value is ever assumed. `check.ts` judges the result
 * without sharing any of this code.
 */
import type { ConstraintId, Puzzle, VarId } from "./model";
import type { Rule } from "./propagate";
import { isSingle, stepsOf, strikeOut, type Board, type Hit, type Move, type Steps } from "./steps";

/** "This variable is not this value." */
export interface Fact {
  var: VarId;
  value: number;
}

export interface ProofStep {
  rule: Rule;
  constraint: ConstraintId;
  /** What the step crosses out, leaving out anything the rest of the proof has no use for. */
  removes: Fact[];
  /** The facts it relies on, none of them spare. Each was on the board already or removed by an earlier step. */
  premises: Fact[];
  /** 1 if it relies only on the board; otherwise one more than the deepest step it relies on. */
  depth: number;
}

export interface Proof {
  /** The variables settled, each with the one value it has left. */
  settles: Fact[];
  steps: ProofStep[];
}

export interface ShortestOptions {
  /** The variables worth settling. Every variable by default. */
  targets?: readonly VarId[];
  /** Which clue a constraint states, or null if it is not a clue. By default each constraint counts as one. */
  clueOf?: (c: ConstraintId) => number | null;
  /** Stop after visiting this many search nodes. The search says so, in `shortest` and `fewestClues`. */
  nodeLimit?: number;
}

export interface ShortestProof {
  proof: Proof;
  /** The clues used, ascending. */
  clues: number[];
  /** No proof that settles a new target has fewer steps. False if the search ran out of nodes first. */
  shortest: boolean;
  /** No proof with this many steps uses fewer clues. False if the search ran out of nodes first. */
  fewestClues: boolean;
  nodes: number;
}

/** The board on which each variable has these values left. */
export function boardOf(s: Steps, left: readonly (readonly number[])[]): Board {
  return left.map((values) => values.reduce((mask, value) => mask | (1 << s.values.indexOf(value)), 0));
}

/** Applies every open step at once, over and over, until `done`. Gives the moves of each round, or null if stuck. */
function inRounds(s: Steps, start: Board, done: (board: Board) => boolean, limit = Infinity): Move[][] | null {
  const rounds: Move[][] = [];
  let board = start;
  let open: Iterable<Move> = s.moves;
  while (!done(board)) {
    if (rounds.length === limit) return null;
    const next = [...board];
    const round: Move[] = [];
    const reopened = new Set<Move>();
    for (const move of open) {
      const hits = move.ruledOut(board).filter((h) => (next[h.var] & h.mask) !== 0);
      if (hits.length === 0) continue;
      round.push(move);
      for (const h of hits) {
        next[h.var] &= ~h.mask;
        for (const w of s.watching[h.var]) reopened.add(w);
      }
    }
    if (round.length === 0) return null;
    rounds.push(round);
    board = next;
    open = reopened;
  }
  return rounds;
}

/** Runs only the `free` moves to the end, changing `board`. True as soon as a target is settled. */
function runFree(s: Steps, board: number[], free: Uint8Array, first: Move[], isTarget: Uint8Array): boolean {
  const queued = new Uint8Array(s.moves.length);
  const queue = [...first];
  for (const m of queue) queued[m.id] = 1;
  while (queue.length > 0) {
    const move = queue.pop()!;
    queued[move.id] = 0;
    for (const h of move.ruledOut(board)) {
      board[h.var] &= ~h.mask;
      if (isTarget[h.var] && isSingle(board[h.var])) return true;
      for (const w of s.watching[h.var])
        if (free[w.id] && !queued[w.id]) {
          queued[w.id] = 1;
          queue.push(w);
        }
    }
  }
  return false;
}

/**
 * A number of groups of moves that no proof from this board can do with less than, counting up to `limit`.
 *
 * Let the free moves run. If no target is settled, any proof needs a move from outside, so free as many groups
 * as possible without settling a target; the ones left over are a set that every proof must draw on. Count one,
 * free that set too, and go again. The sets never overlap, so each count is a separate move, or clue.
 */
function atLeast(s: Steps, start: Board, isTarget: Uint8Array, groups: readonly Move[][], alwaysFree: readonly Move[], limit: number): number {
  const free = new Uint8Array(s.moves.length);
  for (const m of alwaysFree) free[m.id] = 1;
  let board = [...start];
  let first = [...alwaysFree];
  for (let count = 0; ; count++) {
    if (count > limit || runFree(s, board, free, first, isTarget)) return count;
    const tried = free.slice();
    let reached = board;
    const needed: Move[] = [];
    for (const group of groups) {
      if (free[group[0].id]) continue;
      const trial = [...reached];
      for (const m of group) tried[m.id] = 1;
      if (runFree(s, trial, tried, group, isTarget)) {
        for (const m of group) tried[m.id] = 0;
        needed.push(...group);
      } else reached = trial;
    }
    if (needed.length === 0) return Infinity;
    for (const m of needed) free[m.id] = 1;
    first = needed;
  }
}

/** Writes out a list of moves as a proof that `targets` are settled, dropping whatever it can do without. */
function writeProof(p: Puzzle, s: Steps, start: Board, rounds: readonly Move[][], targets: readonly VarId[]): Proof {
  // Forwards: what each move crossed out, and the board it saw.
  const made: { move: Move; hits: Hit[]; before: Board }[] = [];
  let board = start;
  for (const round of rounds) {
    let next = board;
    for (const move of round) {
      const hits = move.ruledOut(board).flatMap((h) => (h.mask & next[h.var] ? [{ var: h.var, mask: h.mask & next[h.var] }] : []));
      made.push({ move, hits, before: board });
      next = strikeOut(next, hits);
    }
    board = next;
  }

  // Backwards: keep only what something later needs.
  const needed = p.variables.map(() => 0);
  for (const v of targets) needed[v] = start[v] & ~board[v];
  const facts = (hits: readonly Hit[]): Fact[] =>
    hits.flatMap((h) => s.values.flatMap((value, k) => (h.mask & (1 << k) ? [{ var: h.var, value }] : [])));
  const kept: Omit<ProofStep, "depth">[] = [];
  for (const { move, hits, before } of [...made].reverse()) {
    const useful = hits.flatMap((h) => (h.mask & needed[h.var] ? [{ var: h.var, mask: h.mask & needed[h.var] }] : []));
    if (useful.length === 0) continue;
    const premises = whyOpen(s, move, before, useful, start);
    for (const h of premises) needed[h.var] |= h.mask & start[h.var];
    kept.push({ rule: move.rule, constraint: move.constraint, removes: facts(useful), premises: facts(premises) });
  }

  const depthOf = new Map<string, number>();
  const key = (f: Fact) => `${f.var}=${f.value}`;
  const steps = kept.reverse().map((step) => {
    const depth = 1 + Math.max(0, ...step.premises.map((f) => depthOf.get(key(f)) ?? 0));
    for (const f of step.removes) depthOf.set(key(f), depth);
    return { ...step, depth };
  });
  return { settles: targets.map((v) => ({ var: v, value: s.values[31 - Math.clz32(board[v])] })), steps };
}

/** A smallest set of crossed-out values, of those gone from `before`, on which the move still rules `useful` out. */
function whyOpen(s: Steps, move: Move, before: Board, useful: readonly Hit[], start: Board): Hit[] {
  const board = [...before];
  const stillOpen = () => {
    const hits = move.ruledOut(board);
    return useful.every((u) => hits.some((h) => h.var === u.var && (u.mask & ~h.mask) === 0));
  };
  // Facts the proof had to work for are given up first, then those already on the player's board.
  for (const recent of [true, false])
    s.start.forEach((all, v) => {
      if (!s.watching[v].includes(move)) return;
      const gone = all & ~before[v] & (recent ? start[v] : ~start[v]);
      for (let bit = 1 << 30; bit > 0; bit >>= 1) {
        if ((gone & bit) === 0) continue;
        board[v] |= bit;
        if (!stillOpen()) board[v] &= ~bit;
      }
    });
  return s.start.flatMap((all, v) => (all & ~board[v] && s.watching[v].includes(move) ? [{ var: v, mask: all & ~board[v] }] : []));
}

/**
 * The proof that settles every target with the shortest longest chain of steps. No order of working can make
 * the chain shorter. Null if the rules cannot settle them all.
 */
export function shallowestProof(p: Puzzle, targets: readonly VarId[] = p.variables.map((_, v) => v)): Proof | null {
  const s = stepsOf(p);
  const rounds = inRounds(s, s.start, (board) => targets.every((v) => isSingle(board[v])));
  return rounds && writeProof(p, s, s.start, rounds, targets);
}

/**
 * The shortest proof that settles any one target not settled yet. Null if there are none left, or the rules
 * cannot settle one. `left` is the board: the values not crossed out yet, for each variable. It must still hold
 * an answer. From a board with a wrong cross on it, "shortest" is not promised.
 */
export function shortestProof(p: Puzzle, left: readonly (readonly number[])[], options: ShortestOptions = {}): ShortestProof | null {
  const { targets = p.variables.map((_, v) => v), clueOf = (c: ConstraintId) => c, nodeLimit = Infinity } = options;
  const s = stepsOf(p);
  const start = boardOf(s, left);
  const open = targets.filter((v) => !isSingle(start[v]));
  const isTarget = new Uint8Array(start.length);
  for (const v of open) isTarget[v] = 1;
  const done = (board: Board) => open.some((v) => isSingle(board[v]));

  const quick = open.length > 0 ? inRounds(s, start, done) : null;
  if (!quick) return null;

  const each = s.moves.map((m) => [m]);
  const notClues: Move[] = [];
  const byClue = new Map<number, Move[]>();
  for (const m of s.moves) {
    const clue = clueOf(m.constraint);
    if (clue === null) notClues.push(m);
    else byClue.set(clue, [...(byClue.get(clue) ?? []), m]);
  }
  /** How many clues a proof must use beyond those in `used`. */
  const cluesNeeded = (board: Board, used: ReadonlySet<number>, limit: number) =>
    atLeast(s, board, isTarget, [...byClue].filter(([c]) => !used.has(c)).map(([, m]) => m),
      [...notClues, ...[...used].flatMap((c) => byClue.get(c)!)], limit);

  let nodes = 0;
  let stopped = false;
  let best: { path: Move[]; clues: ReadonlySet<number> } | null = null as { path: Move[]; clues: ReadonlySet<number> } | null;
  const enough = cluesNeeded(start, new Set(), Infinity);

  /** `skip` holds moves whose use from here on was fully explored in an earlier branch, and what they said then. */
  function search(board: Board, stepsLeft: number, path: Move[], used: ReadonlySet<number>, skip: ReadonlyMap<Move, Hit[]>): void {
    if (stopped || (best && (best.clues.size === enough || used.size >= best.clues.size))) return;
    if (done(board)) {
      best = { path, clues: used };
      return;
    }
    if (stepsLeft === 0) return;
    if (nodes >= nodeLimit) {
      stopped = true;
      return;
    }
    nodes++;
    if (stepsLeft > 1 && !inRounds(s, board, done, stepsLeft)) return;
    if (stepsLeft > 2 && atLeast(s, board, isTarget, each, [], stepsLeft) > stepsLeft) return;
    if (best && stepsLeft > 1 && used.size + cluesNeeded(board, used, best.clues.size) >= best.clues.size) return;

    const explored = new Map(skip);
    for (const move of s.moves) {
      const hits = move.ruledOut(board);
      if (hits.length === 0) continue;
      // Steps can be done as soon as they are open, so a proof that uses this one later was already covered.
      const before = explored.get(move);
      if (before && hits.every((h) => before.some((b) => b.var === h.var && (h.mask & ~b.mask) === 0))) continue;
      const next = strikeOut(board, hits);
      if (stepsLeft > 1 || done(next)) {
        const clue = clueOf(move.constraint);
        search(next, stepsLeft - 1, [...path, move], clue === null || used.has(clue) ? used : new Set([...used, clue]), explored);
      }
      explored.set(move, hits);
    }
  }
  for (let length = Math.max(quick.length, atLeast(s, start, isTarget, each, [], Infinity)); !best && !stopped; length++)
    search(start, length, [], new Set(), new Map());

  let board = start;
  const rounds = best ? best.path.map((m) => [m]) : quick;
  for (const round of rounds) board = strikeOut(board, round.flatMap((m) => m.ruledOut(board)));
  const proof = writeProof(p, s, start, rounds, [open.find((v) => isSingle(board[v]))!]);
  const clues = [...new Set(proof.steps.flatMap((step) => clueOf(step.constraint) ?? []))].sort((a, b) => a - b);
  return { proof, clues, shortest: best !== null, fewestClues: best !== null && !stopped, nodes };
}
