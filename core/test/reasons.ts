/**
 * Checks recorded reasons with the reference solver, one step at a time. Test-only: not the proof checker.
 *
 * A step is good if its one constraint, plus its premises and nothing else, already rules the value out.
 */
import type { Constraint, Puzzle, VarId } from "../src/model";
import type { InferenceId, Propagation } from "../src/propagate";
import { countSolutions } from "../src/reference";

function mentions(c: Constraint): VarId[] {
  if (c.kind === "allDifferent") return [...c.vars];
  const atoms = c.kind === "either" ? [c.left, c.right] : [c];
  return [...new Set(atoms.flatMap((a) => ("b" in a ? [a.a, a.b] : [a.a])))];
}

/** Can the constraint hold when the only values gone are those the premises removed? */
function possible(p: Puzzle, c: Constraint, { trace }: Propagation, premises: InferenceId[], assume?: { var: VarId; value: number }) {
  const used = new Set(mentions(c));
  const variables = p.variables.map(({ name, domain }, v) => {
    if (!used.has(v)) return { name, domain: [0] };
    if (assume?.var === v) return { name, domain: [assume.value] };
    const gone = new Set(premises.filter((id) => trace[id].removes.var === v).map((id) => trace[id].removes.value));
    return { name, domain: domain.filter((x) => !gone.has(x)) };
  });
  return countSolutions({ variables, constraints: [c] }, { solutionLimit: 1 }).count > 0;
}

/** Every fault found in the reasons, in words. Empty when they all hold up. */
export function faultyReasons(p: Puzzle, run: Propagation): string[] {
  const faults: string[] = [];
  const removed = new Set<string>();
  run.trace.forEach((step, i) => {
    const { var: v, value } = step.removes;
    const key = `${v}=${value}`;
    if (step.id !== i) faults.push(`step ${i} has id ${step.id}`);
    if (removed.has(key) || !p.variables[v].domain.includes(value)) faults.push(`step ${i} removes ${key}, which was not there`);
    removed.add(key);
    if (step.premises.some((id) => id >= i)) faults.push(`step ${i} relies on a later step`);
    else if (possible(p, p.constraints[step.constraint], run, step.premises, step.removes))
      faults.push(`step ${i} (${step.rule}) does not follow from its premises`);
    if ((step.rule === "either-both") !== (step.branches !== undefined)) faults.push(`step ${i} (${step.rule}) has branches wrong`);
    if (step.branches) {
      const c = p.constraints[step.constraint];
      if (c.kind !== "either") faults.push(`step ${i} has branches but no either-or`);
      else
        for (const side of ["left", "right"] as const)
          if (possible(p, c[side], run, step.branches[side], step.removes)) faults.push(`step ${i}: the ${side} branch does not follow`);
      const both = [...new Set([...step.branches.left, ...step.branches.right])].sort((a, b) => a - b);
      if (both.join() !== step.premises.join()) faults.push(`step ${i}: branches and premises differ`);
    }
  });
  if (run.verdict.status === "contradiction") {
    const { conflict } = run.verdict;
    if (conflict.kind === "no-value-left") {
      const values = conflict.premises.map((id) => run.trace[id].removes).filter((r) => r.var === conflict.var).map((r) => r.value);
      if (!p.variables[conflict.var].domain.every((x) => values.includes(x))) faults.push("the empty variable still has a value");
    } else if (possible(p, p.constraints[conflict.constraint], run, conflict.premises)) faults.push("the conflict does not follow");
  }
  p.variables.forEach((x, v) => {
    const expected = x.domain.filter((value) => !removed.has(`${v}=${value}`));
    if (expected.join() !== run.domains[v].join()) faults.push(`variable ${v}: the trace does not account for its domain`);
  });
  return faults;
}
