import { describe, expect, it } from "vitest";
import { KITS, describeResult, describeTest, labProblem, labTests, narrow, runTest } from "../src/lab";
import { MINERALS, byId } from "../src/minerals";
import { createSolver } from "../src/strategy";
import { checkLowerBound, checkStrategy } from "../src/strategyCheck";

const mineral = (id: string) => byId(id)!;
const tellsAllApart = (stones: string[]) => {
  const { problem } = labProblem(MINERALS, labTests(stones));
  return new Set(MINERALS.map((_, c) => problem.outcomes.map((row) => row[c]).join())).size === MINERALS.length;
};

describe("the lab tests", () => {
  const [streak, scratch, density] = labTests(["calcite"]);

  it("reads scratch, streak and density results from the mineral data", () => {
    expect(runTest(scratch, mineral("quartz"))).toEqual({ kind: "scratch", shows: "sample is harder" });
    expect(runTest(scratch, mineral("talc"))).toEqual({ kind: "scratch", shows: "sample is softer" });
    expect(runTest(scratch, mineral("copper"))).toEqual({ kind: "scratch", shows: "neither" });
    expect(runTest(density, mineral("quartz"))).toEqual({ kind: "density", shows: "sample is lighter" });
    expect(runTest(density, mineral("copper"))).toEqual({ kind: "density", shows: "sample is heavier" });
    expect(runTest(density, mineral("calcite"))).toEqual({ kind: "density", shows: "same" });
    expect(runTest(streak, mineral("hematite"))).toEqual({ kind: "streak", streak: "red-brown" });
  });

  it("describes them in words", () => {
    expect(describeTest(scratch)).toBe("Scratch test with calcite");
    expect(describeResult(scratch, runTest(scratch, mineral("quartz")))).toBe("it scratches the calcite, so it is harder");
    expect(describeResult(streak, runTest(streak, mineral("quartz")))).toBe("no streak, it is harder than the plate");
  });

  it("rules out exactly the minerals that would have given another result", () => {
    const { problem } = labProblem(MINERALS, [scratch]);
    const at = (id: string) => MINERALS.findIndex((m) => m.id === id);
    const left = narrow(problem, 2 ** 20 - 1, 0, at("copper"));
    expect(MINERALS.filter((_, c) => left & (1 << c)).map((m) => m.id)).toEqual(["calcite", "copper"]);
  });

  it("refuses a stone that is not in the sample set", () => {
    expect(() => labTests(["cheese"])).toThrow('No mineral called "cheese"');
  });
});

describe("the kits", () => {
  it("each tell all twenty minerals apart", () => {
    for (const kit of KITS) expect(tellsAllApart(kit.stones), kit.name).toBe(true);
  });

  it("the small kit is as small as possible: no three stones are enough", () => {
    const ids = MINERALS.map((m) => m.id);
    let tried = 0;
    for (let a = 0; a < 20; a++) for (let b = a + 1; b < 20; b++) for (let c = b + 1; c < 20; c++) {
      tried++;
      expect(tellsAllApart([ids[a], ids[b], ids[c]])).toBe(false);
    }
    // Fewer stones allow a subset of these tests, so they cannot do better.
    expect(tried).toBe(1140);
  });

  it.each(KITS)("$name: four tests are always enough and three are not, both proven", (kit) => {
    const { problem } = labProblem(MINERALS, labTests(kit.stones));
    const solver = createSolver(problem);
    const { errors, counts } = checkStrategy(problem, solver.all, solver.strategy(solver.all));
    const claims = solver.lowerBound(solver.all);
    const total = counts.reduce((a, b) => a + b, 0);
    console.log(`${kit.name}: worst case ${Math.max(...counts)}, average ${total / 20}, ${solver.searched()} sets searched, ` +
      `${solver.bestTests(solver.all).length} of ${problem.outcomes.length} first tests are best, ${claims.length} claims in the proof`);
    expect(errors).toEqual([]);
    expect(Math.max(...counts)).toBe(4);
    expect(checkLowerBound(problem, solver.all, 3, claims)).toEqual([]);
  });
});
