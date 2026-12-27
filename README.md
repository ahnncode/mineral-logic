# Mineral Logic

A logic-puzzle engine themed on rocks and minerals. The aim is an engine that generates puzzles with exactly one solution and a solver that explains each deduction the way a person would.

**Status:** a starting point only. The repo holds the sample set of minerals, the project setup and tests. No puzzle, solver or generator exists yet; that is the work ahead. See [ROADMAP.md](ROADMAP.md).

## What is here

| Path | What it is |
|---|---|
| `core/src/minerals.ts` | Twenty everyday minerals with hardness, specific gravity, lustre, streak, crystal system and group, and a scratch test |
| `core/test/` | Tests for the sample set |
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

## The sample set

The mineral values are approximate classroom figures written by hand from general knowledge. They are not copied from a reference and should not be used as one. Toxic and radioactive minerals are left out on purpose, and no property is about hazard.

## Credits

Project by Paul. The starting setup was prepared with Claude (Anthropic) as a coding collaborator.

## Licence

MIT, see [LICENSE](LICENSE).
