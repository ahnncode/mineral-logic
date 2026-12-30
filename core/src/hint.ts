/**
 * Hints for a grid someone is filling in: the shortest proof of the next move, from the marks already made.
 *
 * A move is settling which value one mineral takes in one category. Crossing out a single value is a step
 * towards one, not a move.
 */
import { cellsOf } from "./grade";
import { compileGrid, type CompiledGrid, type Grid, type Who } from "./grid";
import { shortestProof, type Fact, type ShortestProof } from "./proof";

/**
 * One square of the grid: does `who` have this value? A square between two categories is always named with the
 * later category as `who`, so that it has one name.
 */
export interface Square {
  who: Who;
  category: string;
  value: string;
}

export interface Marks {
  /** Squares marked "no". */
  no: readonly Square[];
  /** Squares marked "yes". The rest of the row and column of each counts as "no". */
  yes: readonly Square[];
}

export type Hint =
  /** These marks do not fit the answer. */
  | { kind: "mistake"; no: Square[]; yes: Square[] }
  /** Only this square is left in its row, so it needs no proof. */
  | { kind: "last-left"; square: Square }
  /** `left` is the board the proof starts from: the values left for each variable. */
  | ({ kind: "proof"; square: Square; left: number[][] } & ShortestProof)
  | { kind: "finished" };

export interface HintMaker {
  compiled: CompiledGrid;
  hint(marks: Marks, nodeLimit?: number): Hint;
  /** The square a fact is about. */
  squareOf(f: Fact): Square;
  /** Every square of the grid. */
  squares: Square[];
}

export const squareKey = (s: Square): string => JSON.stringify("mineral" in s.who ? [s.who.mineral, s.category, s.value] : [s.who.category, s.who.value, s.category, s.value]);

/** Can only one of these two squares be "yes"? They share a row or a column of the same block. */
export function clash(a: Square, b: Square): boolean {
  const [block, row] = "mineral" in a.who ? ["", a.who.mineral] : [a.who.category, a.who.value];
  const [otherBlock, otherRow] = "mineral" in b.who ? ["", b.who.mineral] : [b.who.category, b.who.value];
  return a.category === b.category && block === otherBlock && (row === otherRow) !== (a.value === b.value);
}

/** `answer` gives the value of each mineral in each category, as `generatePuzzle` does. */
export function hintsFor(grid: Grid, answer: Record<string, Record<string, string>>): HintMaker {
  const compiled = compileGrid(grid);
  const { puzzle, labels, origins } = compiled;
  const names = grid.categories.map((c) => c.name);
  const cells = cellsOf(grid, compiled);
  const minerals = grid.minerals.map((m) => m.id);

  const squares: Square[] = [];
  /** What each variable is the place of, and in which category. */
  const subject = new Map<number, { who: Who; category: string }>();
  for (const category of names) {
    for (const mineral of minerals) subject.set(compiled.variable(mineral, category), { who: { mineral }, category });
    for (const value of labels[category]) {
      for (const mineral of minerals) squares.push({ who: { mineral }, category, value });
      for (const later of names.slice(names.indexOf(category) + 1))
        for (const other of labels[later]) squares.push({ who: { category: later, value: other }, category, value });
    }
  }
  for (const h of compiled.helpers) subject.set(h.var, { who: { category: h.source, value: h.value }, category: h.target });

  function squareOf({ var: v, value }: Fact): Square {
    const { who, category } = subject.get(v)!;
    const label = labels[category][value];
    if ("mineral" in who || names.indexOf(who.category) > names.indexOf(category)) return { who, category, value: label };
    return { who: { category, value: label }, category: who.category, value: who.value };
  }
  const isTrue = ({ who, category, value }: Square): boolean => {
    const mineral = "mineral" in who ? who.mineral : minerals.find((m) => answer[m][who.category] === who.value)!;
    return answer[mineral][category] === value;
  };
  function hint(marks: Marks, nodeLimit = 300): Hint {
    const wrong = { no: marks.no.filter(isTrue), yes: marks.yes.filter((s) => !isTrue(s)) };
    if (wrong.no.length + wrong.yes.length > 0) return { kind: "mistake", ...wrong };

    const no = new Set([...marks.no, ...squares.filter((s) => marks.yes.some((y) => clash(s, y)))].map(squareKey));
    const yes = new Set(marks.yes.map(squareKey));
    // A square between two categories can stand for a fact about two helper variables, or about none.
    const left = puzzle.variables.map(({ domain }, v) => domain.filter((value) => domain.length === 1 || !no.has(squareKey(squareOf({ var: v, value })))));
    for (const v of cells) {
      if (left[v].length !== 1) continue;
      const square = squareOf({ var: v, value: left[v][0] });
      if (!yes.has(squareKey(square))) return { kind: "last-left", square };
    }
    const found = shortestProof(puzzle, left, {
      targets: cells,
      clueOf: (c) => {
        const origin = origins[c];
        return origin.kind === "clue" ? origin.clue : null;
      },
      nodeLimit,
    });
    if (found) return { kind: "proof", square: squareOf(found.proof.settles[0]), left, ...found };
    if (cells.every((v) => left[v].length === 1)) return { kind: "finished" };
    throw new Error("the rules cannot settle this grid");
  }
  return { compiled, hint, squareOf, squares };
}
