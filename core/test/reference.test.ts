import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { Constraint, Puzzle } from "../src/model";
import { countSolutions } from "../src/reference";

const puzzle = (domains: number[][], ...constraints: Constraint[]): Puzzle => ({
  variables: domains.map((domain, i) => ({ name: `v${i}`, domain })),
  constraints,
});
const to3 = [1, 2, 3];
const pairs = (c: Constraint) => countSolutions(puzzle([to3, to3], c)).solutions.map((s) => s.join(""));

describe("the reference solver", () => {
  it("knows what each constraint means", () => {
    expect(pairs({ kind: "eqConst", a: 0, value: 2 })).toEqual(["21", "22", "23"]);
    expect(pairs({ kind: "neqConst", a: 0, value: 2 })).toEqual(["11", "12", "13", "31", "32", "33"]);
    expect(pairs({ kind: "eq", a: 0, b: 1 })).toEqual(["11", "22", "33"]);
    expect(pairs({ kind: "neq", a: 0, b: 1 })).toEqual(["12", "13", "21", "23", "31", "32"]);
    expect(pairs({ kind: "lt", a: 0, b: 1 })).toEqual(["12", "13", "23"]);
    expect(pairs({ kind: "gt", a: 0, b: 1 })).toEqual(["21", "31", "32"]);
    expect(pairs({ kind: "adjacent", a: 0, b: 1 })).toEqual(["12", "21", "23", "32"]);
    expect(pairs({ kind: "offset", a: 0, b: 1, by: 2 })).toEqual(["13"]);
    expect(pairs({ kind: "allDifferent", vars: [0, 1] })).toEqual(["12", "13", "21", "23", "31", "32"]);
  });

  it("counts an either-or as true when both sides hold", () => {
    expect(pairs({ kind: "either", left: { kind: "eqConst", a: 0, value: 1 }, right: { kind: "eqConst", a: 1, value: 1 } })).toEqual([
      "11", "12", "13", "21", "31",
    ]);
  });

  it("counts well-known totals", () => {
    const five = [1, 2, 3, 4, 5];
    const all: Constraint = { kind: "allDifferent", vars: [0, 1, 2, 3, 4] };
    expect(countSolutions(puzzle([five, five, five, five, five], all)).count).toBe(120);
    const four = [1, 2, 3, 4];
    expect(countSolutions(puzzle([four, four, four, four, four], all))).toMatchObject({ status: "exact", count: 0 });
    // Rows and columns of a 3 by 3 Latin square.
    const square = puzzle(
      Array(9).fill(to3),
      ...[0, 1, 2].flatMap((i): Constraint[] => [
        { kind: "allDifferent", vars: [3 * i, 3 * i + 1, 3 * i + 2] },
        { kind: "allDifferent", vars: [i, i + 3, i + 6] },
      ]),
    );
    expect(countSolutions(square).count).toBe(12);
  });

  it("says when it stopped early", () => {
    const free = puzzle([to3, to3]);
    expect(countSolutions(free, { solutionLimit: 9 })).toMatchObject({ status: "exact", count: 9 });
    expect(countSolutions(free, { solutionLimit: 8 })).toMatchObject({ status: "capped", count: 8 });
    const { nodes } = countSolutions(free);
    expect(countSolutions(free, { nodeLimit: nodes }).status).toBe("exact");
    expect(countSolutions(free, { nodeLimit: nodes - 1 }).status).toBe("unknown");
  });

  it("imports nothing but types, and only from the model", () => {
    const source = readFileSync("core/src/reference.ts", "utf8");
    expect(source.match(/^import .*$/gm)).toEqual(['import type { Atomic, Constraint, Puzzle, VarId } from "./model";']);
    expect(source).not.toMatch(/\bimport\(|\brequire\(|\bfrom "\.\/(?!model")/);
  });
});
