import { describe, expect, it } from "vitest";
import { drawers, HARDNESS, type Category, type Clue, type Grid, type SimpleClue, type Who } from "../src/grid";
import { parseSentence } from "../src/language/parse";
import { readText } from "../src/language/text";
import { vocabulary, type Vocabulary } from "../src/language/vocabulary";
import { writeClue } from "../src/language/write";
import { byId, type Mineral } from "../src/minerals";
import { clueIsTrue, labelsFor, rng, sampleGrid, type Answer } from "./sampler";

const minerals = (...ids: string[]): Mineral[] => ids.map((id) => byId(id)!);
const list = (name: string, ordered: boolean, ...values: string[]): Category => ({ from: "list", name, ordered, values });
const colour = list("colour", false, "red", "blue", "gold", "white");
const owner = list("owner", false, "Ann", "Ben", "Cat", "James");
// Hardness 7, 1, 3 and 2.75. Gold is a mineral and a colour; 1 and 3 are hardnesses and drawers.
const vocab = vocabulary({ minerals: minerals("quartz", "talc", "calcite", "gold"), categories: [HARDNESS, drawers(4), colour, owner] });

const [quartz, talc, gold] = ["quartz", "talc", "gold"].map((mineral): Who => ({ mineral }));
const the = (category: string, value: string): Who => ({ category, value });
const is = (who: Who, category: string, value: string): SimpleClue => ({ kind: "is", who, category, value });
const not = (who: Who, category: string, value: string): SimpleClue => ({ kind: "isNot", who, category, value });
const two = (kind: "less" | "greater" | "nextTo", category: string, a: Who, b: Who): SimpleClue => ({ kind, category, a, b });
const places = (category: string, a: Who, b: Who, places: number): SimpleClue => ({ kind: "places", category, a, b, places });
const either = (left: SimpleClue, right: SimpleClue): Clue => ({ kind: "either", left, right });

const read = (text: string, v: Vocabulary = vocab): Clue[][] => {
  const parsed = parseSentence(text, v);
  if (!parsed.ok) throw new Error(`"${text}": ${parsed.reason}`);
  return parsed.readings;
};
const refusal = (text: string): string => {
  const parsed = parseSentence(text, vocab);
  return parsed.ok ? `read as ${JSON.stringify(parsed.readings)}` : parsed.reason;
};

describe("one sentence to clues", () => {
  // Worked out by hand from the English, so that the grammar and the writer cannot be wrong in the same way.
  const cases: [string, ...Clue[]][] = [
    ["the quartz sits next to the 7-hardness one", two("nextTo", "drawer", quartz, the("hardness", "7"))],
    ["The quartz is in drawer 3", is(quartz, "drawer", "3")],
    ["Quartz isn't in drawer 3", not(quartz, "drawer", "3")],
    ["The gold has hardness 2.75", is(gold, "hardness", "2.75")],
    ["The quartz has a hardness of 7", is(quartz, "hardness", "7")],
    ["The quartz's hardness is 7", is(quartz, "hardness", "7")],
    ["The hardness of the quartz is not 7", not(quartz, "hardness", "7")],
    ["The quartz is 7", is(quartz, "hardness", "7")], // no drawer 7
    ["The 3 one is in drawer 3", is(the("hardness", "3"), "drawer", "3")], // "the drawer 3 one is in drawer 3" says nothing
    ["The 3 one is 3", is(the("hardness", "3"), "drawer", "3")], // either way round, it says the same
    ["The red one belongs to Ann", is(the("colour", "red"), "owner", "Ann")],
    ["The talc does not belong to Ben or is red", either(not(talc, "owner", "Ben"), is(talc, "colour", "red"))],
    ["James's stone is the red one", is(the("owner", "James"), "colour", "red")],
    ["The one whose hardness is 7 is the quartz", is(quartz, "hardness", "7")],
    ["The quartz is harder than the talc", two("greater", "hardness", quartz, talc)],
    ["The quartz is softer than the talc", two("less", "hardness", quartz, talc)],
    ["The quartz has a lower drawer than the talc", two("less", "drawer", quartz, talc)],
    ["The quartz is somewhere before the talc in drawer order", two("less", "drawer", quartz, talc)],
    ["The quartz comes after the talc in drawer order", two("greater", "drawer", quartz, talc)],
    ["The quartz is exactly two drawers before the talc", places("drawer", quartz, talc, 2)],
    ["The quartz is 2 drawers after the talc", places("drawer", quartz, talc, -2)],
    ["The quartz sits directly after the talc", places("drawer", quartz, talc, -1)],
    ["The quartz and the talc are next to each other in hardness order", two("nextTo", "hardness", quartz, talc)],
    ["Either the quartz is red, or the talc is in drawer 1", either(is(quartz, "colour", "red"), is(talc, "drawer", "1"))],
    ["Either the quartz or the talc is red", either(is(quartz, "colour", "red"), is(talc, "colour", "red"))],
    ["The quartz is in drawer 2 or 3", either(is(quartz, "drawer", "2"), is(quartz, "drawer", "3"))],
    ["The quartz has hardness 1 or 3", either(is(quartz, "hardness", "1"), is(quartz, "hardness", "3"))],
    ["The quartz is harder than the talc or the red one", either(two("greater", "hardness", quartz, talc), two("greater", "hardness", quartz, the("colour", "red")))],
    ["The quartz is next to the talc or the gold in drawer order", either(two("nextTo", "drawer", quartz, talc), two("nextTo", "drawer", quartz, gold))],
    ["The quartz is red or in drawer 2 but not both", either(is(quartz, "colour", "red"), is(quartz, "drawer", "2")), either(not(quartz, "colour", "red"), not(quartz, "drawer", "2"))],
    ["The quartz is red and in drawer 2", is(quartz, "colour", "red"), is(quartz, "drawer", "2")],
    ["The quartz is not red but is in drawer 2", not(quartz, "colour", "red"), is(quartz, "drawer", "2")],
    ["The quartz is neither red nor blue", not(quartz, "colour", "red"), not(quartz, "colour", "blue")],
    ["The quartz is not red or blue", not(quartz, "colour", "red"), not(quartz, "colour", "blue")],
    ["Neither the quartz nor the talc is red", not(quartz, "colour", "red"), not(talc, "colour", "red")],
  ];
  it.each(cases)("%s", (text, ...clues) => expect(read(text)).toEqual([clues]));
});

describe("ambiguous sentences", () => {
  const cases: [string, ...string[]][] = [
    ["The quartz is 3", "The quartz has hardness 3.", "The quartz is in drawer 3."],
    ["The quartz is next to the talc", "The quartz is next to the talc in hardness order.", "The quartz sits next to the talc."],
    ["The one in drawer 2 is gold", "The one in drawer 2 has colour gold.", "The gold is in drawer 2."],
    ["The quartz is not red or in drawer 2", "The quartz is not red. The quartz is not in drawer 2.", "Either the quartz is not red, or the quartz is in drawer 2."],
    ["The quartz is not red and in drawer 2", "The quartz is not red. The quartz is not in drawer 2.", "The quartz is not red. The quartz is in drawer 2.", "Either the quartz is not red, or the quartz is not in drawer 2."],
  ];
  it.each(cases)("%s", (text, ...says) => {
    const [s] = readText(text, vocab).sentences;
    if (s.status !== "ambiguous") throw new Error(s.status);
    expect(s.readings.map((r) => r.says.join(" ")).sort()).toEqual([...says].sort());
  });

  it("depends on the grid: with one ordered category there is only one way to be next to something", () => {
    const small = vocabulary({ minerals: minerals("quartz", "talc"), categories: [HARDNESS, list("colour", false, "red", "blue")] });
    expect(read("The quartz is next to the talc", small)).toEqual([[two("nextTo", "hardness", quartz, talc)]]);
  });
});

describe("refused sentences", () => {
  const cases: [string, string][] = [
    ["The quartz is purple", 'did not understand "purple" after "The quartz is"'],
    ["It is red", 'did not understand "It"'],
    ["The quartz is", 'did not understand the end of the sentence after "The quartz is"'],
    ["The quartz is red or blue or white", 'one "and" or "or"'],
    ["The quartz is not next to the talc", "not that a comparison or a position is false"],
    ["The quartz is 2 harder than the talc", "not amounts of hardness"],
    ["The quartz is between the talc and the gold", 'cannot say "between"'],
    ["The quartz is the talc", "one mineral is another"],
    ["The 7-hardness one has hardness 3", 'relates "hardness" to itself'],
    ["The quartz is before the quartz in drawer order", "compares something with itself"],
    ["The quartz is before the talc in colour order", 'category "colour" is not ordered'],
    // Things that would be easy to misread, because the last part is not about the quartz.
    ["The quartz is next to the one in drawer 3 or 4 in hardness order", "did not understand"],
    ["The quartz is harder than the one in drawer 3 or in drawer 4", "did not understand"],
    ["The quartz is harder than the one that is red and is in drawer 2", "not clear who the second half is about"],
  ];
  it.each(cases)("%s", (text, reason) => expect(refusal(text)).toContain(reason));

  it("names that text could not tell apart", () => {
    const refuse = (c: Category, why: string) => expect(() => vocabulary({ minerals: minerals("quartz", "talc"), categories: [c] })).toThrow(why);
    refuse(list("colour", false, "sea-green", "Sea green"), '"Sea green" reads the same as "sea-green"');
    refuse(list("owner", false, "Dr. Ann", "Ben"), 'owner value "Dr. Ann" cannot be used in a sentence');
  });
});

describe("clues to prose and back", () => {
  const check = (clue: Clue, v: Vocabulary) => {
    const sentence = writeClue(clue, v);
    const back = readText(sentence, v);
    expect(back.sentences, sentence).toHaveLength(1);
    expect(back.clues, sentence).toEqual([clue]);
  };

  it("every simple clue of a 4 by 4 grid", () => {
    const people: Who[] = [...vocab.minerals.map((m) => ({ mineral: m.id })), ...vocab.terms.flatMap((c) => c.values.map((x) => the(c.text, x.text)))];
    let count = 0;
    const run = (clue: Clue) => (check(clue, vocab), count++);
    for (const c of vocab.terms) {
      for (const who of people) for (const { text } of c.values) if (!("category" in who && who.category === c.text)) (run(is(who, c.text, text)), run(not(who, c.text, text)));
      if (!c.ordered) continue;
      for (const a of people) for (const b of people) {
        if (a === b) continue;
        for (const kind of ["less", "greater", "nextTo"] as const) run(two(kind, c.text, a, b));
        for (const n of [-3, -2, -1, 1, 2, 3]) run(places(c.text, a, b, n));
      }
    }
    expect(count).toBe(4 * 16 * 4 * 2 + 2 * 20 * 19 * 9);
  });

  it("5,000 seeded clues, either-ors included, over grids whose names collide", () => {
    const kinds = new Set<string>();
    let count = 0;
    for (let seed = 0; count < 5000; seed++) {
      const r = rng(seed);
      const { grid } = sampleGrid(r, { categories: 2 + r.int(3), minerals: 3 + r.int(3), clues: 10 }, false);
      // Streak shares colours with colour, shelf shares numbers with drawer, and a value can be a mineral's name.
      const n = grid.minerals.length;
      const extra = [
        list("streak", false, ...["white", "red", "green", "greenish-black", "gold"].slice(0, n)),
        list("shelf", true, ...["1", "2", "3", "4", "5"].slice(0, n)),
        list("found in", false, ...["Peru", "New York", grid.minerals[0].name, "York", "Oman"].slice(0, n)),
      ];
      const v = vocabulary({ minerals: grid.minerals, categories: [...grid.categories, ...extra] }, { shelf: { style: r.chance(0.5) ? "place" : "with" }, streak: { style: "adjective" } });
      const swap = <T extends SimpleClue>(c: T): T => {
        if (!("who" in c) || !r.chance(0.5)) return c;
        const e = r.pick(extra) as Extract<Category, { from: "list" }>;
        return { ...c, category: e.name, value: r.pick(e.values) };
      };
      for (const clue of grid.clues) {
        const c: Clue = clue.kind === "either" ? { ...clue, left: swap(clue.left), right: swap(clue.right) } : swap(clue);
        kinds.add(c.kind);
        check(c, v);
        count++;
      }
    }
    expect([...kinds].sort()).toEqual(["either", "greater", "is", "isNot", "less", "nextTo", "places"]);
  });

  it("refuses to write a sentence that would be misread", () => {
    const odd = vocabulary({ minerals: minerals("quartz", "talc", "gold"), categories: [list("colour", false, "red", "blue", "red or colour blue")] });
    expect(() => writeClue(is(quartz, "colour", "red or colour blue"), odd)).toThrow("would be ambiguous");
    expect(() => writeClue(is(quartz, "colour", "pink"), vocab)).toThrow('has no value "pink"');
  });
});

describe("a whole text", () => {
  it("says which sentence each clue came from, and leaves out what it could not read", () => {
    const text = "1. The quartz is red and in drawer 2.\n2. The talc is 3.\n\n- Gold is purple; the gold has hardness 2.75. The talc is softer than the gold!";
    const result = readText(text, vocab);
    expect(result.sentences.map((s) => s.status)).toEqual(["read", "ambiguous", "refused", "read", "read"]);
    for (const s of result.sentences) expect(text.slice(s.start, s.start + s.text.length)).toBe(s.text);
    expect(result.clues).toEqual([is(quartz, "colour", "red"), is(quartz, "drawer", "2"), is(gold, "hardness", "2.75"), two("less", "hardness", talc, gold)]);
    expect(result.from).toEqual([0, 0, 3, 4]);
    expect(result.consistency).toEqual({ status: "consistent" });
  });

  it("finds the sentences that clash", () => {
    const text = "The calcite is red. The quartz is in drawer 1. The gold is blue. The talc sits next to the quartz. The talc is in drawer 3 or 4.";
    expect(readText(text, vocab).consistency).toEqual({ status: "contradictory", sentences: [1, 3, 4], minimal: true });
  });

  it("says so when the search runs out", () => {
    expect(readText("The quartz is red", vocab, { nodeLimit: 1 }).consistency).toEqual({ status: "unknown" });
  });

  it("agrees with checking every arrangement, on 400 seeded texts", () => {
    const orders = <T>(xs: T[]): T[][] => (xs.length ? xs.flatMap((x, i) => orders(xs.filter((_, j) => j !== i)).map((o) => [x, ...o])) : [[]]);
    const seen = { consistent: 0, contradictory: 0 };
    for (let seed = 0; seed < 400; seed++) {
      const r = rng(seed);
      const { grid }: { grid: Grid } = sampleGrid(r, { categories: 2 + r.int(2), minerals: 3, clues: 2 + r.int(6) }, r.chance(0.3));
      const v = vocabulary(grid);
      const labels = Object.fromEntries(grid.categories.map((c) => [c.name, labelsFor(c, grid.minerals)]));
      let answers: Answer[] = [{}];
      for (const c of grid.categories) answers = answers.flatMap((a) => orders([...grid.minerals]).map((o) => ({ ...a, [c.name]: o })));
      const possible = (clues: readonly Clue[]) => answers.some((a) => clues.every((c) => clueIsTrue(c, a, labels)));

      const { consistency } = readText(grid.clues.map((c) => writeClue(c, v)).join(" "), v);
      if (consistency.status === "unknown") throw new Error(`seed ${seed}: unknown`);
      seen[consistency.status]++;
      expect(consistency.status, `seed ${seed}`).toBe(possible(grid.clues) ? "consistent" : "contradictory");
      if (consistency.status !== "contradictory") continue;
      const clash = consistency.sentences.map((i) => grid.clues[i]);
      expect(consistency.minimal).toBe(true);
      expect(possible(clash), `seed ${seed}: the named sentences clash`).toBe(false);
      for (const c of clash) expect(possible(clash.filter((o) => o !== c)), `seed ${seed}: none is spare`).toBe(true);
    }
    expect(Math.min(seen.consistent, seen.contradictory)).toBeGreaterThan(100);
  });
});
