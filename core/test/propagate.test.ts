import { describe, expect, it } from "vitest";
import type { Constraint, Puzzle } from "../src/model";
import { propagate, RULES, type Propagation, type Rule } from "../src/propagate";
import { countSolutions } from "../src/reference";
import { faultyReasons } from "./reasons";

const puzzle = (domains: number[][], ...constraints: Constraint[]): Puzzle => ({
  variables: domains.map((domain, i) => ({ name: `v${i}`, domain })),
  constraints,
});
/** Runs it, and checks every recorded reason while at it. */
const run = (p: Puzzle, rules?: readonly Rule[]): Propagation => {
  const result = propagate(p, { rules });
  expect(faultyReasons(p, result)).toEqual([]);
  return result;
};
const without = (...off: Rule[]) => RULES.filter((r) => !off.includes(r));
/** The step that removed this value. */
const removal = (r: Propagation, v: number, value: number) => {
  const step = r.trace.find((s) => s.removes.var === v && s.removes.value === value);
  if (!step) throw new Error(`v${v}=${value} was never removed`);
  return step;
};
const not = (a: number, value: number): Constraint => ({ kind: "neqConst", a, value });
const to = (n: number) => Array.from({ length: n }, (_, i) => i);

describe("reasons", () => {
  it("a clue that settles a value needs no premises", () => {
    const r = run(puzzle([to(3)], { kind: "eqConst", a: 0, value: 1 }));
    expect(r.trace).toEqual([
      { id: 0, removes: { var: 0, value: 0 }, rule: "is", constraint: 0, premises: [] },
      { id: 1, removes: { var: 0, value: 2 }, rule: "is", constraint: 0, premises: [] },
    ]);
    expect(r.verdict).toEqual({ status: "solved", values: [1] });
  });

  it("an order step cites only the removals that matter to it", () => {
    // v1 loses 4 and 1. Only the loss of 4 stops v0 from being 3.
    const r = run(puzzle([to(5), to(5)], not(1, 4), not(1, 1), { kind: "lt", a: 0, b: 1 }));
    expect(removal(r, 0, 4)).toMatchObject({ rule: "order", constraint: 2, premises: [] });
    expect(removal(r, 0, 3)).toMatchObject({ rule: "order", constraint: 2, premises: [removal(r, 1, 4).id] });
  });

  it("adjacency cites the loss of every neighbour", () => {
    const r = run(puzzle([to(4), to(4)], not(1, 0), not(1, 2), { kind: "adjacent", a: 0, b: 1 }));
    expect(removal(r, 0, 1)).toMatchObject({ rule: "adjacent", premises: [removal(r, 1, 0).id, removal(r, 1, 2).id] });
  });

  it("a naked pair cites how both variables got down to two values", () => {
    const r = run(puzzle([to(3), to(3), to(4), to(4)], not(0, 2), not(1, 2), { kind: "allDifferent", vars: [0, 1, 2, 3] }));
    const why = [removal(r, 0, 2).id, removal(r, 1, 2).id];
    expect(removal(r, 2, 0)).toMatchObject({ rule: "naked-pair", premises: why });
    expect(removal(r, 3, 1)).toMatchObject({ rule: "naked-pair", premises: why });
    expect(r.domains).toEqual([[0, 1], [0, 1], [2, 3], [2, 3]]);
  });

  describe("hidden single", () => {
    const group: Constraint = { kind: "allDifferent", vars: [0, 1, 2] };

    it("cites why the value fits nowhere else", () => {
      const r = run(puzzle([to(3), to(3), to(3)], group, not(1, 0), not(2, 0)));
      expect(removal(r, 0, 1)).toMatchObject({ rule: "hidden-single", premises: [removal(r, 1, 0).id, removal(r, 2, 0).id] });
    });

    it("does not fire when the group has a value to spare", () => {
      const r = run(puzzle([to(4), to(4), to(4)], group, not(1, 0), not(2, 0)));
      expect(r.domains[0]).toEqual([0, 1, 2, 3]);
    });

    it("cites how the spare value was lost, when there was one", () => {
      const r = run(puzzle([to(4), to(4), to(4)], group, not(0, 3), not(1, 3), not(2, 3), not(1, 0), not(2, 0)));
      const why = [removal(r, 0, 3), removal(r, 1, 3), removal(r, 2, 3), removal(r, 1, 0), removal(r, 2, 0)].map((s) => s.id);
      expect(removal(r, 0, 1)).toMatchObject({ rule: "hidden-single", premises: why.sort((a, b) => a - b) });
    });
  });
});

describe("either-or", () => {
  it("enforces one side once the other is impossible, citing why", () => {
    const r = run(puzzle([to(3), to(3)], not(0, 2), {
      kind: "either", left: { kind: "eqConst", a: 0, value: 2 }, right: { kind: "eqConst", a: 1, value: 0 },
    }));
    expect(r.domains[1]).toEqual([0]);
    expect(removal(r, 1, 1)).toMatchObject({ rule: "either-unit", premises: [removal(r, 0, 2).id] });
    expect(removal(r, 1, 1).branches).toBeUndefined();
  });

  it("removes a value both sides rule out, recording both branches as premises", () => {
    // Either v0 = v1 or v0 = v2. v0 cannot be 2: v1 has lost 2, and so has v2. Both sides are still possible.
    const p = puzzle([to(3), to(3), to(3)], not(1, 2), not(2, 2), {
      kind: "either", left: { kind: "eq", a: 0, b: 1 }, right: { kind: "eq", a: 0, b: 2 },
    });
    const r = run(p);
    const [left, right] = [removal(r, 1, 2).id, removal(r, 2, 2).id];
    expect(left).not.toBe(right);
    expect(removal(r, 0, 2)).toEqual({
      id: 2, removes: { var: 0, value: 2 }, rule: "either-both", constraint: 2, premises: [left, right], branches: { left: [left], right: [right] },
    });
    expect(r.domains).toEqual([[0, 1], [0, 1], [0, 1]]);
    expect(run(p, without("either-both")).domains[0]).toEqual([0, 1, 2]);
  });

  it("leaves a value that one side still allows", () => {
    const r = run(puzzle([to(3), to(3), to(3)], not(1, 2), {
      kind: "either", left: { kind: "eq", a: 0, b: 1 }, right: { kind: "eq", a: 0, b: 2 },
    }));
    expect(r.domains[0]).toEqual([0, 1, 2]);
  });
});

describe("verdicts", () => {
  it("contradiction: names the variable with no value left", () => {
    const r = run(puzzle([to(2), to(2)], { kind: "eqConst", a: 0, value: 1 }, { kind: "lt", a: 0, b: 1 }));
    expect(r.verdict).toMatchObject({ status: "contradiction", conflict: { kind: "no-value-left", constraint: 1 } });
  });

  it("contradiction: names a group with too few values", () => {
    const r = run(puzzle([to(3), to(3), to(3), to(3)], { kind: "allDifferent", vars: [0, 1, 2, 3] }));
    expect(r.verdict).toEqual({
      status: "contradiction", conflict: { kind: "too-few-values", rule: "hidden-single", constraint: 0, premises: [] },
    });
  });

  it("stalled: does not guess, even when there is exactly one solution", () => {
    // Trying v0 = 0 or v0 = 1 would settle this at once. That is search, so it is not done.
    const p = puzzle([to(2), to(2)],
      { kind: "either", left: { kind: "eqConst", a: 0, value: 1 }, right: { kind: "eqConst", a: 1, value: 1 } },
      { kind: "either", left: { kind: "eqConst", a: 0, value: 1 }, right: { kind: "eqConst", a: 1, value: 0 } },
      { kind: "either", left: { kind: "eqConst", a: 0, value: 0 }, right: { kind: "eqConst", a: 1, value: 1 } });
    expect(countSolutions(p).count).toBe(1);
    expect(run(p)).toMatchObject({ verdict: { status: "stalled" }, trace: [] });
  });
});

describe("switching rules off", () => {
  it("never uses a rule that is off", () => {
    const p = puzzle([to(3), to(3), to(3)], { kind: "allDifferent", vars: [0, 1, 2] }, { kind: "eqConst", a: 0, value: 0 }, not(1, 1));
    expect(run(p).verdict).toEqual({ status: "solved", values: [0, 2, 1] });
    for (const off of RULES) expect(run(p, without(off)).trace.map((s) => s.rule)).not.toContain(off);
    expect(run(p, []).trace).toEqual([]);
  });

  it("does not call a puzzle solved when the settled values break a constraint no rule looked at", () => {
    const p = puzzle([[1], [1]], { kind: "neq", a: 0, b: 1 });
    expect(run(p, without("not-equal")).verdict).toEqual({ status: "stalled" });
    expect(run(p).verdict.status).toBe("contradiction");
  });
});
