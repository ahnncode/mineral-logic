import { expect, it } from "vitest";
import { faultsIn } from "../src/check";
import { generatePuzzle } from "../src/generate";
import { cellsOf } from "../src/grade";
import { compileGrid } from "../src/grid";
import type { Puzzle } from "../src/model";
import { propagate } from "../src/propagate";
import { boardOf, shallowestProof, shortestProof, type Fact, type Proof } from "../src/proof";
import { isSingle, stepsOf, strikeOut, type Board, type Hit } from "../src/steps";
import { samplePuzzle } from "./sampler";

const key = (f: Fact) => `${f.var}=${f.value}`;
const domains = (p: Puzzle) => p.variables.map((v) => [...v.domain]);

/**
 * The fewest steps, and the fewest clues at that length, by trying every order of every step: breadth first,
 * with none of the bounds or shortcuts of the real search. Null if there are too many boards to try.
 */
function bruteForce(p: Puzzle, left: number[][], targets: number[], clueOf: (c: number) => number | null, limit: number) {
  const s = stepsOf(p);
  const start = boardOf(s, left);
  const open = targets.filter((v) => !isSingle(start[v]));
  let level = new Map<string, { board: Board; clues: number[] }>([["", { board: start, clues: [] }]]);
  for (let length = 1; ; length++) {
    const next: typeof level = new Map();
    let fewest = Infinity;
    for (const { board, clues } of level.values())
      for (const m of s.moves) {
        const hits = m.ruledOut(board);
        if (hits.length === 0) continue;
        const clue = clueOf(m.constraint);
        const used = clue === null || clues.includes(clue) ? clues : [...clues, clue].sort((a, b) => a - b);
        const after = strikeOut(board, hits);
        if (open.some((v) => isSingle(after[v]))) fewest = Math.min(fewest, used.length);
        next.set(`${after}|${used}`, { board: after, clues: used });
        if (next.size > limit) return null;
      }
    if (fewest < Infinity) return { length, clues: fewest };
    level = next;
  }
}

/** Every fact a step proves is used later, and every premise is needed for its step to follow by its rule. */
function spareParts(p: Puzzle, proof: Proof): string[] {
  const spare: string[] = [];
  const s = stepsOf(p);
  const wanted = new Set(proof.settles.map((f) => f.var));
  proof.steps.forEach((step, i) => {
    const later = new Set(proof.steps.slice(i + 1).flatMap((x) => x.premises.map(key)));
    for (const f of step.removes) if (!later.has(key(f)) && !wanted.has(f.var)) spare.push(`step ${i + 1} proves ${key(f)} for nothing`);
    step.premises.forEach((f) => {
      // The board on which only the other premises are crossed out: does the same rule still say all of this?
      const left = p.variables.map((v, i) => v.domain.filter((value) => !step.premises.some((q) => q !== f && q.var === i && q.value === value)));
      const said = s.moves.filter((m) => m.rule === step.rule && m.constraint === step.constraint).map((m) => m.ruledOut(boardOf(s, left)));
      const covers = (hits: Hit[]) => step.removes.every((r) => hits.some((h) => h.var === r.var && h.mask & (1 << s.values.indexOf(r.value))));
      if (said.some(covers)) spare.push(`step ${i + 1} does not need ${key(f)}`);
    });
  });
  return spare;
}

it("finds the fewest steps, then the fewest clues: every hint of 80 small puzzles, against brute force", () => {
  const lengths: Record<number, number> = {};
  let skipped = 0;
  for (let seed = 0; seed < 80; seed++) {
    const { grid } = generatePuzzle({ seed, minerals: seed % 2 ? 4 : 3, categories: seed % 2 ? 2 : 3 })!;
    const compiled = compileGrid(grid);
    const p = compiled.puzzle;
    const targets = cellsOf(grid, compiled);
    const clueOf = (c: number) => {
      const o = compiled.origins[c];
      return o.kind === "clue" ? o.clue : null;
    };
    const left = domains(p);
    const known: Fact[] = [];
    for (;;) {
      const found = shortestProof(p, left, { targets, clueOf });
      if (!found) break;
      expect([found.shortest, found.fewestClues]).toEqual([true, true]);
      expect(faultsIn(p, known, found.proof), `seed ${seed}`).toEqual([]);
      expect(spareParts(p, found.proof), `seed ${seed}`).toEqual([]);
      const brute = bruteForce(p, left, targets, clueOf, 20_000);
      if (brute) {
        expect({ length: found.proof.steps.length, clues: found.clues.length }, `seed ${seed}`).toEqual(brute);
        lengths[brute.length] = (lengths[brute.length] ?? 0) + 1;
      } else skipped++;
      for (const f of found.proof.steps.flatMap((x) => x.removes)) {
        known.push(f);
        left[f.var] = left[f.var].filter((x) => x !== f.value);
      }
    }
    for (const v of targets) expect(left[v]).toHaveLength(1);
  }
  const compared = Object.values(lengths).reduce((a, b) => a + b, 0);
  console.log(`shortest proofs: ${compared} compared with brute force, by length ${JSON.stringify(lengths)}; ${skipped} too big for it`);
  expect(compared).toBeGreaterThan(200);
  expect(Math.max(...Object.keys(lengths).map(Number))).toBeGreaterThanOrEqual(4);
}, 60_000);

it("proves whole answers no deeper than the propagation solver's own trace, on seeded puzzles of every shape", () => {
  let [solved, shallower] = [0, 0];
  for (let seed = 0; seed < 4000; seed++) {
    const { puzzle } = samplePuzzle(seed);
    const { verdict, trace } = propagate(puzzle);
    if (verdict.status === "contradiction") continue;
    const proof = shallowestProof(puzzle);
    expect(proof !== null, `seed ${seed}`).toBe(verdict.status === "solved" || trace.length > 0 && puzzle.variables.every((v, i) => v.domain.length - trace.filter((t) => t.removes.var === i).length === 1));
    if (!proof || verdict.status !== "solved") continue;
    solved++;
    expect(faultsIn(puzzle, [], proof), `seed ${seed}`).toEqual([]);
    expect(proof.settles.map((f) => f.value)).toEqual(verdict.values);
    const depths: number[] = [];
    for (const t of trace) depths.push(1 + Math.max(0, ...t.premises.map((id) => depths[id])));
    const depth = Math.max(0, ...proof.steps.map((x) => x.depth));
    const traced = Math.max(0, ...depths);
    expect(depth, `seed ${seed}`).toBeLessThanOrEqual(traced);
    if (depth < traced) shallower++;
  }
  expect(solved).toBeGreaterThan(400);
  expect(shallower).toBeGreaterThan(0);
});

it("says so when it runs out of nodes, and still gives a proof that holds", () => {
  const { grid } = generatePuzzle({ seed: 1, minerals: 5, categories: 4 })!;
  const { puzzle } = compileGrid(grid);
  const left = domains(puzzle);
  const cut = shortestProof(puzzle, left, { nodeLimit: 0 })!;
  expect([cut.shortest, cut.fewestClues]).toEqual([false, false]);
  expect(faultsIn(puzzle, [], cut.proof)).toEqual([]);
});

it("has nothing to prove on a finished board, or where the rules are stuck", () => {
  const open: Puzzle = { variables: [{ name: "a", domain: [0, 1] }], constraints: [] };
  expect(shortestProof(open, [[0]])).toBeNull();
  expect(shortestProof(open, [[0, 1]])).toBeNull();
  expect(shallowestProof(open)).toBeNull();
});
