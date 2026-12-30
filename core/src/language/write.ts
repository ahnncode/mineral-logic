/**
 * Clues back to prose, in words the grammar reads as that clue and nothing else.
 */
import type { Clue, SimpleClue, Who } from "../grid";
import { countWord, parseSentence } from "./parse";
import type { CategoryTerms, Vocabulary } from "./vocabulary";

/** The sentence without checking it. Throws if the clue names something that is not in the grid. */
export const clueText = (clue: Clue, vocab: Vocabulary): string =>
  clue.kind === "either" ? `either ${clause(clue.left, vocab)}, or ${clause(clue.right, vocab)}` : clause(clue, vocab);

export const asSentence = (text: string): string => `${text[0].toUpperCase()}${text.slice(1)}.`;

/** One sentence, with a capital and a full stop. Throws if the clue is not valid for this grid. */
export function writeClue(clue: Clue, vocab: Vocabulary): string {
  const text = clueText(clue, vocab);
  // Odd names, such as a colour called "red or blue", could still be misread, so every sentence is read back.
  const parsed = parseSentence(text, vocab);
  if (!parsed.ok) throw new Error(`"${text}" cannot be read back: ${parsed.reason}`);
  if (parsed.readings.length > 1) throw new Error(`"${text}" would be ambiguous`);
  return asSentence(text);
}

function clause(c: SimpleClue, vocab: Vocabulary): string {
  const category = categoryOf(c.category, vocab);
  if ("who" in c) return `${whoText(c.who, vocab)} ${isText(category, c.value, c.kind === "is", vocab)}`;
  const [a, b] = [whoText(c.a, vocab), whoText(c.b, vocab)];
  const { than, style } = category.wording;
  const inOrder = `in ${category.text} order`;
  switch (c.kind) {
    case "less": return than ? `${a} is ${than.less} than ${b}` : `${a} comes before ${b} ${inOrder}`;
    case "greater": return than ? `${a} is ${than.more} than ${b}` : `${a} comes after ${b} ${inOrder}`;
    case "nextTo": {
      const places = vocab.terms.filter((t) => t.ordered && t.wording.style === "place");
      return style === "place" && places.length === 1 ? `${a} sits next to ${b}` : `${a} is next to ${b} ${inOrder}`;
    }
    case "places": {
      const n = Math.abs(c.places);
      const unit = style === "place" ? category.text : "place";
      const steps = `exactly ${countWord(n)} ${unit}${n === 1 ? "" : "s"} ${c.places > 0 ? "before" : "after"}`;
      return `${a} is ${steps} ${b}${style === "place" ? "" : ` ${inOrder}`}`;
    }
  }
}

function categoryOf(name: string, vocab: Vocabulary): CategoryTerms {
  const c = vocab.terms.find((t) => t.text === name);
  if (!c) throw new Error(`there is no category "${name}"`);
  return c;
}

function checkValue(c: CategoryTerms, value: string): void {
  if (!c.values.some((v) => v.text === value)) throw new Error(`category "${c.text}" has no value "${value}"`);
}

/** Can this value stand alone, as in "is red"? Not if another category has it too, or a mineral has that name. */
function standsAlone(c: CategoryTerms, value: string, vocab: Vocabulary): boolean {
  if (c.wording.style !== "adjective") return false;
  const words = c.values.find((v) => v.text === value)?.words.join(" ");
  const same = (t: { words: string[] }) => t.words.join(" ") === words;
  return !vocab.mineralTerms.some(same) && !vocab.terms.some((t) => t !== c && t.values.some(same));
}

function isText(c: CategoryTerms, value: string, yes: boolean, vocab: Vocabulary): string {
  checkValue(c, value);
  if (c.wording.style === "place") return `is ${yes ? "" : "not "}in ${c.text} ${value}`;
  if (c.wording.style === "owner") return `${yes ? "belongs" : "does not belong"} to ${value}`;
  if (standsAlone(c, value, vocab)) return `is ${yes ? "" : "not "}${value}`;
  return `${yes ? "has" : "does not have"} ${c.text} ${value}`;
}

function whoText(who: Who, vocab: Vocabulary): string {
  if ("mineral" in who) {
    const m = vocab.mineralTerms.find((t) => t.id === who.mineral);
    if (!m) throw new Error(`mineral "${who.mineral}" is not in this grid`);
    return `the ${m.text.toLowerCase()}`;
  }
  const c = categoryOf(who.category, vocab);
  checkValue(c, who.value);
  if (c.wording.style === "place") return `the one in ${c.text} ${who.value}`;
  if (c.wording.style === "owner") return `${who.value}'s mineral`;
  return standsAlone(c, who.value, vocab) ? `the ${who.value} one` : `the one with ${c.text} ${who.value}`;
}
