import { describe, expect, it } from "vitest";
import { faultsIn } from "../src/check";
import { generatePuzzle } from "../src/generate";
import { gradeGrid } from "../src/grade";
import { compileGrid, drawers, HARDNESS } from "../src/grid";
import { byId } from "../src/minerals";
import { propagate, RULES } from "../src/propagate";
import { countSolutions } from "../src/reference";

const SIZES = [[3, 2], [4, 2], [3, 3], [4, 3], [3, 4], [5, 3], [4, 4], [5, 4]];
const EACH = 40;
const BUDGET_MS = 60_000;
const NODE_LIMIT = 2_000_000;

it(`${SIZES.length * EACH} generated puzzles each have one answer, a proof that holds, and no clue to spare`, () => {
  const start = performance.now();
  const lines: string[] = [];
  let unknown = 0;
  for (const [minerals, categories] of SIZES) {
    const depths: number[] = [];
    let clueCount = 0;
    for (let seed = 0; seed < EACH; seed++) {
      const at = `${minerals} by ${categories}, seed ${seed}`;
      const made = generatePuzzle({ seed, minerals, categories })!;
      const { grid, answer, grade } = made;
      const compiled = compileGrid(grid);
      const ref = countSolutions(compiled.puzzle, { solutionLimit: 2, nodeLimit: NODE_LIMIT });
      if (ref.status === "unknown") unknown++;
      else {
        expect(ref.count, at).toBe(1);
        expect(compiled.read(ref.solutions[0]), at).toEqual(answer);
      }
      // Real hardness, not a shuffled one.
      for (const m of grid.minerals) expect(answer[m.id].hardness, at).toBe(String(m.hardness));

      expect(faultsIn(compiled.puzzle, [], grade.proof), at).toEqual([]);
      expect(grade.proof.settles, at).toHaveLength(minerals * categories);
      const solves = (rules: readonly (typeof RULES)[number][], clues = grid.clues) =>
        propagate(compileGrid({ ...grid, clues }).puzzle, { rules }).verdict.status === "solved";
      for (const rule of RULES) expect(solves(RULES.filter((r) => r !== rule)), `${at}, without ${rule}`).toBe(!grade.needs.includes(rule));
      const upTo = RULES.indexOf(grade.hardestRule);
      expect([solves(RULES.slice(0, upTo)), solves(RULES.slice(0, upTo + 1))], at).toEqual([false, true]);
      grid.clues.forEach((c, i) => expect(solves(RULES, grid.clues.filter((x) => x !== c)), `${at}, without clue ${i + 1}`).toBe(false));
      depths.push(grade.depth);
      clueCount += grid.clues.length;
    }
    depths.sort((a, b) => a - b);
    lines.push(`${minerals} by ${categories}: depth ${depths[0]} to ${depths.at(-1)}, middle ${depths[EACH / 2]}; ${(clueCount / EACH).toFixed(1)} clues on average`);
  }
  const elapsed = performance.now() - start;
  console.log([...lines, `${unknown} hit the reference solver's ${NODE_LIMIT}-node limit, so were not compared with it; ${(elapsed / 1000).toFixed(1)} s`].join("\n"));
  expect(unknown / (SIZES.length * EACH)).toBeLessThan(0.1);
  expect(elapsed).toBeLessThan(BUDGET_MS);
}, 2 * BUDGET_MS);

describe("a request", () => {
  it("gives the same puzzle for the same seed, and another for another", () => {
    const make = (seed: number) => generatePuzzle({ seed, minerals: 4, categories: 3 });
    expect(make(7)).toEqual(make(7));
    expect(make(7)).not.toEqual(make(8));
  });

  it("gets the depth it asks for, or nothing", () => {
    for (let seed = 0; seed < 10; seed++) {
      const { depth } = generatePuzzle({ seed, minerals: 4, categories: 3, depth: { min: 13, max: 15 } })!.grade;
      expect(depth).toBeGreaterThanOrEqual(13);
      expect(depth).toBeLessThanOrEqual(15);
    }
    expect(generatePuzzle({ seed: 1, minerals: 3, categories: 2, depth: { min: 99, max: 100 }, attempts: 5 })).toBeNull();
  });

  it("is refused outside the sizes it knows", () => {
    expect(() => generatePuzzle({ seed: 1, minerals: 6, categories: 3 })).toThrow("3 to 5 minerals");
    expect(() => generatePuzzle({ seed: 1, minerals: 4, categories: 1 })).toThrow("2 to 4 categories");
  });
});

describe("the grade", () => {
  const minerals = ["quartz", "talc", "calcite"].map((id) => byId(id)!);
  it("of a puzzle worked by hand", () => {
    const grade = gradeGrid({
      minerals,
      categories: [drawers(3)],
      clues: [
        { kind: "isNot", who: { mineral: "quartz" }, category: "drawer", value: "3" },
        { kind: "less", category: "drawer", a: { mineral: "talc" }, b: { mineral: "quartz" } },
      ],
    })!;
    // Depth 1: quartz is not 3 or 1, so it is 2, and talc is not 3. Depth 2: that leaves 3 for calcite, and 1 for talc.
    expect(grade.depth).toBe(2);
    // The last step can be made in two ways, so neither of those rules is needed.
    expect(grade.needs).toEqual(["is", "order"]);
    expect(grade.hardestRule).toBe("naked-single");
  });
  it("is refused when the answer is not forced", () => {
    expect(gradeGrid({ minerals, categories: [HARDNESS], clues: [] })).toBeNull();
  });
});
