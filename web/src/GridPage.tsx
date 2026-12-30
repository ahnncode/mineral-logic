import { Fragment, useMemo, useState, type ReactNode } from "react";
import { explainProof } from "../../core/src/explain";
import { generatePuzzle } from "../../core/src/generate";
import type { Who } from "../../core/src/grid";
import { clash, hintsFor, squareKey, type Hint, type Square } from "../../core/src/hint";
import { vocabulary } from "../../core/src/language/vocabulary";
import { writeClue } from "../../core/src/language/write";
import "./grid.css";

/** Depths are set so that each level is about a third of the puzzles of its size. */
const SIZES = [
  { name: "3 minerals, 3 categories", minerals: 3, categories: 3, gentle: 5, deep: 8 },
  { name: "4 minerals, 3 categories", minerals: 4, categories: 3, gentle: 9, deep: 13 },
  { name: "5 minerals, 4 categories", minerals: 5, categories: 4, gentle: 14, deep: 19 },
];
type Size = (typeof SIZES)[number];
const levelsOf = ({ gentle, deep }: Size) => [
  { name: `Gentle (depth up to ${gentle})`, depth: { min: 1, max: gentle } },
  { name: `Middling (depth ${gentle + 1} to ${deep - 1})`, depth: { min: gentle + 1, max: deep - 1 } },
  { name: `Deep (depth ${deep} or more)`, depth: { min: deep, max: Infinity } },
];

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;
const listOf = (items: (string | number)[]) => (items.length < 2 ? items.join("") : `${items.slice(0, -1).join(", ")} and ${items.at(-1)}`);

export function GridPage({ firstPuzzle = 1 }: { firstPuzzle?: number }) {
  const [sizeAt, setSize] = useState(1);
  const [levelAt, setLevel] = useState(0);
  const [seed, setSeed] = useState(firstPuzzle);
  const size = SIZES[sizeAt];
  const levels = levelsOf(size);
  return (
    <div className="logic-grid">
      <h1>Logic grid</h1>
      <p>
        Every mineral has its own hardness, drawer and so on, and no two share one. The clues are enough to work out which is which, with no
        guessing. Hardness is an approximate classroom value; drawers, owners and stickers are made up.
      </p>
      <div className="setup">
        <label>
          Size{" "}
          <select value={sizeAt} onChange={(e) => setSize(Number(e.target.value))}>
            {SIZES.map((s, i) => <option key={s.name} value={i}>{s.name}</option>)}
          </select>
        </label>
        <label>
          Difficulty{" "}
          <select value={levelAt} onChange={(e) => setLevel(Number(e.target.value))}>
            {levels.map((l, i) => <option key={l.name} value={i}>{l.name}</option>)}
          </select>
        </label>
        <label>
          Puzzle number{" "}
          <input type="number" min={1} max={999999} value={seed} onChange={(e) => setSeed(Math.min(999999, Math.max(1, Math.trunc(Number(e.target.value)))))} />
        </label>
        <button type="button" onClick={() => setSeed(1 + Math.floor(Math.random() * 999999))}>New puzzle</button>
      </div>
      <Game key={`${sizeAt}/${levelAt}/${seed}`} size={size} depth={levels[levelAt].depth} seed={seed} />
    </div>
  );
}

type Mark = "no" | "yes";
type Marks = ReadonlyMap<string, Mark>;

function Game({ size, depth, seed }: { size: Size; depth: { min: number; max: number }; seed: number }) {
  const game = useMemo(() => {
    const puzzle = generatePuzzle({ seed, minerals: size.minerals, categories: size.categories, depth });
    if (!puzzle) return null;
    const maker = hintsFor(puzzle.grid, puzzle.answer);
    const words = vocabulary(puzzle.grid);
    return { puzzle, maker, clues: puzzle.grid.clues.map((c) => writeClue(c, words)), byKey: new Map(maker.squares.map((s) => [squareKey(s), s])) };
  }, [size, depth.min, depth.max, seed]);
  /** Every state of the grid so far, the present one last. */
  const [history, setHistory] = useState<Marks[]>([new Map()]);
  const [hint, setHint] = useState<Hint | null>(null);
  const [stepsShown, setStepsShown] = useState(0);
  if (!game) return <p role="status">No puzzle of that depth turned up. Try another puzzle number.</p>;

  const { puzzle: { grid, answer, grade }, maker, clues, byKey } = game;
  const marks = history.at(-1)!;
  const marked = (mark: Mark) => [...marks].filter(([, m]) => m === mark).map(([key]) => byKey.get(key)!);
  const change = (next: Marks) => {
    setHistory([...history, next]);
    setHint(null);
  };

  const names = grid.categories.map((c) => c.name);
  const { labels } = maker.compiled;
  const mineralName = (id: string) => grid.minerals.find((m) => m.id === id)!.name;
  const yes = marked("yes");
  const solved = grid.minerals.every((m) => names.every((category) => marks.get(squareKey({ who: { mineral: m.id }, category, value: answer[m.id][category] })) === "yes"));

  const steps = hint?.kind === "proof" ? hint.proof.steps : [];
  const sentences = hint?.kind === "proof" ? explainProof(steps, grid, maker.compiled, hint.left) : [];
  const pointed = new Set(
    hint?.kind === "proof" ? steps.slice(0, stepsShown).flatMap((s) => s.removes.map((f) => squareKey(maker.squareOf(f))))
    : hint?.kind === "mistake" ? [...hint.no, ...hint.yes].map(squareKey)
    : hint?.kind === "last-left" ? [squareKey(hint.square)]
    : [],
  );
  const whoText = (who: Who) => ("mineral" in who ? mineralName(who.mineral) : `${who.category} ${who.value}`);

  const ask = () => {
    setHint(maker.hint({ no: marked("no"), yes }));
    setStepsShown(0);
  };
  const markHint = () => {
    if (hint?.kind !== "proof" && hint?.kind !== "last-left") return;
    const next = new Map(marks);
    for (const f of steps.flatMap((s) => s.removes)) next.set(squareKey(maker.squareOf(f)), "no");
    next.set(squareKey(hint.square), "yes");
    change(next);
  };
  const clearMistake = () => {
    if (hint?.kind !== "mistake") return;
    const next = new Map(marks);
    for (const s of [...hint.no, ...hint.yes]) next.delete(squareKey(s));
    change(next);
  };

  const cell = (who: Who, category: string, value: string): ReactNode => {
    const square: Square = { who, category, value };
    const key = squareKey(square);
    const mark = marks.get(key);
    const implied = mark !== "yes" && yes.some((y) => clash(square, y));
    const shown = mark ?? (implied ? "no" : "blank");
    const press = () => {
      const next = new Map(marks);
      if (mark === "no") next.set(key, "yes");
      else if (mark === "yes") next.delete(key);
      else next.set(key, "no");
      change(next);
    };
    return (
      <td key={value} className={labels[category][0] === value ? "first" : undefined}>
        <button
          type="button"
          className={`${shown}${implied ? " implied" : ""}${pointed.has(key) ? " pointed" : ""}`}
          aria-label={`${whoText(who)}, ${category} ${value}: ${shown}`}
          disabled={implied}
          onClick={press}
        >
          {shown === "yes" ? "●" : shown === "no" ? "×" : ""}
        </button>
      </td>
    );
  };

  /** The minerals first, then the categories from last to second, so that each pair of categories meets once. */
  const blocks: { name: string; rows: { name: string; who: Who }[]; columns: string[] }[] = [
    { name: "mineral", rows: grid.minerals.map((m) => ({ name: m.name, who: { mineral: m.id } })), columns: names },
    ...names.slice(1).map((category, i) => ({
      name: category,
      rows: labels[category].map((value) => ({ name: value, who: { category, value } })),
      columns: names.slice(0, i + 1),
    })).reverse(),
  ];

  return (
    <div className="game">
      <section aria-labelledby="clues-title">
        <h2 id="clues-title">Clues</h2>
        <ol className="clues">
          {clues.map((text, i) => <li key={i} className={hint?.kind === "proof" && hint.clues.includes(i) ? "used" : undefined}>{text}</li>)}
        </ol>
        <p className="aside">
          Difficulty {grade.depth}: the answer cannot be reached without a chain of {plural(grade.depth, "deduction")}, each resting on the one before.
        </p>
      </section>

      <section aria-labelledby="grid-title">
        <h2 id="grid-title">Grid</h2>
        <p className="aside">Press a square once for no (×), twice for yes (●), three times to clear it.</p>
        <div className="wide">
          <table>
            <thead>
              <tr>
                <td colSpan={2} />
                {names.map((name) => <th key={name} scope="colgroup" colSpan={labels[name].length} className="first">{name}</th>)}
              </tr>
              <tr>
                <td colSpan={2} />
                {names.map((name) => labels[name].map((value, i) => <th key={`${name} ${value}`} scope="col" className={i === 0 ? "value first" : "value"}><span>{value}</span></th>))}
              </tr>
            </thead>
            {blocks.map((block) => (
              <tbody key={block.name}>
                {block.rows.map((row, i) => (
                  <tr key={row.name}>
                    {i === 0 && <th scope="rowgroup" rowSpan={block.rows.length} className="block"><span>{block.name}</span></th>}
                    <th scope="row">{row.name}</th>
                    {block.columns.map((category) => <Fragment key={category}>{labels[category].map((value) => cell(row.who, category, value))}</Fragment>)}
                  </tr>
                ))}
              </tbody>
            ))}
          </table>
        </div>
        <div className="setup">
          <button type="button" onClick={ask} disabled={solved}>Hint</button>
          <button type="button" onClick={() => { setHistory(history.slice(0, -1)); setHint(null); }} disabled={history.length === 1}>Undo</button>
          <button type="button" onClick={() => change(new Map())} disabled={marks.size === 0}>Clear</button>
        </div>
        <div role="status" className="hint">
          {solved && <p><strong>Solved.</strong> Every mineral is in its place.</p>}
          {hint?.kind === "mistake" && (
            <>
              <p>{plural(hint.no.length + hint.yes.length, "mark")} on the grid cannot be right. Look at what is outlined.</p>
              <button type="button" onClick={clearMistake}>Remove them</button>
            </>
          )}
          {hint?.kind === "last-left" && (
            <>
              <p>{whoText(hint.square.who)} has only one {hint.square.category} left: {hint.square.value}.</p>
              <button type="button" onClick={markHint}>Mark it</button>
            </>
          )}
          {hint?.kind === "proof" && (
            <>
              <p>
                The next move takes {plural(steps.length, "step")}
                {hint.clues.length > 0 ? ` and uses clue${hint.clues.length === 1 ? "" : "s"} ${listOf(hint.clues.map((c) => c + 1))}` : " and needs no new clue"}.{" "}
                {!hint.shortest ? "There may be a shorter way: the search was cut off."
                  : !hint.fewestClues ? "No proof is shorter, though one as short may use fewer clues."
                  : "No proof is shorter."}
              </p>
              <ol>{sentences.slice(0, stepsShown).map((text, i) => <li key={i}>{text}</li>)}</ol>
              {stepsShown < steps.length && <button type="button" onClick={() => setStepsShown(stepsShown + 1)}>{stepsShown === 0 ? "Show the first step" : "Show the next step"}</button>}{" "}
              <button type="button" onClick={markHint}>Mark it all</button>
            </>
          )}
        </div>
      </section>
    </div>
  );
}
