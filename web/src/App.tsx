import { useEffect, useState } from "react";
import { MINERALS } from "../../core/src/minerals";
import { Lab } from "./Lab";

/** Picks the page from the part of the address after "#", so that each page can be linked to. */
export function App() {
  const [page, setPage] = useState(window.location.hash);
  useEffect(() => {
    const update = () => setPage(window.location.hash);
    window.addEventListener("hashchange", update);
    return () => window.removeEventListener("hashchange", update);
  }, []);
  const link = (hash: string, name: string) => <a href={hash} aria-current={page === hash ? "page" : undefined}>{name}</a>;
  return (
    <main>
      <nav aria-label="Pages">
        {link("#minerals", "Sample set")}
        {link("#lab", "Mineral lab")}
      </nav>
      {page === "#lab" ? <Lab /> : <SampleSet />}
    </main>
  );
}

/** The sample set the puzzles are about. */
function SampleSet() {
  return (
    <>
      <h1>Mineral Logic</h1>
      <p>The twenty minerals that the puzzles draw on. The logic-grid puzzle is not built yet.</p>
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
    </>
  );
}
