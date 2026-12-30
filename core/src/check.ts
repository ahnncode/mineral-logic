/**
 * The proof checker. It judges a proof with the reference solver, and shares no code with the rules that wrote it.
 *
 * A step is sound if its one constraint, together with the facts it cites and nothing else, leaves no way for
 * the value it crosses out. It must cite only facts that were on the board or were proved by an earlier step.
 * This does not judge whether the rule's name fits, or whether a shorter proof exists. The tests do that.
 */
import type { Constraint, Puzzle, VarId } from "./model";
import type { Fact, Proof } from "./proof";
import { countSolutions } from "./reference";

const mentions = (c: Constraint): VarId[] => {
  if (c.kind === "allDifferent") return [...c.vars];
  return (c.kind === "either" ? [c.left, c.right] : [c]).flatMap((a) => ("b" in a ? [a.a, a.b] : [a.a]));
};
const keyOf = (f: Fact) => `${f.var}=${f.value}`;

/** Every fault in a proof, in words. Empty when it holds. `known` is what was crossed out before it starts. */
export function faultsIn(p: Puzzle, known: readonly Fact[], proof: Proof): string[] {
  const faults: string[] = [];
  /** How deep each fact is. Those on the board are at 0. */
  const proved = new Map(known.map((f) => [keyOf(f), 0]));

  proof.steps.forEach((step, i) => {
    const say = (what: string) => faults.push(`step ${i + 1} ${what}`);
    const c = p.constraints[step.constraint];
    if (!c) return say(`uses constraint ${step.constraint}, which does not exist`);
    const vars = new Set(mentions(c));
    const cited = new Set(step.premises.map(keyOf));
    for (const key of cited) if (!proved.has(key)) say(`relies on ${key}, which is not known yet`);
    const depth = 1 + Math.max(0, ...[...cited].map((key) => proved.get(key) ?? 0));
    if (step.depth !== depth) say(`says its depth is ${step.depth}, not ${depth}`);
    if (step.removes.length === 0) say("proves nothing");
    for (const fact of step.removes) {
      if (!p.variables[fact.var]?.domain.includes(fact.value)) say(`crosses out ${keyOf(fact)}, which was never possible`);
      const variables = p.variables.map(({ name, domain }, v) => {
        if (v === fact.var) return { name, domain: [fact.value] };
        return { name, domain: vars.has(v) ? domain.filter((value) => !cited.has(keyOf({ var: v, value }))) : [0] };
      });
      if (!vars.has(fact.var) || countSolutions({ variables, constraints: [c] }, { solutionLimit: 1 }).count > 0)
        say(`does not show that ${keyOf(fact)} is impossible`);
    }
    // Added last, so that a step cannot rely on itself.
    for (const fact of step.removes) if (!proved.has(keyOf(fact))) proved.set(keyOf(fact), depth);
  });

  for (const { var: v, value } of proof.settles) {
    const left = p.variables[v].domain.filter((x) => !proved.has(keyOf({ var: v, value: x })));
    if (left.length !== 1 || left[0] !== value) faults.push(`variable ${v} is not settled on ${value}: ${left.join(", ") || "nothing"} left`);
  }
  return faults;
}
