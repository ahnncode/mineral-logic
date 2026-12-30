/**
 * The words a clue may use: the minerals and categories of one grid, and how each category is talked about.
 */
import { compileGrid, type Category, type Property } from "../grid";
import type { Mineral } from "../minerals";

/** How a category is worded. Any category can also be named outright: "has streak white". */
export interface Wording {
  /**
   * with: "has hardness 7", "the one with hardness 7"
   * adjective: "is red", "the red one"
   * place: "is in drawer 3", "the one in drawer 3". "Sits" and "lies" are about these categories.
   * owner: "belongs to Ann", "Ann's mineral"
   */
  style: "with" | "adjective" | "place" | "owner";
  /** The words before "than", for more and for less of an ordered category: "harder", "softer". */
  than?: { more: string; less: string };
}

const PROPERTY_WORDING: Partial<Record<Property, Wording>> = {
  hardness: { style: "with", than: { more: "harder", less: "softer" } },
  specificGravity: { style: "with", than: { more: "denser", less: "less dense" } },
  lustre: { style: "adjective" },
};
const LIST_WORDING: Record<string, Wording> = {
  drawer: { style: "place" },
  colour: { style: "adjective" },
  color: { style: "adjective" },
  owner: { style: "owner" },
};

export interface Token {
  /** Lower case. */
  word: string;
  /** Where it is in the sentence. */
  start: number;
  end: number;
}

/** Hyphens and commas only separate words, so "7-hardness" is two words. Any other symbol is a word of its own. */
export function tokenize(text: string): Token[] {
  const tokens: Token[] = [];
  for (const m of text.matchAll(/\d+\.\d+|(?:is|does)n['’]t\b|['’]s\b|[\p{L}\p{N}]+|[^\s,\-‐‑]/giu)) {
    const [start, end] = [m.index, m.index + m[0].length];
    const word = m[0].toLowerCase().replace("’", "'");
    const words = word.endsWith("n't") ? [word.slice(0, -3), "not"] : [word];
    for (const w of words) tokens.push({ word: w, start, end });
  }
  return tokens;
}

export const wordsOf = (text: string): string[] => tokenize(text).map((t) => t.word);

/** A sentence ends at a new line, a semicolon, or a stop followed by a space. */
export const SENTENCE_END = /[.!?]+(?=\s|$)|[;\n]/;

export interface Term {
  /** As the grid spells it. */
  text: string;
  words: string[];
}

export interface CategoryTerms extends Term {
  ordered: boolean;
  wording: Wording;
  /** In position order. */
  values: Term[];
}

export interface Vocabulary {
  minerals: readonly Mineral[];
  categories: readonly Category[];
  mineralTerms: (Term & { id: string })[];
  terms: CategoryTerms[];
}

/** Throws if the grid is not valid, or if two of its names could not be told apart in text. */
export function vocabulary(
  { minerals, categories }: { minerals: readonly Mineral[]; categories: readonly Category[] },
  wordings: Record<string, Wording> = {},
): Vocabulary {
  const { labels } = compileGrid({ minerals, categories, clues: [] });
  const distinct = <T extends Term>(what: string, terms: T[]): T[] => {
    const seen = new Map<string, string>();
    for (const { text, words } of terms) {
      const key = words.join(" ");
      if (!key || SENTENCE_END.test(text)) throw new Error(`${what} "${text}" cannot be used in a sentence`);
      if (seen.has(key)) throw new Error(`${what} "${text}" reads the same as "${seen.get(key)}"`);
      seen.set(key, text);
    }
    return terms;
  };
  const term = (text: string): Term => ({ text, words: wordsOf(text) });
  return {
    minerals,
    categories,
    mineralTerms: distinct("mineral", minerals.map((m) => ({ id: m.id, ...term(m.name) }))),
    terms: distinct("category", categories.map((c) => ({
      ...term(c.name),
      ordered: c.ordered,
      wording: (Object.hasOwn(wordings, c.name) ? wordings[c.name] : undefined)
        ?? (c.from === "property" ? PROPERTY_WORDING[c.property] : Object.hasOwn(LIST_WORDING, c.name) ? LIST_WORDING[c.name] : undefined)
        ?? { style: "with" },
      values: distinct(`${c.name} value`, labels[c.name].map(term)),
    }))),
  };
}
