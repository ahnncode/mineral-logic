/**
 * Finds the best order of tests to identify one unknown candidate, by exhaustive search, and proves it is best.
 *
 * A test gives every candidate one fixed outcome. A strategy picks each test from the results so far, and may stop
 * when no test can split the candidates that are left. The best strategy has the smallest worst-case number of
 * tests, and among those the smallest total over all candidates, which is the best average if each is equally likely.
 *
 * Nothing is pruned or estimated: every test is tried on every set of candidates the search can reach.
 */

/** `outcomes[t][c]` is the outcome of test `t` on candidate `c`. */
export interface Problem {
  candidates: number;
  outcomes: number[][];
}

/** Candidates as bits: candidate `c` is in the set when bit `c` is 1. */
export type CandidateSet = number;

export type Strategy =
  | { set: CandidateSet; test: null }
  | { set: CandidateSet; test: number; branches: { outcome: number; next: Strategy }[] };

/**
 * One line of the proof that fewer tests are not enough: "from `set`, `tests` more tests cannot always finish".
 * With tests left, `replies[t]` is an outcome of test `t` that leads to another claim with one test fewer.
 * With none left, `splitBy` is a test that still tells two candidates in the set apart.
 */
export type Claim =
  | { set: CandidateSet; tests: 0; splitBy: number }
  | { set: CandidateSet; tests: number; replies: number[] };

export interface Solver {
  all: CandidateSet;
  /** The fewest tests that are always enough from this set. */
  worst(set: CandidateSet): number;
  /** The tests that keep that guarantee, best average first. Empty when no test splits the set. */
  bestTests(set: CandidateSet): number[];
  strategy(set: CandidateSet): Strategy;
  /** Proof that `worst(set) - 1` tests are not always enough. Empty when `worst(set)` is 0. */
  lowerBound(set: CandidateSet): Claim[];
  /** How many different sets the search has worked out so far. */
  searched(): number;
}

const MAX_CANDIDATES = 30;

export function createSolver(problem: Problem): Solver {
  const { candidates, outcomes } = problem;
  if (!Number.isInteger(candidates) || candidates < 1 || candidates > MAX_CANDIDATES) {
    throw new Error(`Expected 1 to ${MAX_CANDIDATES} candidates, got ${candidates}`);
  }
  outcomes.forEach((row, t) => {
    if (row.length !== candidates) throw new Error(`Test ${t} has ${row.length} outcomes for ${candidates} candidates`);
  });

  const split = (set: CandidateSet, test: number): Map<number, CandidateSet> => {
    const parts = new Map<number, CandidateSet>();
    for (let c = 0; c < candidates; c++) {
      if (set & (1 << c)) parts.set(outcomes[test][c], (parts.get(outcomes[test][c]) ?? 0) | (1 << c));
    }
    return parts;
  };
  /** Every test that tells at least two candidates in the set apart. The others can never help. */
  const splits = (set: CandidateSet) =>
    outcomes.map((_, test) => ({ test, parts: split(set, test) })).filter(({ parts }) => parts.size > 1);
  const size = (set: CandidateSet) => {
    let n = 0;
    for (let s = set; s; s &= s - 1) n++;
    return n;
  };

  const worstOf = new Map<CandidateSet, number>();
  const worst = (set: CandidateSet): number => {
    const known = worstOf.get(set);
    if (known !== undefined) return known;
    const options = splits(set).map(({ parts }) => 1 + Math.max(...[...parts.values()].map(worst)));
    const result = options.length === 0 ? 0 : Math.min(...options);
    worstOf.set(set, result);
    return result;
  };

  /**
   * The smallest total number of tests over the set's candidates, using at most `limit` on any of them. The limit
   * matters: a branch with tests to spare may use a deeper plan than its own worst case to get a better average.
   */
  const totalOf = new Map<string, number>();
  const total = (set: CandidateSet, limit: number): number => {
    if (worst(set) > limit) return Infinity;
    if (worst(set) === 0) return 0;
    const key = `${set}/${limit}`;
    const known = totalOf.get(key);
    if (known !== undefined) return known;
    const result = Math.min(...splits(set).map(({ parts }) => totalAfter(set, parts, limit)));
    totalOf.set(key, result);
    return result;
  };
  const totalAfter = (set: CandidateSet, parts: Map<number, CandidateSet>, limit: number) =>
    [...parts.values()].reduce((sum, part) => sum + total(part, limit - 1), size(set));

  const ranked = (set: CandidateSet, limit: number) =>
    splits(set)
      .map((s) => ({ ...s, total: totalAfter(set, s.parts, limit) }))
      .filter((s) => s.total < Infinity)
      .sort((a, b) => a.total - b.total || a.test - b.test);

  const build = (set: CandidateSet, limit: number): Strategy => {
    if (worst(set) === 0) return { set, test: null };
    const [{ test, parts }] = ranked(set, limit);
    const branches = [...parts].map(([outcome, part]) => ({ outcome, next: build(part, limit - 1) }));
    return { set, test, branches: branches.sort((a, b) => a.outcome - b.outcome) };
  };

  const lowerBound = (root: CandidateSet): Claim[] => {
    const claims = new Map<string, Claim>();
    const claim = (set: CandidateSet, tests: number) => {
      const key = `${set}/${tests}`;
      if (claims.has(key)) return;
      if (tests === 0) {
        claims.set(key, { set, tests: 0, splitBy: splits(set)[0].test });
        return;
      }
      const replies = outcomes.map((_, t) => [...split(set, t)].find(([, part]) => worst(part) >= tests)!);
      claims.set(key, { set, tests, replies: replies.map(([outcome]) => outcome) });
      for (const [, part] of replies) claim(part, tests - 1);
    };
    if (worst(root) > 0) claim(root, worst(root) - 1);
    return [...claims.values()];
  };

  return {
    all: 2 ** candidates - 1,
    worst,
    bestTests: (set) => ranked(set, worst(set)).map(({ test }) => test),
    strategy: (set) => build(set, worst(set)),
    lowerBound,
    searched: () => worstOf.size,
  };
}
