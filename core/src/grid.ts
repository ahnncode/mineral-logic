/**
 * The logic-grid front end: N categories by M minerals, with clues, turned into a constraint puzzle.
 *
 * Each mineral has one variable per category, holding the position of its value in that category's list.
 * No two minerals share a value, so each category is one all-different.
 */
import type { Atomic, Constraint, Puzzle, Variable, VarId } from "./model";
import type { Mineral } from "./minerals";

export type Property = Exclude<keyof Mineral, "id" | "name">;

/** A category is data. In an ordered one the values run from lowest to highest, and position clues are allowed. */
export type Category =
  /** Values read from the minerals. Refused if two of the chosen minerals tie. */
  | { from: "property"; name: string; property: Property; ordered: boolean }
  /** Made-up values, one for each mineral, in the order given. */
  | { from: "list"; name: string; values: readonly string[]; ordered: boolean };

export const HARDNESS: Category = { from: "property", name: "hardness", property: "hardness", ordered: true };

/** A made-up position in a cabinet: drawer 1 to drawer `count`. */
export const drawers = (count: number): Category => ({
  from: "list",
  name: "drawer",
  values: Array.from({ length: count }, (_, i) => String(i + 1)),
  ordered: true,
});

/** Someone a clue talks about: a mineral by its id, or "the one whose <category> is <value>". */
export type Who = { mineral: string } | { category: string; value: string };

export type SimpleClue =
  /** "The quartz is, or is not, in drawer 3." */
  | { kind: "is" | "isNot"; who: Who; category: string; value: string }
  /** "`a` comes somewhere before, or after, `b` in this category." */
  | { kind: "less" | "greater"; category: string; a: Who; b: Who }
  /** "`a` and `b` are side by side", in either order. */
  | { kind: "nextTo"; category: string; a: Who; b: Who }
  /** "`b` is exactly `places` after `a`." Negative means before. */
  | { kind: "places"; category: string; a: Who; b: Who; places: number };

/** An either-or is inclusive: at least one side is true. */
export type Clue = SimpleClue | { kind: "either"; left: SimpleClue; right: SimpleClue };

export interface Grid {
  minerals: readonly Mineral[];
  categories: readonly Category[];
  clues: readonly Clue[];
}

/** Why a constraint is in the puzzle, so that an explanation can point back at the clue. */
export type Origin =
  /** No two minerals share a value of this category. */
  | { kind: "category"; category: string }
  /** Ties a helper variable, such as "the drawer of the one whose hardness is 7", to the grid. */
  | { kind: "helper"; var: VarId }
  | { kind: "clue"; clue: number };

/** A helper variable: the place in category `target` of the one whose `source` is `value`. */
export interface HelperVariable {
  var: VarId;
  source: string;
  value: string;
  target: string;
}

export interface CompiledGrid {
  puzzle: Puzzle;
  /** One for each constraint of the puzzle. */
  origins: Origin[];
  /** The variables that stand for no mineral. Only those that some clue mentions are made. */
  helpers: HelperVariable[];
  /** The labels of each category, in position order. */
  labels: Record<string, string[]>;
  /** The variable for a mineral's place in a category. */
  variable(mineralId: string, category: string): VarId;
  /** Turns a solution back into labels: mineral id, then category name. */
  read(values: readonly number[]): Record<string, Record<string, string>>;
}

function labelsOf(c: Category, minerals: readonly Mineral[]): string[] {
  if (c.from === "list") {
    if (c.values.length !== minerals.length)
      throw new Error(`category "${c.name}" has ${c.values.length} values for ${minerals.length} minerals`);
    if (new Set(c.values).size !== c.values.length) throw new Error(`category "${c.name}" lists a value twice`);
    return [...c.values];
  }
  const holder = new Map<string | number, Mineral>();
  for (const m of minerals) {
    const value = m[c.property];
    const other = holder.get(value);
    if (other) throw new Error(`category "${c.name}" cannot tell ${other.name} from ${m.name}: both are ${value}`);
    holder.set(value, m);
  }
  const values = [...holder.keys()];
  if (values.every((v) => typeof v === "number")) return values.sort((a, b) => a - b).map(String);
  if (c.ordered) throw new Error(`category "${c.name}" cannot be ordered: ${c.property} is not a number`);
  // Sorted, so that the list does not give away which mineral is which.
  return values.map(String).sort();
}

export function compileGrid({ minerals, categories, clues }: Grid): CompiledGrid {
  if (minerals.length === 0 || categories.length === 0) throw new Error("a grid needs at least one mineral and one category");
  if (new Set(minerals.map((m) => m.id)).size !== minerals.length) throw new Error("a mineral is listed twice");
  if (new Set(categories.map((c) => c.name)).size !== categories.length) throw new Error("two categories share a name");
  const labels = categories.map((c) => labelsOf(c, minerals));

  const categoryAt = (name: string): number => {
    const i = categories.findIndex((c) => c.name === name);
    if (i < 0) throw new Error(`there is no category "${name}"`);
    return i;
  };
  const mineralAt = (id: string): number => {
    const i = minerals.findIndex((m) => m.id === id);
    if (i < 0) throw new Error(`mineral "${id}" is not in this grid`);
    return i;
  };
  const valueAt = (category: number, value: string): number => {
    const i = labels[category].indexOf(value);
    if (i < 0) throw new Error(`category "${categories[category].name}" has no value "${value}"`);
    return i;
  };

  // A helper variable stands for "the <target> of the one whose <source> is <value>". It is what lets a clue
  // about two unnamed minerals be a single small constraint, and so be one side of an either-or.
  interface Helper { source: number; value: number; target: number }
  const helpers = new Map<string, Helper>();
  const keyOf = (h: Helper) => `${h.source}/${h.value}/${h.target}`;
  const helperFor = (who: Who, target: number): Helper | null => {
    if ("mineral" in who) {
      mineralAt(who.mineral); // refuses a mineral that is not in the grid
      return null;
    }
    const source = categoryAt(who.category);
    return { source, value: valueAt(source, who.value), target };
  };
  const sameWho = (a: Who, b: Who) =>
    "mineral" in a ? "mineral" in b && a.mineral === b.mineral : "category" in b && a.category === b.category && a.value === b.value;

  function checkClue(c: SimpleClue) {
    const target = categoryAt(c.category);
    const people = "who" in c ? [c.who] : [c.a, c.b];
    if ("who" in c) {
      valueAt(target, c.value);
      if ("category" in c.who && c.who.category === c.category) throw new Error(`the clue relates "${c.category}" to itself`);
    } else {
      if (!categories[target].ordered) throw new Error(`category "${c.category}" is not ordered, so it has no "${c.kind}" clues`);
      if (sameWho(c.a, c.b)) throw new Error(`the "${c.kind}" clue compares something with itself`);
      if (c.kind === "places" && (!Number.isInteger(c.places) || c.places === 0))
        throw new Error(`the "places" clue needs a whole number other than 0`);
    }
    for (const who of people) {
      const h = helperFor(who, target);
      if (h) helpers.set(keyOf(h), h);
    }
  }
  clues.forEach((clue, i) => {
    try {
      if (clue.kind === "either") [clue.left, clue.right].forEach(checkClue);
      else checkClue(clue);
    } catch (e) {
      throw new Error(`clue ${i + 1}: ${(e as Error).message}`);
    }
  });

  // A helper is placed straight after the categories it depends on, so the reference solver, which takes
  // variables in order, meets it as soon as its value is settled.
  const variables: Variable[] = [];
  const cell: VarId[][] = [];
  const helperVar = new Map<string, VarId>();
  const positions = minerals.map((_, i) => i);
  categories.forEach((category, k) => {
    cell.push(minerals.map((m) => variables.push({ name: `${category.name} of ${m.name}`, domain: positions }) - 1));
    for (const [key, h] of helpers) {
      if (Math.max(h.source, h.target) !== k) continue;
      const name = `${categories[h.target].name} of the one whose ${categories[h.source].name} is ${labels[h.source][h.value]}`;
      helperVar.set(key, variables.push({ name, domain: h.source === h.target ? [h.value] : positions }) - 1);
    }
  });

  const constraints: Constraint[] = [];
  const origins: Origin[] = [];
  const add = (c: Constraint, origin: Origin) => {
    constraints.push(c);
    origins.push(origin);
  };

  categories.forEach((c, k) => add({ kind: "allDifferent", vars: cell[k] }, { kind: "category", category: c.name }));
  for (const [key, h] of helpers) {
    if (h.source === h.target) continue;
    const helper = helperVar.get(key)!;
    // For every mineral: it has the source value exactly when its target value is the helper's.
    for (const i of positions) {
      const [source, target] = [cell[h.source][i], cell[h.target][i]];
      const origin: Origin = { kind: "helper", var: helper };
      add({ kind: "either", left: { kind: "neqConst", a: source, value: h.value }, right: { kind: "eq", a: target, b: helper } }, origin);
      add({ kind: "either", left: { kind: "eqConst", a: source, value: h.value }, right: { kind: "neq", a: target, b: helper } }, origin);
    }
  }

  const place = (who: Who, target: number): VarId =>
    "mineral" in who ? cell[target][mineralAt(who.mineral)] : helperVar.get(keyOf(helperFor(who, target)!))!;
  const atomic = (c: SimpleClue): Atomic => {
    const target = categoryAt(c.category);
    if ("who" in c)
      return { kind: c.kind === "is" ? "eqConst" : "neqConst", a: place(c.who, target), value: valueAt(target, c.value) };
    const [a, b] = [place(c.a, target), place(c.b, target)];
    switch (c.kind) {
      case "less": return { kind: "lt", a, b };
      case "greater": return { kind: "gt", a, b };
      case "nextTo": return { kind: "adjacent", a, b };
      case "places": return { kind: "offset", a, b, by: c.places };
    }
  };
  clues.forEach((c, clue) =>
    add(c.kind === "either" ? { kind: "either", left: atomic(c.left), right: atomic(c.right) } : atomic(c), { kind: "clue", clue }),
  );

  return {
    puzzle: { variables, constraints },
    origins,
    helpers: [...helpers].map(([key, h]) => ({
      var: helperVar.get(key)!,
      source: categories[h.source].name,
      value: labels[h.source][h.value],
      target: categories[h.target].name,
    })),
    labels: Object.fromEntries(categories.map((c, k) => [c.name, labels[k]])),
    variable: (mineralId, category) => cell[categoryAt(category)][mineralAt(mineralId)],
    read: (values) =>
      Object.fromEntries(
        minerals.map((m, i) => [m.id, Object.fromEntries(categories.map((c, k) => [c.name, labels[k][values[cell[k][i]]]]))]),
      ),
  };
}
