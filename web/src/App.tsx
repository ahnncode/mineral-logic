import { MINERALS } from "../../core/src/minerals";

/** A placeholder page: the sample set the puzzles will be about. The puzzle itself is not built yet. */
export function App() {
  return (
    <main>
      <h1>Mineral Logic</h1>
      <p>The puzzle engine is not built yet. This is the sample set it will draw on.</p>
      <table>
        <caption>Twenty everyday minerals, softest first. Approximate classroom values.</caption>
        <thead>
          <tr>
            <th scope="col">Mineral</th>
            <th scope="col">Group</th>
            <th scope="col">Hardness</th>
            <th scope="col">Specific gravity</th>
            <th scope="col">Lustre</th>
            <th scope="col">Streak</th>
            <th scope="col">Crystal system</th>
          </tr>
        </thead>
        <tbody>
          {MINERALS.map((m) => (
            <tr key={m.id}>
              <th scope="row">{m.name}</th>
              <td>{m.group}</td>
              <td>{m.hardness}</td>
              <td>{m.specificGravity}</td>
              <td>{m.lustre}</td>
              <td>{m.streak}</td>
              <td>{m.crystalSystem}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </main>
  );
}
