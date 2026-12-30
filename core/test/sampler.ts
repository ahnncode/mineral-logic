/**
 * Seeded random puzzles for the differential test. Test-only: this is not the puzzle generator. It makes no
 * attempt at puzzles worth solving, only at inputs that exercise the solvers.
 */
import { compileGrid, drawers, HARDNESS, type Category, type Clue, type Grid, type SimpleClue, type Who } from "../src/grid";
import { MINERALS, type Mineral } from "../src/minerals";
import type { Atomic, Constraint, Puzzle } from "../src/model";

export interface Rng {
  /** A whole number from 0 to n - 1. */
  int(n: number): number;
  chance(p: number): boolean;
  pick<T>(items: readonly T[]): T;
  shuffle<T>(items: readonly T[]): T[];
}

/** mulberry32: small, seedable, and good enough for sampling. */
export function rng(seed: number): Rng {
  let s = seed | 0;
  const next = () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
  };
  const int = (n: number) => Math.floor(next() * n);
  return {
    int,
    chance: (p) => next() < p,
    pick: (items) => items[int(items.length)],
    shuffle: (items) => {
      const out = [...items];
      for (let i = out.length - 1; i > 0; i--) {
        const j = int(i + 1);
        [out[i], out[j]] = [out[j], out[i]];
      }
      return out;
    },
  };
}

/** For each category name, the mineral holding each position. */
export type Answer = Record<string, Mineral[]>;

export const labelsFor = (c: Category, minerals: readonly Mineral[]): string[] =>
  c.from === "list" ? [...c.values] : minerals.map((m) => m.hardness).sort((a, b) => a - b).map(String);

/** What a clue says about an answer, written from the English and not from how the clue is compiled. */
export function clueIsTrue(clue: Clue, answer: Answer, labels: Record<string, string[]>): boolean {
  if (clue.kind === "either") return clueIsTrue(clue.left, answer, labels) || clueIsTrue(clue.right, answer, labels);
  const find = (who: Who): string =>
    "mineral" in who ? who.mineral : answer[who.category][labels[who.category].indexOf(who.value)].id;
  const position = (who: Who) => answer[clue.category].findIndex((m) => m.id === find(who));
  if ("who" in clue) return (labels[clue.category][position(clue.who)] === clue.value) === (clue.kind === "is");
  const [a, b] = [position(clue.a), position(clue.b)];
  if (clue.kind === "less") return a < b;
  if (clue.kind === "greater") return a > b;
  return clue.kind === "places" ? b === a + clue.places : Math.abs(a - b) === 1;
}

export interface GridSize {
  categories: number;
  minerals: number;
  clues: number;
}

/** A grid with random clues. With an answer, every clue is true of it; without one, clues may well clash. */
export function sampleGrid(r: Rng, size: GridSize, planted: boolean): { grid: Grid; answer: Answer | null } {
  const minerals: Mineral[] = [];
  for (const m of r.shuffle(MINERALS))
    if (minerals.length < size.minerals && minerals.every((o) => o.hardness !== m.hardness)) minerals.push(m);
  const colours: Category = { from: "list", name: "colour", ordered: false, values: ["red", "blue", "green", "white", "black"].slice(0, size.minerals) };
  const owners: Category = { from: "list", name: "owner", ordered: false, values: ["Ann", "Ben", "Cat", "Dan", "Eve"].slice(0, size.minerals) };
  const categories = [HARDNESS, drawers(size.minerals), ...r.shuffle([colours, owners])].slice(0, size.categories);
  const labels = Object.fromEntries(categories.map((c) => [c.name, labelsFor(c, minerals)]));
  const answer: Answer = Object.fromEntries(categories.map((c) => [c.name, r.shuffle(minerals)]));

  const who = (): Who => {
    if (r.chance(0.5)) return { mineral: r.pick(minerals).id };
    const category = r.pick(categories).name;
    return { category, value: r.pick(labels[category]) };
  };
  const simple = (): SimpleClue => {
    for (;;) {
      const kind = r.pick(["is", "is", "isNot", "less", "greater", "nextTo", "places"] as const);
      if (kind === "is" || kind === "isNot") {
        const [w, category] = [who(), r.pick(categories).name];
        if ("category" in w && w.category === category) continue;
        return { kind, who: w, category, value: r.pick(labels[category]) };
      }
      const [a, b, category] = [who(), who(), r.pick(categories.filter((c) => c.ordered)).name];
      if (JSON.stringify(a) === JSON.stringify(b)) continue;
      if (kind !== "places") return { kind, category, a, b };
      return { kind, category, a, b, places: r.pick([-2, -1, 1, 2]) };
    }
  };
  const clues: Clue[] = [];
  while (clues.length < size.clues) {
    const clue: Clue = r.chance(0.3) ? { kind: "either", left: simple(), right: simple() } : simple();
    if (!planted || clueIsTrue(clue, answer, labels)) clues.push(clue);
  }
  return { grid: { minerals, categories, clues }, answer: planted ? answer : null };
}

function positionsOf(answer: Answer, grid: Grid): number[] {
  const { puzzle, variable } = compileGrid(grid);
  const values = puzzle.variables.map(() => -1);
  for (const c of grid.categories) answer[c.name].forEach((m, position) => (values[variable(m.id, c.name)] = position));
  return values;
}

/** Variables with uneven, gappy domains and any constraints at all: shapes a grid never produces. */
function sampleLoose(r: Rng, planted: boolean): { puzzle: Puzzle; hidden: number[] | null } {
  const variables = Array.from({ length: 3 + r.int(5) }, (_, i) => {
    const pool = r.shuffle([-2, -1, 0, 1, 2, 3, 5]);
    return { name: `v${i}`, domain: pool.slice(0, 2 + r.int(4)) };
  });
  const hidden = variables.map((v) => r.pick(v.domain));
  const ids = variables.map((_, i) => i);
  const atom = (): Atomic => {
    const [a, b] = r.shuffle(ids);
    const kind = r.pick(["eqConst", "neqConst", "eq", "neq", "lt", "gt", "adjacent", "offset"] as const);
    if (kind === "eqConst" || kind === "neqConst") return { kind, a, value: r.pick([-1, 0, 1, 2, 3]) };
    return kind === "offset" ? { kind, a, b, by: r.int(7) - 3 } : { kind, a, b };
  };
  const holdsOnHidden = (c: Atomic): boolean => {
    const x = hidden[c.a];
    if (!("b" in c)) return (x === c.value) === (c.kind === "eqConst");
    const gap = hidden[c.b] - x;
    if (c.kind === "offset") return gap === c.by;
    return { eq: gap === 0, neq: gap !== 0, lt: gap > 0, gt: gap < 0, adjacent: Math.abs(gap) === 1 }[c.kind];
  };
  const constraints: Constraint[] = [];
  const count = planted ? 4 + r.int(14) : 2 + r.int(8);
  while (constraints.length < count) {
    if (r.chance(0.25)) {
      const vars = r.shuffle(ids).slice(0, 2 + r.int(ids.length - 1));
      if (!planted || new Set(vars.map((v) => hidden[v])).size === vars.length) constraints.push({ kind: "allDifferent", vars });
      continue;
    }
    const [left, right] = [atom(), atom()];
    if (r.chance(0.4)) {
      if (!planted || holdsOnHidden(left) || holdsOnHidden(right)) constraints.push({ kind: "either", left, right });
    } else if (!planted || holdsOnHidden(left)) constraints.push(left);
  }
  return { puzzle: { variables, constraints }, hidden: planted ? hidden : null };
}

export interface Sample {
  shape: "grid" | "loose";
  puzzle: Puzzle;
  /** A known solution, if the puzzle was built around one. -1 marks a helper variable, whose value is not recorded. */
  hidden: number[] | null;
}

/** The same seed always gives the same puzzle. */
export function samplePuzzle(seed: number): Sample {
  const r = rng(seed);
  const planted = r.chance(0.6);
  if (r.chance(0.4)) return { shape: "loose", ...sampleLoose(r, planted) };
  const size = { categories: 2 + r.int(3), minerals: 3 + r.int(3), clues: 0 };
  // Enough clues that a fair share of planted grids have one solution; clashing clues need far fewer.
  const cells = size.categories * size.minerals;
  size.clues = planted ? Math.ceil(cells / 2) + r.int(2 * cells) : 2 + r.int(7);
  const { grid, answer } = sampleGrid(r, size, planted);
  return { shape: "grid", puzzle: compileGrid(grid).puzzle, hidden: answer && positionsOf(answer, grid) };
}
