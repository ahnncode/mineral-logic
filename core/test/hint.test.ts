import { describe, expect, it } from "vitest";
import { faultsIn } from "../src/check";
import { explainProof } from "../src/explain";
import { generatePuzzle } from "../src/generate";
import { drawers, HARDNESS, type Grid } from "../src/grid";
import { hintsFor, squareKey, type Square } from "../src/hint";
import { byId } from "../src/minerals";

const grid: Grid = {
  minerals: ["quartz", "talc", "calcite"].map((id) => byId(id)!), // hardness 7, 1, 3
  categories: [HARDNESS, drawers(3)],
  clues: [
    { kind: "is", who: { category: "hardness", value: "7" }, category: "drawer", value: "2" },
    { kind: "less", category: "drawer", a: { mineral: "talc" }, b: { category: "hardness", value: "7" } },
    { kind: "is", who: { mineral: "quartz" }, category: "hardness", value: "7" },
    { kind: "less", category: "hardness", a: { mineral: "talc" }, b: { mineral: "calcite" } },
  ],
};
const answer = {
  quartz: { hardness: "7", drawer: "2" },
  talc: { hardness: "1", drawer: "1" },
  calcite: { hardness: "3", drawer: "3" },
};
const square = (mineral: string, category: string, value: string): Square => ({ who: { mineral }, category, value });

describe("a hint", () => {
  const maker = hintsFor(grid, answer);

  it("starts with the shortest proof, and says it in English", () => {
    const hint = maker.hint({ no: [], yes: [] });
    if (hint.kind !== "proof") throw new Error(hint.kind);
    expect([hint.square, hint.clues, hint.shortest, hint.fewestClues]).toEqual([square("quartz", "hardness", "7"), [2], true, true]);
    expect(explainProof(hint.proof.steps, grid, maker.compiled, hint.left)).toEqual(["Clue 3 means that quartz's hardness is 7."]);
  });

  it("uses marks between two categories, whichever way round the clue put them", () => {
    // Hardness 7 is in drawer 2, marked where the drawer row meets the hardness column.
    const link: Square = { who: { category: "drawer", value: "2" }, category: "hardness", value: "7" };
    const hint = maker.hint({ no: [], yes: [link, square("quartz", "hardness", "7")] });
    if (hint.kind !== "proof") throw new Error(hint.kind);
    expect([hint.square, hint.clues]).toEqual([square("quartz", "drawer", "2"), []]);
    expect(explainProof(hint.proof.steps, grid, maker.compiled, hint.left)).toEqual([
      "Because quartz's hardness is 7 and the drawer of the one with hardness 7 is 2, quartz's drawer is 2.",
    ]);
  });

  it("points out marks that are wrong before anything else", () => {
    const hint = maker.hint({ no: [square("talc", "drawer", "1"), square("talc", "drawer", "3")], yes: [square("quartz", "drawer", "3")] });
    expect(hint).toEqual({ kind: "mistake", no: [square("talc", "drawer", "1")], yes: [square("quartz", "drawer", "3")] });
    const link: Square = { who: { category: "drawer", value: "3" }, category: "hardness", value: "3" };
    expect(maker.hint({ no: [link], yes: [] })).toEqual({ kind: "mistake", no: [link], yes: [] });
  });

  it("notices a row with one square left", () => {
    expect(maker.hint({ no: [square("talc", "drawer", "2"), square("talc", "drawer", "3")], yes: [] })).toEqual({ kind: "last-left", square: square("talc", "drawer", "1") });
  });

  it("names every square of the grid once", () => {
    const keys = maker.squares.map(squareKey);
    expect(keys).toHaveLength(27);
    expect(new Set(keys).size).toBe(27);
  });
});

it("hints alone finish 30 generated puzzles, each proof holding on the marks made so far", () => {
  const times: number[] = [];
  let unproven = 0;
  for (let seed = 0; seed < 30; seed++) {
    const [minerals, categories] = [[3, 3], [4, 3], [5, 3]][seed % 3];
    const puzzle = generatePuzzle({ seed, minerals, categories })!;
    const maker = hintsFor(puzzle.grid, puzzle.answer);
    const { variables } = maker.compiled.puzzle;
    const [no, yes]: [Square[], Square[]] = [[], []];
    for (let turn = 0; ; turn++) {
      expect(turn, `seed ${seed}`).toBeLessThanOrEqual(minerals * categories);
      const start = performance.now();
      const hint = maker.hint({ no, yes });
      times.push(performance.now() - start);
      if (hint.kind === "finished") break;
      if (hint.kind === "mistake") throw new Error(`seed ${seed}: a hint led to a mistake`);
      if (hint.kind === "proof") {
        if (!hint.shortest) unproven++;
        const known = variables.flatMap((v, i) => v.domain.filter((x) => !hint.left[i].includes(x)).map((value) => ({ var: i, value })));
        expect(faultsIn(maker.compiled.puzzle, known, hint.proof), `seed ${seed}`).toEqual([]);
        expect(explainProof(hint.proof.steps, puzzle.grid, maker.compiled, hint.left).join()).not.toMatch(/undefined|not ,/);
        no.push(...hint.proof.steps.flatMap((s) => s.removes.map(maker.squareOf)));
      }
      yes.push(hint.square);
    }
    expect(yes).toHaveLength(minerals * categories);
  }
  times.sort((a, b) => a - b);
  console.log(`${times.length} hints: middle ${times[times.length >> 1].toFixed(1)} ms, slowest ${times.at(-1)!.toFixed(0)} ms; ${unproven} not proven shortest within the node limit`);
}, 60_000);
