/**
 * Checks a strategy and a lower-bound proof without searching and without trusting the search that made them.
 * It imports only types from strategy.ts, and works on plain lists of candidates instead of bits.
 *
 * Together the two checks pin the answer down: the strategy shows that so many tests are always enough, and the
 * claims show that one fewer is not.
 */
import type { CandidateSet, Claim, Problem, Strategy } from "./strategy";

export interface StrategyReport {
  errors: string[];
  /** Tests used on each candidate. */
  counts: number[];
}

const listed = (problem: Problem, set: CandidateSet) =>
  Array.from({ length: problem.candidates }, (_, c) => c).filter((c) => Math.floor(set / 2 ** c) % 2 === 1);

const distinct = (problem: Problem, test: number, members: number[]) => [...new Set(members.map((c) => problem.outcomes[test][c]))];

/** Follows the strategy for every candidate in `set` and checks that it ends where no test can tell more. */
export function checkStrategy(problem: Problem, set: CandidateSet, strategy: Strategy): StrategyReport {
  const errors: string[] = [];
  const counts = new Array<number>(problem.candidates).fill(0);
  const visit = (node: Strategy, members: number[], path: string) => {
    if (listed(problem, node.set).join() !== members.join()) errors.push(`${path}: lists the wrong candidates`);
    if (node.test === null) {
      const missed = problem.outcomes.findIndex((_, t) => distinct(problem, t, members).length > 1);
      if (missed >= 0) errors.push(`${path}: stops although test ${missed} still splits it`);
      return;
    }
    const row = problem.outcomes[node.test];
    if (!row) return void errors.push(`${path}: test ${node.test} does not exist`);
    const possible = distinct(problem, node.test, members);
    const covered = node.branches.map((b) => b.outcome);
    if ([...possible].sort().join() !== [...covered].sort().join()) errors.push(`${path}: branches do not match the possible outcomes`);
    if (possible.length < 2) return void errors.push(`${path}: test ${node.test} splits nothing`);
    for (const c of members) counts[c]++;
    for (const { outcome, next } of node.branches) visit(next, members.filter((c) => row[c] === outcome), `${path}/${node.test}=${outcome}`);
  };
  visit(strategy, listed(problem, set), "start");
  return { errors, counts };
}

/** Checks that the claims prove `tests` tests are not always enough to finish from `set`. */
export function checkLowerBound(problem: Problem, set: CandidateSet, tests: number, claims: Claim[]): string[] {
  const errors: string[] = [];
  const key = (members: number[], left: number) => `{${members.join(" ")}} in ${left}`;
  const claimed = new Set(claims.map((c) => key(listed(problem, c.set), c.tests)));
  const root = key(listed(problem, set), tests);
  if (!claimed.has(root)) errors.push(`${root}: not claimed`);
  for (const c of claims) {
    const members = listed(problem, c.set);
    const name = key(members, c.tests);
    if (!Number.isInteger(c.tests) || c.tests < 0) errors.push(`${name}: not a count of tests`);
    else if ("splitBy" in c) {
      if (c.tests !== 0) errors.push(`${name}: has tests left but answers none`);
      if (!problem.outcomes[c.splitBy] || distinct(problem, c.splitBy, members).length < 2) errors.push(`${name}: test ${c.splitBy} splits nothing`);
    } else if (c.tests === 0) errors.push(`${name}: shows no test that still splits it`);
    else {
      // Every test must be answered, including useless ones, and each answer must lead to a claim with one test fewer.
      problem.outcomes.forEach((row, t) => {
        const rest = members.filter((m) => row[m] === c.replies[t]);
        if (!claimed.has(key(rest, c.tests - 1))) errors.push(`${name}: the answer to test ${t} leads to no claim`);
      });
    }
  }
  return errors;
}
