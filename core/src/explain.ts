/** Proof steps in English. */
import type { CompiledGrid, Grid, Who } from "./grid";
import type { VarId } from "./model";
import type { Fact, ProofStep } from "./proof";

const listOf = (items: readonly string[], word: "and" | "or"): string =>
  items.length < 2 ? items.join("") : `${items.slice(0, -1).join(", ")} ${word} ${items.at(-1)}`;
const capital = (text: string) => text[0].toUpperCase() + text.slice(1);

/** One step, as "Because ..., clue 2 means that ...". `left` is the board before it: the values left for each variable. */
export function explainStep(step: ProofStep, grid: Grid, compiled: CompiledGrid, left: readonly (readonly number[])[]): string {
  const { labels, helpers, origins, puzzle } = compiled;
  const subject = new Map<VarId, { who: Who; category: string }>();
  for (const c of grid.categories)
    for (const m of grid.minerals) subject.set(compiled.variable(m.id, c.name), { who: { mineral: m.id }, category: c.name });
  for (const h of helpers) subject.set(h.var, { who: { category: h.source, value: h.value }, category: h.target });

  const owned = (v: VarId) => {
    const { who, category } = subject.get(v)!;
    if ("mineral" in who) return `${grid.minerals.find((m) => m.id === who.mineral)!.name.toLowerCase()}'s ${category}`;
    return `the ${category} of the one with ${who.category} ${who.value}`;
  };
  const label = (v: VarId, value: number) => labels[subject.get(v)!.category][value];
  /** "quartz's drawer is 3" if that is all these facts leave, and otherwise "quartz's drawer is not 1 or 2". */
  const say = (facts: readonly Fact[], leaves: (v: VarId, gone: number[]) => number[]): string[] =>
    [...new Set(facts.map((f) => f.var))].map((v) => {
      const gone = facts.filter((f) => f.var === v).map((f) => f.value);
      const rest = leaves(v, gone);
      if (rest.length === 1) return `${owned(v)} is ${label(v, rest[0])}`;
      return `${owned(v)} is not ${listOf(gone.map((x) => label(v, x)), "or")}`;
    });

  const given = say(step.premises, (v, gone) => puzzle.variables[v].domain.filter((x) => !gone.includes(x)));
  const shown = say(step.removes, (v, gone) => left[v].filter((x) => !gone.includes(x)));
  const origin = origins[step.constraint];
  const result = listOf(shown, "and");
  const reasons = listOf(given, "and");
  if (origin.kind === "clue") return `${capital(`${given.length ? `because ${reasons}, ` : ""}clue ${origin.clue + 1} means that ${result}`)}.`;
  // Tying a mineral to "the one with drawer 4" needs no rule of its own: the facts say they are the same, or not.
  if (origin.kind === "helper") return `Because ${reasons}, ${result}.`;
  const rule = step.rule === "hidden-single" ? `some mineral must take each ${origin.category}` : `no two minerals share a ${origin.category}`;
  return `Because ${reasons}, and ${rule}, ${result}.`;
}

/** Every step of a proof, in order. `left` is the board it starts from. */
export function explainProof(steps: readonly ProofStep[], grid: Grid, compiled: CompiledGrid, left: readonly (readonly number[])[]): string[] {
  let board = left.map((values) => [...values]);
  return steps.map((step) => {
    const text = explainStep(step, grid, compiled, board);
    board = board.map((values, v) => values.filter((x) => !step.removes.some((f) => f.var === v && f.value === x)));
    return text;
  });
}
