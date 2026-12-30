/**
 * The puzzle generator. It makes grids that have exactly one answer, that the rules can reach without
 * guessing, and that have no clue to spare. The same request always gives the same puzzle.
 *
 * Hardness is each mineral's real place in the sample set. Drawers, owners and stickers are made up.
 */
import { gradeGrid, type Grade } from "./grade";
import { compileGrid, drawers, HARDNESS, type Category, type Clue, type Grid, type SimpleClue, type Who } from "./grid";
import { MINERALS, type Mineral } from "./minerals";
import { propagate } from "./propagate";
import { rng, type Rng } from "./rng";

export interface GenerateOptions {
  seed: number;
  /** 3 to 5. */
  minerals: number;
  /** 2 to 4, taken in this order: hardness, drawer, owner, sticker. */
  categories: number;
  /** The proof depth wanted, both ends included. Any by default. */
  depth?: { min: number; max: number };
  /** How many puzzles to make and grade before giving up on that depth. */
  attempts?: number;
}

export interface GeneratedPuzzle {
  grid: Grid;
  /** Mineral id, then category name, to value. */
  answer: Record<string, Record<string, string>>;
  grade: Grade;
  /** How many puzzles were made to find this one. */
  attempts: number;
}

const OWNERS = ["Ann", "Ben", "Cat", "Dan", "Eve"];
const STICKERS = ["red", "blue", "green", "white", "black"];
/** Random clues are given up on past this many, and plain "is" clues are added instead. */
const PATIENCE = 40;

/** Everything a true clue is drawn from. */
interface Setting {
  minerals: Mineral[];
  categories: Category[];
  /** For each category, its values in position order. */
  labels: string[][];
  /** For each category, the position of each mineral. */
  answer: number[][];
}

function sampleSetting(r: Rng, mineralCount: number, categoryCount: number): Setting {
  const minerals: Mineral[] = [];
  for (const m of r.shuffle(MINERALS))
    if (minerals.length < mineralCount && minerals.every((o) => o.hardness !== m.hardness)) minerals.push(m);
  const made = (name: string, values: string[]): Category => ({ from: "list", name, values: values.slice(0, mineralCount), ordered: false });
  const categories = [HARDNESS, drawers(mineralCount), made("owner", OWNERS), made("sticker", STICKERS)].slice(0, categoryCount);
  const byName = compileGrid({ minerals, categories, clues: [] }).labels;
  const labels = categories.map((c) => byName[c.name]);
  const answer = categories.map((c, k) =>
    // A real property keeps its real values: a puzzle should not teach that talc is harder than quartz.
    c.from === "property" ? minerals.map((m) => labels[k].indexOf(String(m[c.property]))) : r.shuffle(minerals.map((_, i) => i)),
  );
  return { minerals, categories, labels, answer };
}

function sampleClue(r: Rng, { minerals, categories, labels, answer }: Setting): Clue {
  const position = (k: number, who: Who): number => {
    if ("mineral" in who) return answer[k][minerals.findIndex((m) => m.id === who.mineral)];
    const source = categories.findIndex((c) => c.name === who.category);
    return answer[k][answer[source].indexOf(labels[source].indexOf(who.value))];
  };
  /** Someone described by anything but their value in category `k`, which is what the clue is about. */
  const someone = (k: number): Who => {
    const j = r.int(categories.length + 1);
    if (j === k || j === categories.length) return { mineral: r.pick(minerals).id };
    return { category: categories[j].name, value: r.pick(labels[j]) };
  };
  const ordered = categories.flatMap((c, k) => (c.ordered ? [k] : []));

  const simple = (truth: boolean): SimpleClue => {
    for (;;) {
      const kind = r.pick(["is", "isNot", "less", "greater", "nextTo", "places"] as const);
      const k = kind === "is" || kind === "isNot" ? r.int(categories.length) : r.pick(ordered);
      const category = categories[k].name;
      if (kind === "is" || kind === "isNot") {
        const who = someone(k);
        const value = r.int(minerals.length);
        const same = position(k, who) === value;
        if ((kind === "is" ? same : !same) === truth) return { kind, who, category, value: labels[k][value] };
        continue;
      }
      const [a, b] = [someone(k), someone(k)];
      if (JSON.stringify(a) === JSON.stringify(b)) continue;
      const gap = position(k, b) - position(k, a);
      const places = r.pick([1, 2]);
      const holds = { less: gap > 0, greater: gap < 0, nextTo: Math.abs(gap) === 1, places: gap === places }[kind];
      if (holds === truth) return kind === "places" ? { kind, category, a, b, places } : { kind, category, a, b };
    }
  };
  // An either-or says at least one side holds. One true side and one false one makes it worth working out.
  if (r.chance(0.2)) {
    const [left, right] = r.shuffle([simple(true), simple(false)]);
    return { kind: "either", left, right };
  }
  return simple(true);
}

/** True clues that settle the grid, none of which can be left out. */
function sampleClues(r: Rng, setting: Setting): Clue[] {
  const { minerals, categories, labels, answer } = setting;
  /** The clues the solver used if they settle the grid, or null. */
  const settledBy = (clues: Clue[]): Clue[] | null => {
    const { puzzle, origins } = compileGrid({ minerals, categories, clues });
    const { verdict, trace } = propagate(puzzle);
    if (verdict.status !== "solved") return null;
    const used = new Set<number>();
    for (const step of trace) {
      const origin = origins[step.constraint];
      if (origin.kind === "clue") used.add(origin.clue);
    }
    return clues.filter((_, i) => used.has(i));
  };

  const pool: Clue[] = [];
  let settled = settledBy(pool);
  for (; !settled; settled = settledBy(pool))
    for (let i = 0; i < 4; i++) {
      if (pool.length < PATIENCE) pool.push(sampleClue(r, setting));
      else {
        const [k, m] = [r.int(categories.length), r.int(minerals.length)];
        pool.push({ kind: "is", who: { mineral: minerals[m].id }, category: categories[k].name, value: labels[k][answer[k][m]] });
      }
    }
  let clues: Clue[] = settled;
  // The bluntest clues are tried first, so that they stay only if nothing subtler does their job.
  const blunt = (c: Clue) => (c.kind === "is" && "mineral" in c.who ? 0 : 1);
  for (const c of r.shuffle(clues).sort((a, b) => blunt(a) - blunt(b))) {
    const rest = clues.filter((x) => x !== c);
    if (settledBy(rest)) clues = rest;
  }
  return r.shuffle(clues);
}

/** Null if no puzzle of the wanted depth turned up within the attempts. */
export function generatePuzzle({ seed, minerals, categories, depth = { min: 1, max: Infinity }, attempts = 100 }: GenerateOptions): GeneratedPuzzle | null {
  if (!(Number.isInteger(minerals) && minerals >= 3 && minerals <= 5)) throw new Error("a puzzle has 3 to 5 minerals");
  if (!(Number.isInteger(categories) && categories >= 2 && categories <= 4)) throw new Error("a puzzle has 2 to 4 categories");
  const r = rng(seed);
  for (let made = 1; made <= attempts; made++) {
    const setting = sampleSetting(r, minerals, categories);
    const grid: Grid = { minerals: setting.minerals, categories: setting.categories, clues: sampleClues(r, setting) };
    const grade = gradeGrid(grid)!;
    if (grade.depth < depth.min || grade.depth > depth.max) continue;
    const { labels, answer } = setting;
    return {
      grid,
      answer: Object.fromEntries(
        grid.minerals.map((m, i) => [m.id, Object.fromEntries(grid.categories.map((c, k) => [c.name, labels[k][answer[k][i]]]))]),
      ),
      grade,
      attempts: made,
    };
  }
  return null;
}
