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
| `core/src/language/` | The clue language: a hand-written grammar that turns sentences into clues, and clues back into sentences |
| `core/test/` | Tests, including one that compares the two solvers on 10,000 seeded random puzzles |
| `web/` | A Vite and React page that lists the sample set. A placeholder for the puzzle |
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

## The clue language

`readText` in `core/src/language/text.ts` turns a text into clues for a grid, and `writeClue` in `write.ts` turns a clue into a sentence.

- **Ambiguous sentences are never guessed.** "The quartz is 3" could mean hardness 3 or drawer 3, so both readings come back, each in plain words. "Sits" and "lies" always mean a place, so "the quartz sits next to the talc" has one reading when the drawer is the only place.
- **What a clue cannot hold is refused, with the reason.** Examples are "not next to", "between", and three things joined with "or".
- **Contradictions name the sentences that clash,** cut down to a set where every sentence is needed. This uses the propagation solver first and the reference solver when that stalls.
- "Or" means at least one side is true, unless the sentence adds "but not both".
- "Next to" in hardness order means next in this puzzle's list, not one Mohs point apart.

The words for each category are data, in `vocabulary.ts`. A new line ends a sentence, as a full stop does.

## The sample set

The mineral values are approximate classroom figures written by hand from general knowledge. They are not copied from a reference and should not be used as one. Toxic and radioactive minerals are left out on purpose, and no property is about hazard.

## Credits

Project by Paul. The starting setup was prepared with Claude (Anthropic) as a coding collaborator.

## Licence

MIT, see [LICENSE](LICENSE).
