import { useMemo, useState } from "react";
import { KITS, describeResult, describeTest, labProblem, labTests, narrow, type Kit } from "../../core/src/lab";
import { MINERALS } from "../../core/src/minerals";
import { createSolver, type CandidateSet, type Strategy } from "../../core/src/strategy";

const has = (set: CandidateSet, c: number) => (set & (1 << c)) !== 0;
const countOf = (set: CandidateSet) => MINERALS.filter((_, c) => has(set, c)).length;
const plural = (n: number, thing: string) => `${n} ${thing}${n === 1 ? "" : "s"}`;
const sentence = (text: string) => text[0].toUpperCase() + text.slice(1);

/** Everything the page needs to know about one kit, worked out once. */
function prepare(kit: Kit) {
  const tests = labTests(kit.stones);
  const { problem, results } = labProblem(MINERALS, tests);
  const solver = createSolver(problem);
  const guarantee = solver.worst(solver.all);
  return { tests, problem, results, solver, guarantee, plan: solver.strategy(solver.all), claims: solver.lowerBound(solver.all).length };
}
type Lab = ReturnType<typeof prepare>;

const randomSample = () => Math.floor(Math.random() * MINERALS.length);

export function Lab({ pickSample = randomSample }: { pickSample?: () => number }) {
  const [kit, setKit] = useState(KITS[0]);
  const lab = useMemo(() => prepare(kit), [kit]);
  const [sample, setSample] = useState(pickSample);
  const [done, setDone] = useState<number[]>([]);
  const [answer, setAnswer] = useState<number | null>(null);
  const [crossOut, setCrossOut] = useState(true);
  const [hint, setHint] = useState<string | null>(null);

  const restart = (next: Kit) => {
    setKit(next);
    setSample(pickSample());
    setDone([]);
    setAnswer(null);
    setHint(null);
  };

  // sets[i] is what could still be the sample after i tests.
  const sets = done.reduce((all, test) => [...all, narrow(lab.problem, all.at(-1)!, test, sample)], [lab.solver.all]);
  const left = sets.at(-1)!;
  const over = answer !== null;
  const resultOf = (test: number) => describeResult(lab.tests[test], lab.results[test][lab.problem.outcomes[test][sample]]);

  const run = (test: number) => {
    setDone([...done, test]);
    setHint(null);
  };
  const showHint = () => {
    const best = lab.solver.bestTests(left);
    if (best.length === 0) return setHint("Only one mineral fits your results. Name it in the table.");
    const after = lab.solver.worst(left) - 1;
    const others = best.length === 1 ? "No other test promises that." : `${plural(best.length - 1, "other test")} would promise the same.`;
    setHint(`${describeTest(lab.tests[best[0]])}. After it, ${after === 0 ? "you will know the answer" : `${plural(after, "more test")} will always be enough`}. ${others}`);
  };

  const testButton = (test: number, label: string) => (
    <button type="button" disabled={over || done.includes(test)} aria-label={describeTest(lab.tests[test])} onClick={() => run(test)}>
      {done.includes(test) ? "Done" : label}
    </button>
  );

  return (
    <>
      <h1>Mineral lab</h1>
      <p>
        A mystery sample is one of the twenty minerals below. Test it, then name it. With this kit,{" "}
        <strong>{plural(lab.guarantee, "test")} are always enough if you choose well</strong>, and no plan can promise fewer.
      </p>

      <div className="controls">
        <label>
          Kit{" "}
          <select value={kit.id} onChange={(e) => restart(KITS.find((k) => k.id === e.target.value)!)}>
            {KITS.map((k) => <option key={k.id} value={k.id}>{k.name}</option>)}
          </select>
        </label>
        <button type="button" onClick={() => restart(kit)}>New sample</button>
      </div>

      <div className="bench">
        <section aria-labelledby="tests-heading">
          <h2 id="tests-heading">Tests</h2>
          <table>
            <thead>
              <tr><th scope="col">Tool</th><th scope="col">Hardness</th><th scope="col">Density</th></tr>
            </thead>
            <tbody>
              <tr><th scope="row">Streak plate</th><td colSpan={2}>{testButton(0, "Rub")}</td></tr>
              {kit.stones.map((id, i) => (
                <tr key={id}>
                  <th scope="row">{MINERALS.find((m) => m.id === id)!.name}</th>
                  <td>{testButton(1 + 2 * i, "Scratch")}</td>
                  <td>{testButton(2 + 2 * i, "Weigh")}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>

        <section aria-labelledby="notes-heading">
          <h2 id="notes-heading">Your results</h2>
          {done.length === 0 && <p>No tests yet.</p>}
          <ol aria-live="polite">
            {done.map((test, i) => (
              <li key={test}>
                {describeTest(lab.tests[test])}: {resultOf(test)}.
                {(crossOut || over) && <span className="count"> {countOf(sets[i])} → {countOf(sets[i + 1])} left</span>}
              </li>
            ))}
          </ol>
          {!over && <button type="button" onClick={showHint}>Suggest a test</button>}
          <p role="status">{!over && hint}</p>
          {over && <Verdict lab={lab} sample={sample} answer={answer} sets={sets} done={done} />}
        </section>
      </div>

      <section aria-labelledby="minerals-heading">
        <h2 id="minerals-heading">Which one is it?</h2>
        <label>
          <input type="checkbox" checked={crossOut} onChange={(e) => setCrossOut(e.target.checked)} /> Cross out minerals that no longer fit
        </label>
        <div className="scroll">
          <table>
            <caption>Approximate classroom values. You get one answer.</caption>
            <thead>
              <tr>
                <th scope="col">Mineral</th><th scope="col">Answer</th><th scope="col">Hardness</th>
                <th scope="col">Specific gravity</th><th scope="col">Streak</th>
              </tr>
            </thead>
            <tbody>
              {MINERALS.map((m, c) => {
                const out = (crossOut || over) && !has(left, c);
                return (
                  <tr key={m.id} className={out ? "out" : undefined}>
                    <th scope="row">{out ? <><s>{m.name}</s><span className="hidden"> (ruled out)</span></> : m.name}</th>
                    <td>
                      <button type="button" disabled={over || out} aria-label={`Name it ${m.name}`} onClick={() => setAnswer(c)}>Name it</button>
                    </td>
                    <td>{m.hardness}</td>
                    <td>{m.specificGravity}</td>
                    <td>{m.streak}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      <details>
        <summary>Show the best plan and why it is best</summary>
        <p>
          This plan needs at most {plural(lab.guarantee, "test")}. If each mineral is equally likely it averages{" "}
          {average(lab.plan)}, the lowest average of any plan with that guarantee. A search tried every test in every
          situation. The proof that {plural(lab.guarantee - 1, "test")} cannot always be enough has {lab.claims} steps: for each
          test you could choose, it names a result that leaves too much to sort out.
        </p>
        <Plan lab={lab} node={lab.plan} />
      </details>
      <p className="note">
        The tests are idealised for the puzzle: results are always clear, equal hardness scratches neither way, and weighing
        compares equal-size pieces on a perfect balance.
      </p>
    </>
  );
}

function Verdict({ lab, sample, answer, sets, done }: { lab: Lab; sample: number; answer: number; sets: CandidateSet[]; done: number[] }) {
  const left = sets.at(-1)!;
  const right = answer === sample;
  const fits = countOf(left);
  let message = right ? `Right, it is ${MINERALS[sample].name.toLowerCase()}. ` : `No, it is ${MINERALS[sample].name.toLowerCase()}. `;
  if (!has(left, answer)) message += `Your results had already ruled out ${MINERALS[answer].name.toLowerCase()}.`;
  else if (fits > 1) message += `${right ? "That was a lucky guess" : "That was a guess"}: ${fits} minerals still fitted your results.`;
  else message += `You proved it in ${plural(done.length, "test")}. The best plan needs at most ${lab.guarantee}.`;

  // A test was a slip when some other test would have promised a smaller worst case.
  const slips = done.flatMap((test, i) => {
    const promised = lab.solver.worst(sets[i]);
    const branches = [...new Set(lab.problem.outcomes[test])].map((o) =>
      lab.problem.outcomes[test].reduce((set, outcome, c) => (outcome === o ? set : set & ~(1 << c)), sets[i]));
    const got = 1 + Math.max(...branches.map((set) => lab.solver.worst(set)));
    return got > promised ? [{ i, test, promised, got }] : [];
  });
  return (
    <div role="status" className={right ? "verdict right" : "verdict"}>
      <p>{message}</p>
      {slips.map(({ i, test, promised, got }) => (
        <p key={i}>
          Test {i + 1} ({describeTest(lab.tests[test]).toLowerCase()}) gave something up. From there {plural(promised, "test")} could
          always be enough, but starting with that one could take {got}.
        </p>
      ))}
      {done.length > 0 && slips.length === 0 && <p>Every test you chose was a best choice at the time.</p>}
    </div>
  );
}

function average(plan: Strategy): number {
  const total = (node: Strategy): number => (node.test === null ? 0 : countOf(node.set) + node.branches.reduce((sum, b) => sum + total(b.next), 0));
  return total(plan) / countOf(plan.set);
}

function Plan({ lab, node }: { lab: Lab; node: Strategy }) {
  if (node.test === null) return <strong>{MINERALS.filter((_, c) => has(node.set, c)).map((m) => m.name).join(" or ")}</strong>;
  const { test } = node;
  return (
    <>
      {describeTest(lab.tests[test])}
      <ul>
        {node.branches.map(({ outcome, next }) => (
          <li key={outcome}>{sentence(describeResult(lab.tests[test], lab.results[test][outcome]))}: <Plan lab={lab} node={next} /></li>
        ))}
      </ul>
    </>
  );
}
