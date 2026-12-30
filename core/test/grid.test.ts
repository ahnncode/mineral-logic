import { describe, expect, it } from "vitest";
import { compileGrid, drawers, HARDNESS, type Category, type Clue, type Grid } from "../src/grid";
import { byId, type Mineral } from "../src/minerals";
import { propagate } from "../src/propagate";
import { countSolutions } from "../src/reference";
import { clueIsTrue, labelsFor, rng, sampleGrid, type Answer } from "./sampler";

const minerals = (...ids: string[]): Mineral[] => ids.map((id) => byId(id)!);
const three = minerals("quartz", "talc", "calcite"); // hardness 7, 1, 3
const quartz = { mineral: "quartz" };
const talc = { mineral: "talc" };
const grid = (clues: Clue[], over: Partial<Grid> = {}): Grid => ({ minerals: three, categories: [HARDNESS, drawers(3)], clues, ...over });

describe("a compiled grid", () => {
  it("solves a small puzzle, worked by hand", () => {
    const g = compileGrid(grid([
      { kind: "is", who: quartz, category: "drawer", value: "2" },
      { kind: "less", category: "drawer", a: talc, b: quartz }, //                              talc in 1, so calcite in 3
      { kind: "is", who: { category: "hardness", value: "7" }, category: "drawer", value: "2" }, // quartz is 7
      { kind: "nextTo", category: "hardness", a: quartz, b: { mineral: "calcite" } }, //        calcite is 3, so talc is 1
    ]));
    const { verdict } = propagate(g.puzzle);
    if (verdict.status !== "solved") throw new Error(verdict.status);
    expect(g.read(verdict.values)).toEqual({
      quartz: { hardness: "7", drawer: "2" },
      talc: { hardness: "1", drawer: "1" },
      calcite: { hardness: "3", drawer: "3" },
    });
  });

  it("says which clue or grid rule each constraint came from", () => {
    const g = compileGrid(grid([
      { kind: "is", who: quartz, category: "drawer", value: "2" },
      { kind: "less", category: "drawer", a: { category: "hardness", value: "3" }, b: quartz },
    ]));
    expect(g.origins).toHaveLength(g.puzzle.constraints.length);
    expect(g.origins.slice(0, 2)).toEqual([{ kind: "category", category: "hardness" }, { kind: "category", category: "drawer" }]);
    expect(g.origins.slice(-2)).toEqual([{ kind: "clue", clue: 0 }, { kind: "clue", clue: 1 }]);
    const helper = g.origins.find((o) => o.kind === "helper")!;
    expect(g.puzzle.variables[(helper as { var: number }).var].name).toBe("drawer of the one whose hardness is 3");
  });

  it("means what the clues say: 600 seeded grids have exactly the solutions found by checking every arrangement", () => {
    const orders = <T>(xs: T[]): T[][] => (xs.length ? xs.flatMap((x, i) => orders(xs.filter((_, j) => j !== i)).map((o) => [x, ...o])) : [[]]);
    const kinds = new Set<string>();
    for (let seed = 0; seed < 600; seed++) {
      const r = rng(seed);
      const { grid: g } = sampleGrid(r, { categories: 2 + r.int(2), minerals: 3, clues: 1 + r.int(4) }, r.chance(0.7));
      g.clues.forEach((c) => kinds.add(c.kind));
      const labels = Object.fromEntries(g.categories.map((c) => [c.name, labelsFor(c, g.minerals)]));
      let answers: Answer[] = [{}];
      for (const c of g.categories) answers = answers.flatMap((a) => orders([...g.minerals]).map((o) => ({ ...a, [c.name]: o })));
      const expected = answers
        .filter((a) => g.clues.every((clue) => clueIsTrue(clue, a, labels)))
        .map((a) => JSON.stringify(g.minerals.map((m) => g.categories.map((c) => labels[c.name][a[c.name].indexOf(m)]))));
      const compiled = compileGrid(g);
      const found = countSolutions(compiled.puzzle).solutions.map((s) => {
        const table = compiled.read(s);
        return JSON.stringify(g.minerals.map((m) => g.categories.map((c) => table[m.id][c.name])));
      });
      expect(found.sort(), `seed ${seed}`).toEqual(expected.sort());
    }
    expect([...kinds].sort()).toEqual(["either", "greater", "is", "isNot", "less", "nextTo", "places"]);
  });
});

describe("what a grid refuses", () => {
  it("minerals that tie on a property, naming them", () => {
    expect(() => compileGrid(grid([], { minerals: minerals("quartz", "gypsum", "kaolinite") }))).toThrow(
      'category "hardness" cannot tell Gypsum from Kaolinite: both are 2',
    );
    const lustre: Category = { from: "property", name: "lustre", property: "lustre", ordered: false };
    expect(() => compileGrid(grid([], { categories: [lustre] }))).toThrow("cannot tell Quartz from Calcite: both are vitreous");
  });

  it("an order on a property that is not a number", () => {
    const system: Category = { from: "property", name: "system", property: "crystalSystem", ordered: true };
    expect(() => compileGrid(grid([], { minerals: minerals("quartz", "talc"), categories: [system] }))).toThrow("cannot be ordered");
  });

  it("made-up values that do not match the minerals one to one", () => {
    expect(() => compileGrid(grid([], { categories: [drawers(4)] }))).toThrow("has 4 values for 3 minerals");
    const twice: Category = { from: "list", name: "colour", values: ["red", "red", "blue"], ordered: false };
    expect(() => compileGrid(grid([], { categories: [twice] }))).toThrow("lists a value twice");
  });

  it("clues that make no sense, saying which clue", () => {
    const colour: Category = { from: "list", name: "colour", values: ["red", "white", "blue"], ordered: false };
    const refuse = (clue: Clue, message: string) =>
      expect(() => compileGrid(grid([clue], { categories: [HARDNESS, drawers(3), colour] }))).toThrow(`clue 1: ${message}`);
    refuse({ kind: "less", category: "colour", a: quartz, b: talc }, 'category "colour" is not ordered');
    refuse({ kind: "nextTo", category: "drawer", a: quartz, b: quartz }, 'the "nextTo" clue compares something with itself');
    refuse({ kind: "places", category: "drawer", a: quartz, b: talc, places: 0 }, 'the "places" clue needs a whole number');
    refuse({ kind: "is", who: { mineral: "gold" }, category: "drawer", value: "1" }, 'mineral "gold" is not in this grid');
    refuse({ kind: "is", who: quartz, category: "drawer", value: "9" }, 'category "drawer" has no value "9"');
    refuse({ kind: "is", who: quartz, category: "owner", value: "Ann" }, 'there is no category "owner"');
    refuse({ kind: "is", who: { category: "drawer", value: "1" }, category: "drawer", value: "1" }, 'the clue relates "drawer" to itself');
    const fine: Clue = { kind: "is", who: quartz, category: "drawer", value: "1" };
    refuse({ kind: "either", left: fine, right: { ...fine, value: "9" } }, 'category "drawer" has no value "9"');
  });
});
