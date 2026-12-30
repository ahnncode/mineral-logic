import { describe, expect, it } from "vitest";
import { faultsIn } from "../src/check";
import type { Puzzle } from "../src/model";
import { shallowestProof, type Proof } from "../src/proof";

/** Three drawers. a is before b, and b is not last: so a is 0, b is 1 and c is 2. */
const puzzle: Puzzle = {
  variables: ["a", "b", "c"].map((name) => ({ name, domain: [0, 1, 2] })),
  constraints: [
    { kind: "allDifferent", vars: [0, 1, 2] },
    { kind: "lt", a: 0, b: 1 },
    { kind: "neqConst", a: 1, value: 2 },
  ],
};
const good: Proof = {
  settles: [{ var: 0, value: 0 }],
  steps: [
    { rule: "is", constraint: 2, removes: [{ var: 1, value: 2 }], premises: [], depth: 1 },
    { rule: "order", constraint: 1, removes: [{ var: 0, value: 1 }, { var: 0, value: 2 }], premises: [{ var: 1, value: 2 }], depth: 2 },
  ],
};
const tampered = (change: (p: Proof) => void): string[] => {
  const proof = structuredClone(good);
  change(proof);
  return faultsIn(puzzle, [], proof);
};

describe("the proof checker", () => {
  it("accepts a proof written by hand, and the one the search writes", () => {
    expect(faultsIn(puzzle, [], good)).toEqual([]);
    expect(faultsIn(puzzle, [], shallowestProof(puzzle)!)).toEqual([]);
  });

  it("accepts a fact from the board, and refuses it when it is not there", () => {
    const second: Proof = { ...good, steps: [{ ...good.steps[1], depth: 1 }] };
    expect(faultsIn(puzzle, [{ var: 1, value: 2 }], second)).toEqual([]);
    expect(faultsIn(puzzle, [], second)).toContain("step 1 relies on 1=2, which is not known yet");
  });

  it("refuses each way of getting a step wrong", () => {
    expect(tampered((p) => (p.steps[1].premises = []))).toContain("step 2 does not show that 0=1 is impossible");
    expect(tampered((p) => (p.steps[1].constraint = 0))).toContain("step 2 does not show that 0=1 is impossible");
    expect(tampered((p) => (p.steps[1].constraint = 9))).toContain("step 2 uses constraint 9, which does not exist");
    expect(tampered((p) => p.steps[1].removes.push({ var: 0, value: 0 }))).toContain("step 2 does not show that 0=0 is impossible");
    expect(tampered((p) => p.steps[0].removes.push({ var: 2, value: 0 }))).toContain("step 1 does not show that 2=0 is impossible");
    expect(tampered((p) => p.steps[0].premises.push({ var: 1, value: 2 }))).toContain("step 1 relies on 1=2, which is not known yet");
    expect(tampered((p) => p.steps[0].removes.push({ var: 1, value: 7 }))).toContain("step 1 crosses out 1=7, which was never possible");
    expect(tampered((p) => (p.steps[0].removes = []))).toContain("step 1 proves nothing");
    expect(tampered((p) => (p.steps[1].depth = 1))).toContain("step 2 says its depth is 1, not 2");
    expect(tampered((p) => p.steps.reverse())).toContain("step 1 relies on 1=2, which is not known yet");
  });

  it("refuses a conclusion the steps do not reach", () => {
    expect(tampered((p) => p.steps.pop())).toEqual(["variable 0 is not settled on 0: 0, 1, 2 left"]);
    expect(tampered((p) => (p.settles[0].value = 1))).toEqual(["variable 0 is not settled on 1: 0 left"]);
  });
});
