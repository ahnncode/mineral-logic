import { expect, it } from "vitest";
import type { Puzzle } from "../src/model";
import { propagate, RULES } from "../src/propagate";
import { boardOf } from "../src/proof";
import { countSolutions } from "../src/reference";
import { rng, type Rng } from "../src/rng";
import { stepsOf, strikeOut, type Board, type Steps } from "../src/steps";
import { samplePuzzle } from "./sampler";

const valuesOf = (s: Steps, mask: number) => s.values.filter((_, k) => mask & (1 << k));
const lists = (s: Steps, board: Board) => board.map((mask) => valuesOf(s, mask));

/** A board with some values crossed out at random, right or wrong, and at least one left in each variable. */
const someBoard = (r: Rng, s: Steps): Board =>
  s.start.map((mask) => {
    const values = r.shuffle(valuesOf(s, mask));
    return boardOf(s, [values.slice(0, 1 + r.int(values.length))])[0];
  });

/** What the three all-different rules say, straight from their definitions. Keys are "rule/variable=value". */
function groupRules(vars: readonly number[], left: number[][]): string[] {
  const out: string[] = [];
  const strike = (rule: string, v: number, values: number[]) => out.push(...values.filter((x) => left[v].includes(x)).map((x) => `${rule}/${v}=${x}`));
  const all = [...new Set(vars.flatMap((v) => left[v]))];
  for (const a of vars) {
    if (left[a].length === 1) for (const o of vars) if (o !== a) strike("naked-single", o, left[a]);
    for (const b of vars) {
      const pair = [...new Set([...left[a], ...left[b]])];
      if (a !== b && pair.length === 2) for (const o of vars) if (o !== a && o !== b) strike("naked-pair", o, pair);
    }
  }
  if (all.length <= vars.length)
    for (const x of all) {
      const places = vars.filter((v) => left[v].includes(x));
      if (places.length === 1) strike("hidden-single", places[0], all.filter((y) => y !== x));
    }
  return [...new Set(out)].sort();
}

it("run to the end, the steps reach exactly what the propagation solver reaches, on 3,000 seeded puzzles", () => {
  for (let seed = 0; seed < 3000; seed++) {
    const { puzzle } = samplePuzzle(seed);
    const s = stepsOf(puzzle);
    let board = s.start;
    for (let hits; !board.includes(0) && (hits = s.moves.flatMap((m) => m.ruledOut(board))).length > 0; ) board = strikeOut(board, hits);
    const run = propagate(puzzle);
    const clash = board.includes(0) || puzzle.constraints.some((c) => c.kind === "allDifferent" && new Set(c.vars.flatMap((v) => valuesOf(s, board[v]))).size < c.vars.length);
    expect(clash, `seed ${seed}`).toBe(run.verdict.status === "contradiction");
    if (!clash) expect(lists(s, board), `seed ${seed}`).toEqual(run.domains.map((d) => [...d].sort((a, b) => a - b)));
  }
});

it("on 3,000 random boards, one step says everything its constraint says, under the right rule", () => {
  const seen = new Set<string>();
  for (let seed = 0; seed < 3000; seed++) {
    const { puzzle } = samplePuzzle(seed);
    const s = stepsOf(puzzle);
    const board = someBoard(rng(~seed), s);
    const left = lists(s, board);
    puzzle.constraints.forEach((c, id) => {
      const said = s.moves.filter((m) => m.constraint === id).flatMap((m) => m.ruledOut(board).flatMap((h) => valuesOf(s, h.mask).map((x) => `${m.rule}/${h.var}=${x}`)));
      for (const x of said) seen.add(x.split("/")[0]);
      if (c.kind === "allDifferent") return expect([...new Set(said)].sort(), `seed ${seed}`).toEqual(groupRules(c.vars, left));

      // For the rest, ask the reference solver which values this one constraint leaves no room for.
      const atoms = c.kind === "either" ? [c.left, c.right] : [c];
      const vars = [...new Set(atoms.flatMap((a) => ("b" in a ? [a.a, a.b] : [a.a])))];
      const possible = (v?: number, x?: number) => {
        const variables = puzzle.variables.map(({ name }, i) => ({ name, domain: i === v ? [x!] : vars.includes(i) ? left[i] : [0] }));
        return countSolutions({ variables, constraints: [c] } satisfies Puzzle, { solutionLimit: 1 }).count > 0;
      };
      if (!possible()) return;
      const expected = vars.flatMap((v) => left[v].filter((x) => !possible(v, x)).map((x) => `${v}=${x}`));
      expect([...new Set(said.map((x) => x.split("/")[1]))].sort(), `seed ${seed}, constraint ${id}`).toEqual(expected.sort());
    });
  }
  expect([...seen].sort()).toEqual([...RULES].sort());
});

it("never loses a step by knowing more, while the board still holds an answer", () => {
  let boards = 0;
  for (let seed = 0; seed < 3000; seed++) {
    const { puzzle } = samplePuzzle(seed);
    const [answer] = countSolutions(puzzle, { solutionLimit: 1, nodeLimit: 20_000 }).solutions;
    if (!answer) continue;
    boards++;
    const s = stepsOf(puzzle);
    const r = rng(~seed);
    const kept = boardOf(s, answer.map((value) => [value]));
    const less = someBoard(r, s).map((mask, v) => mask | kept[v]);
    const more = less.map((mask, v) => (mask & someBoard(r, s)[v]) | kept[v]);
    for (const m of s.moves) {
      const after = strikeOut(more, m.ruledOut(more));
      for (const h of m.ruledOut(less)) expect(after[h.var] & h.mask, `seed ${seed}, ${m.rule}`).toBe(0);
    }
  }
  expect(boards).toBeGreaterThan(1500);
});
