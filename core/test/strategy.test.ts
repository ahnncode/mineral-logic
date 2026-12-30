import { describe, expect, it } from "vitest";
import { createSolver, type Claim, type Problem, type Strategy } from "../src/strategy";
import { checkLowerBound, checkStrategy } from "../src/strategyCheck";
import { rng } from "./sampler";

/**
 * The reference: write out every strategy's worst case and total, with no memory, no bits and no shortcuts, and
 * take the smallest pair. It shares no code with the solver.
 */
function everyStrategy(outcomes: number[][], members: number[]): { worst: number; total: number }[] {
  const found: { worst: number; total: number }[] = [];
  let canSplit = false;
  for (const row of outcomes) {
    const groups = [...new Set(members.map((m) => row[m]))].map((o) => members.filter((m) => row[m] === o));
    if (groups.length < 2) continue;
    canSplit = true;
    let combined = [{ worst: 0, total: 0 }];
    for (const group of groups) {
      const inner = everyStrategy(outcomes, group);
      combined = unique(combined.flatMap((a) => inner.map((b) => ({ worst: Math.max(a.worst, b.worst), total: a.total + b.total }))));
    }
    found.push(...combined.map((s) => ({ worst: s.worst + 1, total: s.total + members.length })));
  }
  return canSplit ? unique(found) : [{ worst: 0, total: 0 }];
}
const unique = (list: { worst: number; total: number }[]) => [...new Map(list.map((s) => [`${s.worst}/${s.total}`, s])).values()];

function randomProblem(seed: number): Problem {
  const r = rng(seed);
  const candidates = 1 + r.int(7);
  const outcomes = Array.from({ length: r.int(8) }, () => {
    // Lopsided tests, where most candidates share an outcome, are what make a problem need many tests.
    const lopsided = r.chance(0.6);
    const kinds = 2 + r.int(2);
    return Array.from({ length: candidates }, () => (lopsided && r.chance(0.75) ? 0 : r.int(kinds)));
  });
  return { candidates, outcomes };
}

const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);

describe("the best strategy", () => {
  it("needs one yes-or-no test per halving", () => {
    const bits = [0, 1, 2].map((b) => Array.from({ length: 8 }, (_, c) => (c >> b) & 1));
    const solver = createSolver({ candidates: 8, outcomes: bits });
    expect(solver.worst(solver.all)).toBe(3);
  });

  it("needs one test per candidate but the last when each test only picks out one", () => {
    const outcomes = [0, 1, 2, 3, 4].map((t) => [0, 1, 2, 3, 4].map((c) => (c === t ? 1 : 0)));
    const solver = createSolver({ candidates: 5, outcomes });
    expect(solver.worst(solver.all)).toBe(4);
  });

  it("stops when no test can tell the rest apart, and says 0 when none ever could", () => {
    const twins = createSolver({ candidates: 3, outcomes: [[0, 0, 1]] });
    expect(twins.worst(twins.all)).toBe(1);
    const none = createSolver({ candidates: 3, outcomes: [[0, 0, 0]] });
    expect([none.worst(none.all), none.bestTests(none.all), none.lowerBound(none.all)]).toEqual([0, [], []]);
  });

  it("lets a branch with tests to spare go deeper when that lowers the average", () => {
    // Candidates 0 to 5 need 2 tests, with a total of 12, but only 11 if one of them may take 3.
    // Candidates 6 to 9 need 3 tests, and test 4 tells the two groups apart. The order of the tests matters too:
    // it makes the search meet the same sets with different limits, so mixing those up gives a total of 31.
    const outcomes = [
      [0, 0, 0, 0, 0, 0, 0, 1, 0, 0],
      [0, 0, 0, 0, 0, 0, 0, 0, 1, 0],
      [0, 0, 0, 0, 0, 0, 1, 0, 0, 0],
      [0, 2, 2, 0, 0, 0, 2, 0, 0, 0],
      [0, 0, 0, 0, 0, 0, 1, 1, 1, 1],
      [0, 0, 0, 3, 0, 0, 0, 0, 0, 0],
      [1, 0, 0, 0, 1, 1, 0, 0, 0, 0],
      [1, 0, 1, 0, 1, 1, 0, 0, 0, 0],
    ];
    const problem = { candidates: 10, outcomes };
    const solver = createSolver(problem);
    const first = 0b111111;
    expect(sum(checkStrategy(problem, first, solver.strategy(first)).counts)).toBe(12);
    const best = everyStrategy(outcomes, [0, 1, 2, 3, 4, 5, 6, 7, 8, 9]).sort((a, b) => a.worst - b.worst || a.total - b.total)[0];
    const { errors, counts } = checkStrategy(problem, solver.all, solver.strategy(solver.all));
    expect(errors).toEqual([]);
    expect({ worst: Math.max(...counts), total: sum(counts) }).toEqual(best);
    expect(best).toEqual({ worst: 4, total: 30 });
  });

  it("refuses more candidates than it can hold, and tests with missing outcomes", () => {
    expect(() => createSolver({ candidates: 31, outcomes: [] })).toThrow("1 to 30");
    expect(() => createSolver({ candidates: 3, outcomes: [[0, 1]] })).toThrow("2 outcomes for 3");
  });

  it("matches a list of every possible strategy on 10,000 seeded problems, with a valid proof each time", () => {
    const failures: string[] = [];
    const byWorst = new Map<number, number>();
    const start = performance.now();
    for (let seed = 0; seed < 10_000; seed++) {
      const problem = randomProblem(seed);
      const solver = createSolver(problem);
      const worst = solver.worst(solver.all);
      const members = Array.from({ length: problem.candidates }, (_, c) => c);
      const best = everyStrategy(problem.outcomes, members).sort((a, b) => a.worst - b.worst || a.total - b.total)[0];
      const { errors, counts } = checkStrategy(problem, solver.all, solver.strategy(solver.all));
      byWorst.set(worst, (byWorst.get(worst) ?? 0) + 1);
      if (worst !== best.worst) failures.push(`seed ${seed}: worst case ${worst}, reference ${best.worst}`);
      if (Math.max(...counts) !== worst) failures.push(`seed ${seed}: the strategy uses ${Math.max(...counts)}, not ${worst}`);
      if (sum(counts) !== best.total) failures.push(`seed ${seed}: total ${sum(counts)}, reference ${best.total}`);
      if (worst > 0) errors.push(...checkLowerBound(problem, solver.all, worst - 1, solver.lowerBound(solver.all)));
      failures.push(...errors.map((e) => `seed ${seed}: ${e}`));

      // bestTests must be exactly the tests whose worst branch leaves one test fewer.
      const keeps = problem.outcomes.flatMap((row, t) => {
        const groups = [...new Set(row)].map((o) => members.filter((m) => row[m] === o));
        const after = groups.map((g) => Math.min(...everyStrategy(problem.outcomes, g).map((s) => s.worst)));
        return groups.length > 1 && 1 + Math.max(...after) === worst ? [t] : [];
      });
      if (solver.bestTests(solver.all).sort().join() !== keeps.join()) failures.push(`seed ${seed}: wrong list of best tests`);
    }
    const spread = [...byWorst].sort((a, b) => a[0] - b[0]).map(([w, n]) => `${w}: ${n}`);
    console.log(`10,000 strategy problems in ${((performance.now() - start) / 1000).toFixed(1)} s. Worst case, problems: ${spread.join(", ")}`);
    expect(failures.slice(0, 10)).toEqual([]);
    for (const w of [0, 1, 2, 3, 4]) expect(byWorst.get(w) ?? 0, `problems with worst case ${w}`).toBeGreaterThanOrEqual(30);
  });
});

describe("the checker", () => {
  // Four candidates and two yes-or-no tests: two tests are needed and are enough.
  const problem: Problem = { candidates: 4, outcomes: [[0, 0, 1, 1], [0, 1, 0, 1]] };
  const solver = createSolver(problem);
  const good = solver.strategy(solver.all) as Extract<Strategy, { test: number }>;
  const claims = solver.lowerBound(solver.all);

  it("accepts the real strategy and proof", () => {
    expect(checkStrategy(problem, 15, good)).toEqual({ errors: [], counts: [2, 2, 2, 2] });
    expect(checkLowerBound(problem, 15, 1, claims)).toEqual([]);
  });

  it("rejects a strategy that stops early, drops a branch or lists the wrong candidates", () => {
    const rejects = (s: Strategy) => checkStrategy(problem, 15, s).errors.join("\n");
    expect(rejects({ set: 15, test: null })).toContain("stops although test 0 still splits it");
    expect(rejects({ ...good, branches: good.branches.slice(1) })).toContain("branches do not match");
    expect(rejects({ ...good, set: 7 })).toContain("wrong candidates");
    expect(rejects({ ...good, test: 9 })).toContain("does not exist");
  });

  it("rejects a proof that claims too much, skips a claim or gives a wrong answer", () => {
    const rejects = (tests: number, c: Claim[]) => checkLowerBound(problem, 15, tests, c).join("\n");
    expect(rejects(2, claims)).toContain("not claimed");
    expect(rejects(1, claims.slice(0, 1))).toContain("leads to no claim");
    expect(rejects(1, claims.map((c) => ("replies" in c ? { ...c, replies: [0] } : c)))).toContain("answer to test 1 leads to no claim");
    expect(rejects(0, [{ set: 15, tests: 0, splitBy: 5 }])).toContain("splits nothing");
    expect(rejects(0, [{ set: 1, tests: 0, splitBy: 0 }])).toContain("splits nothing");
    expect(rejects(2, [{ set: 15, tests: 2, splitBy: 0 } as unknown as Claim])).toContain("answers none");
    // A single candidate is already identified, so answering only useless tests must not count as a proof.
    expect(checkLowerBound(problem, 1, 1, [{ set: 1, tests: 1, replies: [0, 0] }]).join()).toContain("leads to no claim");
    expect(rejects(0, [{ set: 15, tests: 0, replies: [] }])).toContain("shows no test");
  });
});
