# Roadmap

Paul directs this project and decides what is built. Tick a box only when the work is tested and merged.

## Done
- [x] Project setup: TypeScript, Vitest, Vite and React, CI
- [x] Sample set of twenty everyday minerals, with tests

## Direction: to be chosen by Paul

Three candidate directions. Pick one as the main project; the others can follow.

1. **Proof-carrying logic grids.** Solver, generator and grader for logic-grid puzzles. A hint is the shortest proof of the next move, using the fewest clues. Difficulty is proof depth. Checked by comparing many seeded puzzles against a brute-force solver, within time budgets.
2. **Clue language compiler.** A hand-written grammar that turns a sentence such as "the quartz sits next to the 7-hardness one" into constraints, and constraints back into prose. Detects ambiguous or contradictory text. Checked by round-tripping every generated clue.
3. **Mineral lab, optimal tests.** Virtual scratch, streak and density tests identify a mystery sample. An exhaustive search proves the best order of tests. Checked against the proven worst-case count.

## Milestones

To be written once the direction is chosen.

## Rules for the content
- Everyday, benign minerals only. No toxic or radioactive minerals, and no clue about hazard.
- Hand-written or made-up values are fine. Say so wherever they appear.
