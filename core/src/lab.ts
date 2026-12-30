/**
 * The mineral lab: a kit of known stones and a streak plate, the tests they allow, and what each test shows.
 *
 * The tests are idealised, and that is made up for the puzzle. Results are always clear, equal hardness scratches
 * neither way, and the density test compares equal-size pieces on a perfect balance. The kits are made up too.
 */
import { byId, scratches, type Mineral } from "./minerals";
import type { CandidateSet, Problem } from "./strategy";

export interface Kit {
  id: string;
  name: string;
  /** Ids of the known stones. */
  stones: string[];
}

export const KITS: Kit[] = [
  // Four is the fewest stones that can tell all twenty minerals apart; core/test/lab.test.ts tries every smaller kit.
  { id: "small", name: "Small kit (4 stones)", stones: ["gypsum", "calcite", "fluorite", "corundum"] },
  { id: "mohs", name: "Full Mohs kit (10 stones)", stones: ["talc", "gypsum", "calcite", "fluorite", "apatite", "orthoclase", "quartz", "topaz", "corundum", "diamond"] },
];

export type LabTest = { kind: "streak" } | { kind: "scratch" | "density"; stone: Mineral };

export type Result =
  | { kind: "streak"; streak: Mineral["streak"] }
  | { kind: "scratch"; shows: "sample is softer" | "neither" | "sample is harder" }
  | { kind: "density"; shows: "sample is lighter" | "same" | "sample is heavier" };

export function labTests(stoneIds: string[]): LabTest[] {
  const stones = stoneIds.map((id) => {
    const stone = byId(id);
    if (!stone) throw new Error(`No mineral called "${id}"`);
    return stone;
  });
  return [{ kind: "streak" }, ...stones.flatMap((stone): LabTest[] => [{ kind: "scratch", stone }, { kind: "density", stone }])];
}

export function runTest(test: LabTest, sample: Mineral): Result {
  if (test.kind === "streak") return { kind: "streak", streak: sample.streak };
  if (test.kind === "scratch") {
    return { kind: "scratch", shows: scratches(test.stone, sample) ? "sample is softer" : scratches(sample, test.stone) ? "sample is harder" : "neither" };
  }
  const difference = sample.specificGravity - test.stone.specificGravity;
  return { kind: "density", shows: difference < 0 ? "sample is lighter" : difference > 0 ? "sample is heavier" : "same" };
}

const value = (r: Result) => (r.kind === "streak" ? r.streak : r.shows);

/** The lab as an identification problem. `results[t]` lists the results that test `t` can give, by outcome number. */
export function labProblem(minerals: Mineral[], tests: LabTest[]): { problem: Problem; results: Result[][] } {
  const results: Result[][] = [];
  const outcomes = tests.map((test) => {
    const seen: Result[] = [];
    results.push(seen);
    return minerals.map((m) => {
      const result = runTest(test, m);
      const at = seen.findIndex((r) => value(r) === value(result));
      return at >= 0 ? at : seen.push(result) - 1;
    });
  });
  return { problem: { candidates: minerals.length, outcomes }, results };
}

/** The candidates in `set` that would have given the same result as `sample` on test `test`. */
export function narrow({ outcomes }: Problem, set: CandidateSet, test: number, sample: number): CandidateSet {
  return outcomes[test].reduce((left, outcome, c) => (outcome === outcomes[test][sample] ? left : left & ~(1 << c)), set);
}

export function describeTest(test: LabTest): string {
  if (test.kind === "streak") return "Rub it on the streak plate";
  return test.kind === "scratch" ? `Scratch test with ${test.stone.name.toLowerCase()}` : `Weigh against ${test.stone.name.toLowerCase()}`;
}

export function describeResult(test: LabTest, result: Result): string {
  if (result.kind === "streak") return result.streak === "none" ? "no streak, it is harder than the plate" : `${result.streak} streak`;
  const stone = test.kind === "streak" ? "" : test.stone.name.toLowerCase();
  switch (result.shows) {
    case "sample is softer": return `the ${stone} scratches it, so it is softer`;
    case "sample is harder": return `it scratches the ${stone}, so it is harder`;
    case "neither": return "neither scratches the other, so they are equally hard";
    case "sample is lighter": return `lighter than the same size of ${stone}`;
    case "sample is heavier": return `heavier than the same size of ${stone}`;
    case "same": return `exactly as heavy as the same size of ${stone}`;
  }
}
