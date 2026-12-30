/**
 * A whole text to clues: splits it into sentences, reads each, and checks that they can all be true.
 */
import { compileGrid, type Clue } from "../grid";
import { propagate } from "../propagate";
import { countSolutions } from "../reference";
import { parseSentence, type Reading } from "./parse";
import { SENTENCE_END, type Vocabulary } from "./vocabulary";
import { asSentence, clueText } from "./write";

export type Sentence = {
  text: string;
  /** Where it starts in the whole text. */
  start: number;
} & (
  | { status: "read"; clues: Reading }
  /** More than one meaning. Each is given as clues and as plain sentences, for a person to choose from. */
  | { status: "ambiguous"; readings: { clues: Reading; says: string[] }[] }
  | { status: "refused"; reason: string }
);

/** Can the sentences that were read all be true? Ambiguous and refused sentences are left out. */
export type Consistency =
  | { status: "consistent" }
  /**
   * They cannot. `sentences` are positions in `TextResult.sentences` that already clash on their own. When
   * `minimal`, leaving out any one of them removes the clash.
   */
  | { status: "contradictory"; sentences: number[]; minimal: boolean }
  /** The search ran out of nodes before it could tell. */
  | { status: "unknown" };

export interface TextResult {
  sentences: Sentence[];
  /** The clues of every sentence that was read, in order. */
  clues: Clue[];
  /** For each clue, the position of its sentence. */
  from: number[];
  consistency: Consistency;
}

export function readText(text: string, vocab: Vocabulary, { nodeLimit = 200_000 } = {}): TextResult {
  const sentences = split(text).map(({ text, start }): Sentence => {
    const parsed = parseSentence(text, vocab);
    if (!parsed.ok) return { text, start, status: "refused", reason: parsed.reason };
    if (parsed.readings.length === 1) return { text, start, status: "read", clues: parsed.readings[0] };
    const readings = parsed.readings.map((clues) => ({ clues, says: clues.map((c) => asSentence(clueText(c, vocab))) }));
    return { text, start, status: "ambiguous", readings };
  });
  const read = sentences.flatMap((s, i) => (s.status === "read" ? [i] : []));
  const cluesOf = (i: number): Clue[] => (sentences[i] as { clues: Clue[] }).clues;
  return {
    sentences,
    clues: read.flatMap(cluesOf),
    from: read.flatMap((i) => cluesOf(i).map(() => i)),
    consistency: check(read, cluesOf, vocab, nodeLimit),
  };
}

/** Sentences without their end mark. A number or bullet at the start of a line is dropped. */
function split(text: string): { text: string; start: number }[] {
  const out: { text: string; start: number }[] = [];
  const add = (from: number, to: number) => {
    const piece = text.slice(from, to);
    if (piece.trim()) out.push({ text: piece.trim(), start: from + piece.search(/\S/) });
  };
  const next = new RegExp(`(?<=^|\\n)[ \\t]*(?:\\d+[.)]|[-*•])[ \\t]+|${SENTENCE_END.source}`, "g");
  let from = 0;
  for (const m of text.matchAll(next)) {
    add(from, m.index);
    from = m.index + m[0].length;
  }
  add(from, text.length);
  return out;
}

function check(read: number[], cluesOf: (i: number) => Clue[], vocab: Vocabulary, nodeLimit: number): Consistency {
  const possible = (sentences: number[]): "yes" | "no" | "unknown" => {
    const { puzzle } = compileGrid({ minerals: vocab.minerals, categories: vocab.categories, clues: sentences.flatMap(cluesOf) });
    const { verdict } = propagate(puzzle);
    if (verdict.status !== "stalled") return verdict.status === "solved" ? "yes" : "no";
    const search = countSolutions(puzzle, { solutionLimit: 1, nodeLimit });
    return search.count > 0 ? "yes" : search.status === "unknown" ? "unknown" : "no";
  };
  const all = possible(read);
  if (all === "yes") return { status: "consistent" };
  if (all === "unknown") return { status: "unknown" };
  // Leave out one sentence at a time, and keep it out if the rest still clash.
  let clash = read;
  let minimal = true;
  for (const i of read) {
    const rest = clash.filter((j) => j !== i);
    const answer = possible(rest);
    if (answer === "no") clash = rest;
    else if (answer === "unknown") minimal = false;
  }
  return { status: "contradictory", sentences: clash, minimal };
}
