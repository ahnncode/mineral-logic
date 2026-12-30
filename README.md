# Mineral Logic

A logic-puzzle engine themed on rocks and minerals. The aim is an engine that generates puzzles with exactly one solution and a solver that explains each deduction the way a person would.

**Status:** early. The constraint model, a solver that records a reason for every step, and a logic-grid front end are here. The puzzle generator, the proofs and the web grid are not built yet. See [ROADMAP.md](ROADMAP.md).

## What is here

| Path | What it is |
|---|---|
| `core/src/minerals.ts` | Twenty everyday minerals with hardness, specific gravity, lustre, streak, crystal system and group, and a scratch test |
| `core/src/model.ts` | The constraint model: variables, domains and constraints, as plain data |
| `core/src/propagate.ts` | The propagation solver. It only deduces, never guesses, and records the rule, constraint and earlier steps behind each deduction |
| `core/src/reference.ts` | A simple backtracking solver that counts solutions. Used to check the other one, and shares no logic with it |
| `core/src/grid.ts` | Builds a logic grid of categories by minerals, with clues, and turns it into constraints |
| `core/src/lab.ts` | The mineral lab: kits of known stones, and what a scratch, streak or density test shows |
| `core/src/strategy.ts` | Exhaustive search for the best order of tests, with a proof that no order needs fewer in the worst case |
| `core/src/strategyCheck.ts` | Checks a plan and its proof without searching. Imports only types from the search |
| `core/test/` | Tests, including one that compares the two solvers on 10,000 seeded random puzzles |
| `web/` | A Vite and React site with the sample set and, at `#lab`, the playable mineral lab |
| `.github/workflows/ci.yml` | Typecheck, tests and build on every push |

## Run it

```
npm install
npm run typecheck
npm test
npm run dev       # http://localhost:5173
npm run build
```

Node 22. Everything runs with no internet once dependencies are installed.

## How the solvers are checked

The propagation solver cannot count solutions, because it never searches. It ends in one of three verdicts, and each is compared with the reference solver: a contradiction must mean no solutions, solved must mean exactly one and the same one, and when it stalls, no value it removed may appear in a solution. Each recorded reason is also checked on its own: the constraint and the cited steps must be enough to rule the value out.

`npm test` prints the results, including how many puzzles ended in each verdict and how many were skipped because the reference solver reached its node limit.

## How the best order of tests is proven

A mystery sample is one of the twenty minerals, and each test rules some out. The search tries every test in every situation it can reach. It finds the plan with the smallest worst case and, among those, the lowest average if every mineral is equally likely.

Two things prove the worst case, and a separate checker tests both. The plan itself identifies every mineral within four tests. The lower bound names, for every test you could choose, a result that leaves too much to sort out in the tests that remain. The average is not covered by a proof of its own: it is compared with a list of every possible strategy on 10,000 small seeded problems.

With either kit in the lab, four tests are always enough and three are not. The small kit has four stones, and the tests confirm that no kit of three can tell all twenty minerals apart.

The lab's tests are idealised, which is made up for the puzzle: results are always clear, equal hardness scratches neither way, and the density test compares equal-size pieces on a perfect balance.

## The sample set

The mineral values are approximate classroom figures written by hand from general knowledge. They are not copied from a reference and should not be used as one. Toxic and radioactive minerals are left out on purpose, and no property is about hazard.

## Credits

Project by Paul. The starting setup was prepared with Claude (Anthropic) as a coding collaborator.

## Licence

MIT, see [LICENSE](LICENSE).
