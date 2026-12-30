/**
 * The grammar: one sentence to every clue it could mean.
 *
 * Written by hand as small parsers. Each takes a place in the sentence and returns every way it can match from
 * there, so a sentence with two meanings comes back with two readings and nothing is guessed.
 */
import { compileGrid, type Clue, type SimpleClue, type Who } from "../grid";
import { tokenize, type CategoryTerms, type Term, type Vocabulary } from "./vocabulary";

/** One meaning of a sentence. All of its clues hold. */
export type Reading = Clue[];

export type Parsed =
  /** One reading, or several if the sentence is ambiguous. Never none. */
  | { ok: true; readings: Reading[] }
  | { ok: false; reason: string };

type P<T> = (at: number) => [T, number][];
/** A meaning that English can say and a clue cannot. */
interface Cannot { cannot: string }
type Part = SimpleClue | Cannot;
type Meaning = Clue[] | Cannot;
/** What is said of a subject, before the subject is known. `bare` is a value whose category was not named. */
interface Said { of: (who: Who) => Part; value?: { category: CategoryTerms; bare: boolean; words: string[] } }

const NOUNS = ["one", "mineral", "stone", "rock", "sample"];
const COUNTS = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve"];
export const countWord = (n: number): string => COUNTS[n] ?? String(n);

function whoKey(w: Who): string {
  return JSON.stringify("mineral" in w ? [w.mineral] : [w.category, w.value]);
}
/** The same for two clues that say the same thing in a different order, such as "a before b" and "b after a". */
function clueKey(c: Clue): string {
  switch (c.kind) {
    case "either": return JSON.stringify(["either", ...[clueKey(c.left), clueKey(c.right)].sort()]);
    case "is":
    case "isNot": return JSON.stringify([c.kind, ...[whoKey(c.who), whoKey({ category: c.category, value: c.value })].sort()]);
    case "less": return JSON.stringify(["less", c.category, whoKey(c.a), whoKey(c.b)]);
    case "greater": return JSON.stringify(["less", c.category, whoKey(c.b), whoKey(c.a)]);
    case "nextTo": return JSON.stringify(["nextTo", c.category, ...[whoKey(c.a), whoKey(c.b)].sort()]);
    case "places": {
      const [a, b] = c.places < 0 ? [c.b, c.a] : [c.a, c.b];
      return JSON.stringify(["places", c.category, whoKey(a), whoKey(b), Math.abs(c.places)]);
    }
  }
}
const readingKey = (r: Reading): string => [...new Set(r.map(clueKey))].sort().join();

function negate(p: Part): Part {
  if ("cannot" in p) return p;
  if (p.kind === "is") return { ...p, kind: "isNot" };
  if (p.kind === "isNot") return { ...p, kind: "is" };
  return { cannot: 'a clue can say that something does not have a value, but not that a comparison or a position is false' };
}
const both = (...parts: Part[]): Meaning => parts.find((p): p is Cannot => "cannot" in p) ?? (parts as SimpleClue[]);
function either(left: Part, right: Part): Meaning {
  if ("cannot" in left) return left;
  if ("cannot" in right) return right;
  return [{ kind: "either", left, right }];
}

/** Every meaning of one sentence, which should come without its full stop. */
export function parseSentence(text: string, vocab: Vocabulary): Parsed {
  const tokens = tokenize(text);
  if (tokens.length === 0) return { ok: false, reason: "the sentence is empty" };
  // The furthest place any parser got stuck, and what it wanted there, for the message when nothing matches.
  let stuck = 0;
  let wanted = new Set<string>();

  // ---- Building blocks ----
  const words = (list: readonly string[], want: string): P<null> => (at) => {
    for (let i = 0; i < list.length; i++) {
      if (tokens[at + i]?.word === list[i]) continue;
      if (at + i > stuck) [stuck, wanted] = [at + i, new Set()];
      if (at + i === stuck) wanted.add(i === 0 ? want : `"${list[i]}"`);
      return [];
    }
    return [[null, at + list.length]];
  };
  const any = <T>(...options: P<T>[]): P<T> => (at) => options.flatMap((p) => p(at));
  const then = <T, U>(p: P<T>, next: (value: T) => P<U>): P<U> => (at) => p(at).flatMap(([value, to]) => next(value)(to));
  const give = <T>(value: T): P<T> => (at) => [[value, at]];
  const none: P<never> = () => [];
  /** Remembers what was found at each place, since many rules start by reading the same words. */
  const once = <T>(p: P<T>): P<T> => {
    const found = new Map<number, [T, number][]>();
    return (at) => found.get(at) ?? found.set(at, p(at)).get(at)!;
  };
  const say = (...phrases: string[]): P<null> => any(...phrases.map((s) => words(s.split(" "), `"${s}"`)));
  const maybe = (p: P<null>): P<null> => any(p, give(null));
  const after = <T>(first: P<null>, p: P<T>): P<T> => then(first, () => p);
  const before = <T>(p: P<T>, last: P<null>): P<T> => then(p, (value) => then(last, () => give(value)));
  const oneOf = <T extends Term>(terms: readonly T[], want: string): P<T> =>
    any(...terms.map((t) => then(words(t.words, want), () => give(t))));

  // ---- Values: "red", "hardness 7", "7-hardness" ----
  interface Value { category: CategoryTerms; value: Term; bare: boolean }
  const inEach = <T>(use: (c: CategoryTerms) => boolean, p: (c: CategoryTerms) => P<T>): P<T> => any(...vocab.terms.filter(use).map(p));
  const valueOf = (category: CategoryTerms, bare = false): P<Value> =>
    then(oneOf(category.values, `a ${category.text}`), (value) => give({ category, value, bare }));
  const name = (c: CategoryTerms) => words(c.words, `"${c.text}"`);
  const bareValue = once(inEach((c) => c.wording.style !== "owner", (c) => valueOf(c, true)));
  const namedValue = once(inEach(() => true, (c) => any(after(name(c), after(maybe(say("of")), valueOf(c))), before(valueOf(c), name(c)))));
  const inPlace = inEach((c) => c.wording.style === "place", (c) => after(say("in"), after(name(c), valueOf(c))));
  const ofOwner = inEach((c) => c.wording.style === "owner", (c) => valueOf(c));
  const have = after(maybe(say("a", "an")), namedValue);

  // ---- Who: "the quartz", "the red one", "the one in drawer 3", "Ann's mineral" ----
  const noun = say(...NOUNS);
  const mineral: P<Who> = then(oneOf(vocab.mineralTerms, "a mineral"), (m) => give({ mineral: m.id }));
  const described: P<Value> = any(
    after(say("the"), before(any(bareValue, namedValue), noun)),
    after(maybe(say("the")), after(noun, any(
      inPlace,
      after(say("with", "that has", "which has"), have),
      after(say("that is", "which is"), any(inPlace, bareValue, namedValue)),
      after(say("belonging to", "owned by", "that belongs to", "which belongs to"), ofOwner),
      after(say("whose"), inEach(() => true, (c) => after(name(c), after(say("is"), valueOf(c))))),
    ))),
    before(ofOwner, after(say("'s"), maybe(noun))),
  );
  const who: P<Who> = once(any(
    after(maybe(say("the")), mineral),
    then(described, ({ category, value }) => give({ category: category.text, value: value.text })),
  ));

  // ---- What is said of them: "red", "next to the talc in drawer order", "two places before the calcite" ----
  const isValue = (v: Value): Said => ({
    of: (w) => ({ kind: "is", who: w, category: v.category.text, value: v.value.text }),
    value: { category: v.category, bare: v.bare, words: v.value.words },
  });
  /** "is the red one", "is the quartz" */
  const isWho: P<Said> = then(who, (other) => give({
    of: (w): Part => {
      if ("category" in other) return { kind: "is", who: w, ...other };
      if ("category" in w) return { kind: "is", who: other, ...w };
      return { cannot: "it says that one mineral is another" };
    },
    ...("category" in other && { value: { category: vocab.terms.find((c) => c.text === other.category)!, bare: false, words: [] } }),
  }));

  /** The category of a position. If it is not named, any ordered one will do, but "sits" and "lies" mean a place. */
  const order = (place: boolean): P<string> => {
    const ordered = vocab.terms.filter((c) => c.ordered);
    const places = place ? ordered.filter((c) => c.wording.style === "place") : [];
    return any(
      inEach(() => true, (c) => then(any(after(say("in"), before(name(c), maybe(say("order")))), after(say("by", "in order of"), name(c))), () => give(c.text))),
      ...(places.length ? places : ordered).map((c) => give(c.text)),
    );
  };
  const count: P<number> = (at) => {
    const word = tokens[at]?.word ?? "";
    const n = /^\d+$/.test(word) ? Number(word) : COUNTS.indexOf(word);
    return n < 0 ? [] : [[n, at + 1]];
  };
  /** 1 for before, -1 for after: the sign of `places` in a clue. */
  const direction: P<1 | -1> = any(after(say("before"), give(1 as const)), after(say("after"), give(-1 as const)));
  /** "Next to", "two drawers before", "harder than": what comes before the other mineral, and the category after it. */
  interface Relation { of: (a: Who, b: Who, category: string) => Part; order: P<string> }
  const position = (place: boolean): P<Relation> => {
    const inOrder = (of: Relation["of"]): P<Relation> => give({ of, order: order(place) });
    const steps = (n: number): Relation["of"] => (a, b, category) => ({ kind: "places", category, a, b, places: n });
    return any(
      after(maybe(say("immediately", "directly", "right")), after(say("next to", "beside", "adjacent to"),
        inOrder((a, b, category) => ({ kind: "nextTo", category, a, b })))),
      after(maybe(say("somewhere")), then(direction, (d) => inOrder((a, b, category) => ({ kind: d > 0 ? "less" : "greater", category, a, b })))),
      after(say("immediately", "directly", "right", "just"), then(direction, (d) => inOrder(steps(d)))),
      after(maybe(say("exactly")), then(count, (n) => any(
        after(say("place", "places", "position", "positions"), then(direction, (d) => inOrder(steps(d * n)))),
        inEach((c) => c.ordered && c.wording.style === "place", (c) =>
          after(any(name(c), words([...c.words.slice(0, -1), `${c.words.at(-1)}s`], `"${c.text}s"`)), then(direction, (d) =>
            give<Relation>({ of: steps(d * n), order: give(c.text) })))),
      ))),
    );
  };
  const compared: P<Relation> = inEach((c) => c.ordered && !!c.wording.than, (c) => {
    const { more, less } = c.wording.than!;
    const than = any(after(say(`${more} than`), give("greater" as const)), after(say(`${less} than`), give("less" as const)));
    const cannot = `a clue can count places in ${c.text} order, but not amounts of ${c.text}`;
    return any<Relation>(
      then(than, (kind) => give<Relation>({ of: (a, b, category) => ({ kind, category, a, b }), order: give(c.text) })),
      after(maybe(say("exactly")), then(count, () => then(than, () => give<Relation>({ of: () => ({ cannot }), order: give(c.text) })))),
    );
  });
  const higher: P<Relation> = after(maybe(say("a")), then(any(after(say("higher"), give("greater" as const)), after(say("lower"), give("less" as const))), (kind) =>
    inEach(() => true, (c) => after(name(c), after(say("than"),
      give<Relation>({ of: (a, b, category) => ({ kind, category, a, b }), order: give(c.text) }))))));
  const between: P<Said> = after(say("between"), then(who, () => after(say("and"), then(who, () => then(order(false), () =>
    give<Said>({ of: () => ({ cannot: 'a clue cannot say "between": give each side its own sentence' }) }))))));

  // ---- Verbs, each with what may follow it ----
  interface Verb {
    yes: P<null>;
    no: P<null>;
    is: P<Said>;
    /** What may follow "or" or "and" after an `is`, if it is more than `is`. */
    orIs?: P<Said>;
    relation: P<Relation>;
  }
  const values = (p: P<Value>): P<Said> => then(p, (v) => give(isValue(v)));
  const verbs: Verb[] = [
    {
      yes: say("is"), no: say("is not"), relation: any(position(false), compared),
      is: any(values(any(inPlace, bareValue, namedValue, after(say("of"), namedValue), after(say("owned by"), ofOwner))), isWho, between),
    },
    { yes: say("sits", "lies", "is kept"), no: say("does not sit", "does not lie", "is not kept"), is: any(values(inPlace), between), relation: position(true) },
    { yes: say("comes"), no: say("does not come"), is: between, relation: position(false) },
    { yes: say("belongs to"), no: say("does not belong to"), is: values(ofOwner), relation: none },
    { yes: say("has"), no: say("does not have"), is: values(have), orIs: values(any(have, bareValue)), relation: higher },
  ];
  const related = (v: Verb): P<Said> =>
    then(v.relation, (r) => then(who, (b) => then(r.order, (category) => give<Said>({ of: (a) => r.of(a, b, category) }))));
  // "In drawer 2 or 3": a second value with no category takes the first one's, if it can.
  const agrees = (a: Said, b: Said): boolean =>
    !a.value || !b.value?.bare || a.value.category === b.value.category
    || !a.value.category.values.some((v) => v.words.join(" ") === b.value!.words.join(" "));
  /**
   * The two sides of an "or" or "and" that share a verb. A relation is only joined to another relation: in "next to
   * the one in drawer 3 or 4", the 4 is not about the subject.
   */
  const sidesOf = (v: Verb, joint: P<null>): P<[Said, Said]> => {
    const second = (a: Said, p: P<Said>) => after(joint, then(p, (b) => (agrees(a, b) ? give<[Said, Said]>([a, b]) : none)));
    return any(
      then(v.is, (a) => second(a, any(v.orIs ?? v.is, related(v)))),
      then(related(v), (a) => second(a, related(v))),
      // "Harder than the talc or the red one"
      then(v.relation, (r) => then(who, (b1) => after(joint, then(who, (b2) => then(r.order, (category) =>
        give<[Said, Said]>([{ of: (a) => r.of(a, b1, category) }, { of: (a) => r.of(a, b2, category) }])))))),
    );
  };

  type Predicate = (who: Who) => Part;
  const predicate: P<Predicate> = once(any(...verbs.flatMap((v) => [
    after(v.yes, then(any(v.is, related(v)), (s) => give<Predicate>(s.of))),
    after(v.no, then(any(v.is, related(v)), (s) => give<Predicate>((w) => negate(s.of(w))))),
  ])));
  // In "next to the one that is red and is in drawer 2", the second half could be about either of them.
  const firstPredicate: P<Predicate> = (at) => predicate(at).map(([p, to]) =>
    tokens.slice(at, to).some((t) => ["that", "which", "whose"].includes(t.word))
      ? [() => ({ cannot: "it is not clear who the second half is about: name them again" }), to]
      : [p, to]);

  const and = say("and", "but");
  /** An or is inclusive. "But not both" adds that one side is false. */
  const orElse = (left: Part, right: Part): P<Meaning> => any(
    give(either(left, right)),
    after(say("but not both"), give(((): Meaning => {
      const [one, notBoth] = [either(left, right), either(negate(left), negate(right))];
      return "cannot" in one ? one : "cannot" in notBoth ? notBoth : [...one, ...notBoth];
    })())),
  );

  const clause: P<Part> = once(any(
    then(who, (w) => then(predicate, (p) => give(p(w)))),
    // "The quartz's hardness is 7", "the hardness of the quartz is 7"
    inEach<Part>(() => true, (c) => then(
      any(before(who, after(say("'s"), name(c))), after(maybe(say("the")), after(name(c), after(say("of"), who)))),
      (w) => any(
        after(say("is"), then(valueOf(c), (v) => give(isValue(v).of(w)))),
        after(say("is not"), then(valueOf(c), (v) => give(negate(isValue(v).of(w))))),
      ),
    )),
    // "The quartz and the talc are next to each other"
    then(who, (a) => after(say("and"), then(who, (b) => after(say("are next to each other", "are side by side"),
      then(order(false), (category) => give<Part>({ kind: "nextTo", category, a, b })))))),
  ));

  /** Two things said of one subject after a single verb: "is not red or in drawer 2". */
  const shared = (w: Who): P<Meaning> => any(...verbs.flatMap((v) => {
    const pair = (joint: P<null>, make: (a: Part, b: Part) => P<Meaning>) => then(sidesOf(v, joint), ([a, b]) => make(a.of(w), b.of(w)));
    const neither = (a: Part, b: Part) => give(both(negate(a), negate(b)));
    const joinNot = (joint: P<null>) => after(joint, say("not"));
    return [
      after(v.yes, after(maybe(say("either")), pair(say("or"), orElse))),
      after(v.yes, after(maybe(say("both")), pair(and, (a, b) => give(both(a, b))))),
      after(v.yes, pair(joinNot(say("or")), (a, b) => give(either(a, negate(b))))),
      after(v.yes, pair(joinNot(and), (a, b) => give(both(a, negate(b))))),
      after(v.yes, after(say("neither"), pair(say("nor"), neither))),
      after(v.no, after(say("either"), pair(say("or"), neither))),
      after(v.no, pair(joinNot(say("or")), (a, b) => give(either(negate(a), negate(b))))),
      after(v.no, pair(joinNot(and), neither)),
      after(v.no, pair(say("but"), (a, b) => give(both(negate(a), b)))),
      // How far does the "not" reach? "Not red or blue" can only sensibly mean neither, but
      // "not red or in drawer 2" could also mean "either not red, or in drawer 2".
      after(v.no, pair(say("or"), (a, b) => {
        const oneCategory = "category" in a && "category" in b && a.kind === "is" && b.kind === "is" && a.category === b.category;
        return oneCategory ? neither(a, b) : any(neither(a, b), give(either(negate(a), b)));
      })),
      after(v.no, pair(say("and"), (a, b) => any(neither(a, b), give(both(negate(a), b)), give(either(negate(a), negate(b)))))),
    ];
  }));

  const sentence: P<Meaning> = any(
    then(clause, (c) => give(both(c))),
    after(maybe(say("either")), then(clause, (a) => after(say("or"), then(clause, (b) => orElse(a, b))))),
    then(clause, (a) => after(and, then(clause, (b) => give(both(a, b))))),
    then(who, (w) => any(
      shared(w),
      after(maybe(say("either")), then(firstPredicate, (a) => after(say("or"), then(predicate, (b) => orElse(a(w), b(w)))))),
      then(firstPredicate, (a) => after(and, then(predicate, (b) => give(both(a(w), b(w)))))),
    )),
    after(maybe(say("either")), then(who, (a) => after(say("or"), then(who, (b) => then(predicate, (p) => orElse(p(a), p(b))))))),
    after(say("neither"), then(who, (a) => after(say("nor"), then(who, (b) => then(predicate, (p) => give(both(negate(p(a)), negate(p(b))))))))),
  );

  // ---- Keep the meanings that make sense, once each ----
  const readings = new Map<string, Reading>();
  const problems = new Set<string>();
  for (const [meaning, end] of sentence(0)) {
    if (end < tokens.length) {
      if (end > stuck) [stuck, wanted] = [end, new Set()];
      if (end === stuck) wanted.add("the end of the sentence");
      continue;
    }
    if ("cannot" in meaning) {
      problems.add(meaning.cannot);
      continue;
    }
    try {
      compileGrid({ minerals: vocab.minerals, categories: vocab.categories, clues: meaning });
    } catch (e) {
      problems.add((e as Error).message.replace(/^clue \d+: /, ""));
      continue;
    }
    const key = readingKey(meaning);
    if (!readings.has(key)) readings.set(key, meaning);
  }
  if (readings.size) return { ok: true, readings: [...readings.values()] };
  if (problems.size) return { ok: false, reason: [...problems].join("; or ") };

  const joints = tokens.filter((t) => t.word === "or" || t.word === "and").length;
  if (joints > 1) return { ok: false, reason: 'a sentence can join two things with one "and" or "or", not more' };
  const list = [...wanted];
  const expected = list.length > 6 ? `${list.slice(0, 6).join(", ")} or something else` : list.join(" or ");
  const found = stuck < tokens.length ? `"${text.slice(tokens[stuck].start, tokens[stuck].end)}"` : "the end of the sentence";
  const where = stuck > 0 ? ` after "${text.slice(tokens[0].start, tokens[stuck - 1].end)}"` : "";
  return { ok: false, reason: `did not understand ${found}${where}: expected ${expected}` };
}
