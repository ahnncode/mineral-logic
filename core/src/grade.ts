/** Grades a grid by the proof of its answer: how deep it has to go, and which rules it cannot do without. */
import { compileGrid, type CompiledGrid, type Grid } from "./grid";
import type { VarId } from "./model";
import { propagate, RULES, type Rule } from "./propagate";
import { shallowestProof, type Proof } from "./proof";

export interface Grade {
  /**
   * The difficulty: the longest chain of steps, each resting on the one before, that the answer cannot be
   * reached without. It does not depend on the order anyone works in.
   */
  depth: number;
  /** The rules the puzzle cannot be solved without: switch off any one of them and the solver stalls. */
  needs: Rule[];
  /** The puzzle can be solved with this rule and the simpler ones before it in `RULES`, and not with fewer. */
  hardestRule: Rule;
  /** Proves the whole answer from an empty grid, with a chain of `depth` steps. */
  proof: Proof;
}

/** The variables a solver has to settle: one for each mineral in each category, and no helpers. */
export const cellsOf = (g: Grid, compiled: CompiledGrid): VarId[] =>
  g.minerals.flatMap((m) => g.categories.map((c) => compiled.variable(m.id, c.name)));

/** Null if the rules cannot reach a single answer. */
export function gradeGrid(g: Grid): Grade | null {
  const compiled = compileGrid(g);
  const solves = (rules: readonly Rule[]) => propagate(compiled.puzzle, { rules }).verdict.status === "solved";
  if (!solves(RULES)) return null;
  const proof = shallowestProof(compiled.puzzle, cellsOf(g, compiled))!;
  return {
    depth: Math.max(...proof.steps.map((s) => s.depth)),
    needs: RULES.filter((rule) => !solves(RULES.filter((r) => r !== rule))),
    hardestRule: RULES.find((_, i) => solves(RULES.slice(0, i + 1)))!,
    proof,
  };
}
