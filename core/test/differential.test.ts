import { expect, it } from "vitest";
import { propagate, RULES } from "../src/propagate";
import { countSolutions } from "../src/reference";
import { faultyReasons } from "./reasons";
import { rng, samplePuzzle } from "./sampler";

const INSTANCES = 10_000;
const BUDGET_MS = 60_000;
const NODE_LIMIT = 200_000;
/** Counts above this are only "many". Removals are then compared with the solutions found, not all of them. */
const SOLUTION_LIMIT = 200;

it(`the solvers agree on ${INSTANCES} seeded puzzles`, () => {
  const failures: string[] = [];
  const outcomes = ["0", "1", "many", "unknown"] as const;
  const verdicts = ["contradiction", "solved", "stalled"] as const;
  const table = Object.fromEntries(outcomes.map((o) => [o, { contradiction: 0, solved: 0, stalled: 0 }]));
  const time = { sample: 0, reference: 0, propagation: 0, reasons: 0 };
  const used = new Map<string, number>(RULES.map((r) => [r, 0]));
  let capped = 0;
  let steps = 0;
  const timed = <T>(what: keyof typeof time, f: () => T): T => {
    const start = performance.now();
    const result = f();
    time[what] += performance.now() - start;
    return result;
  };

  const start = performance.now();
  for (let seed = 0; seed < INSTANCES; seed++) {
    const { puzzle, hidden } = timed("sample", () => samplePuzzle(seed));
    const ref = timed("reference", () => countSolutions(puzzle, { solutionLimit: SOLUTION_LIMIT, nodeLimit: NODE_LIMIT }));
    if (ref.status === "capped") capped++;
    const outcome = ref.status === "unknown" ? "unknown" : ref.count === 0 ? "0" : ref.count === 1 ? "1" : "many";

    // Once with every rule, and once with a random half of them, since a missing rule must never cause a wrong answer.
    const r = rng(~seed);
    for (const rules of [RULES, RULES.filter(() => r.chance(0.5))]) {
      const run = timed("propagation", () => propagate(puzzle, { rules }));
      const { verdict, trace, domains } = run;
      const fail = (what: string) => failures.push(`seed ${seed}, ${rules.length} rules: ${what}`);
      if (rules === RULES) {
        table[outcome][verdict.status]++;
        steps += trace.length;
        for (const step of trace) used.set(step.rule, used.get(step.rule)! + 1);
      }

      timed("reasons", () => faultyReasons(puzzle, run)).forEach(fail);
      if (hidden) {
        // The known answer is checked even when the reference ran out of nodes.
        if (verdict.status === "contradiction") fail("contradiction, but a solution is known");
        for (const { removes } of trace) if (hidden[removes.var] === removes.value) fail(`removed ${removes.var}=${removes.value} from the known solution`);
      }
      if (outcome === "unknown") continue;
      if (verdict.status === "contradiction" && ref.count !== 0) fail(`contradiction, but the reference found ${ref.count}`);
      if (verdict.status === "solved") {
        if (outcome !== "1") fail(`solved, but the reference says ${outcome}`);
        else if (verdict.values.join() !== ref.solutions[0].join()) fail("solved with a different solution");
      }
      for (const solution of ref.solutions)
        solution.forEach((value, v) => {
          if (verdict.status !== "contradiction" && !domains[v].includes(value)) fail(`removed ${v}=${value}, which a solution needs`);
        });
    }
  }
  const elapsed = performance.now() - start;

  const total = (o: string) => verdicts.reduce((sum, v) => sum + table[o][v], 0);
  const share = (n: number) => `${((100 * n) / INSTANCES).toFixed(1)}%`;
  const seconds = (ms: number) => `${(ms / 1000).toFixed(1)} s`;
  console.log(
    [
      `${INSTANCES} puzzles in ${seconds(elapsed)} (${Object.entries(time).map(([k, ms]) => `${k} ${seconds(ms)}`).join(", ")})`,
      `solutions    ${verdicts.map((v) => v.padStart(13)).join("")}        total`,
      ...outcomes.map((o) => `${o.padEnd(13)}${verdicts.map((v) => String(table[o][v]).padStart(13)).join("")}${String(total(o)).padStart(13)}  ${share(total(o))}`),
      `skipped: ${total("unknown")} puzzles hit the ${NODE_LIMIT}-node limit, so were not compared with the reference`,
      `capped: ${capped} of the "many" have over ${SOLUTION_LIMIT} solutions, so removals were compared with the first ${SOLUTION_LIMIT}`,
      `reasons: ${steps} steps with all rules on (${[...used].map(([k, n]) => `${k} ${n}`).join(", ")})`,
      `failures: ${failures.length}`,
    ].join("\n"),
  );

  expect(failures.slice(0, 10)).toEqual([]);
  for (const o of ["0", "1", "many"]) expect(total(o) / INSTANCES, `share with ${o} solutions`).toBeGreaterThanOrEqual(0.1);
  for (const [rule, n] of used) expect(n, `uses of ${rule}`).toBeGreaterThan(0);
  expect(elapsed).toBeLessThan(BUDGET_MS);
}, 2 * BUDGET_MS);
