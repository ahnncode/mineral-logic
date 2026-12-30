import { describe, expect, it } from "vitest";
import { validatePuzzle, type Constraint, type Variable } from "../src/model";

const check = (domains: number[][], ...constraints: Constraint[]) => () =>
  validatePuzzle({ variables: domains.map((domain, i): Variable => ({ name: `v${i}`, domain })), constraints });

describe("validatePuzzle", () => {
  it("accepts a well-formed puzzle, even one with no solution", () => {
    expect(check([[1], [1]], { kind: "neq", a: 0, b: 1 })).not.toThrow();
  });

  it("refuses bad domains", () => {
    expect(check([[]])).toThrow("empty domain");
    expect(check([[1, 1]])).toThrow("lists a value twice");
    expect(check([[1.5]])).toThrow("not an integer");
  });

  it("refuses constraints on unknown, repeated or self-related variables, on either side of an either-or too", () => {
    expect(check([[1]], { kind: "lt", a: 0, b: 1 })).toThrow("unknown variable 1");
    expect(check([[1]], { kind: "lt", a: 0, b: 0 })).toThrow("to itself");
    expect(check([[1]], { kind: "allDifferent", vars: [0, 0] })).toThrow("lists a variable twice");
    const fine = { kind: "eqConst", a: 0, value: 1 } as const;
    expect(check([[1]], { kind: "either", left: fine, right: { kind: "eq", a: 0, b: 7 } })).toThrow("right side uses unknown variable 7");
  });
});
