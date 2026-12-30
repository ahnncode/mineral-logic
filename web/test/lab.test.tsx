// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import { MINERALS } from "../../core/src/minerals";
import { App } from "../src/App";
import { Lab } from "../src/Lab";

afterEach(() => {
  cleanup();
  window.location.hash = "";
});

const lab = (id: string) => render(<Lab pickSample={() => MINERALS.findIndex((m) => m.id === id)} />);
const press = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
const canName = (name: string) => !(screen.getByRole("button", { name: `Name it ${name}` }) as HTMLButtonElement).disabled;
const verdict = () => screen.getAllByRole("status").map((s) => s.textContent).join(" ");

it("opens from the address", () => {
  window.location.hash = "#lab";
  render(<App />);
  expect(screen.getByRole("heading", { level: 1, name: "Mineral lab" })).toBeTruthy();
  expect(screen.getByRole("link", { name: "Mineral lab" }).getAttribute("aria-current")).toBe("page");
});

it("shows results, crosses out what no longer fits, and accepts the right answer", () => {
  lab("hematite");
  press("Rub it on the streak plate");
  expect(screen.getByText(/red-brown streak/).textContent).toContain("20 → 1 left");
  expect([canName("Hematite"), canName("Quartz")]).toEqual([true, false]);
  press("Name it Hematite");
  expect(verdict()).toContain("Right, it is hematite. You proved it in 1 test. The best plan needs at most 4.");
  expect(verdict()).toContain("Every test you chose was a best choice");
});

it("identifies every mineral within the guarantee by following its own suggestions", () => {
  for (const m of MINERALS) {
    lab(m.id);
    let tests = 0;
    for (;;) {
      press("Suggest a test");
      const hint = screen.getByRole("status").textContent!;
      if (hint.startsWith("Only one mineral")) break;
      press(hint.slice(0, hint.indexOf(".")));
      tests++;
    }
    expect(tests, m.name).toBeLessThanOrEqual(4);
    press(`Name it ${m.name}`);
    expect(verdict(), m.name).toContain(`You proved it in ${tests} test`);
    cleanup();
  }
}, 30_000);

it("says when an answer was a guess, was already ruled out, or a test gave something up", () => {
  lab("talc");
  press("Name it Talc");
  expect(verdict()).toContain("lucky guess: 20 minerals still fitted");
  press("New sample");
  fireEvent.click(screen.getByRole("checkbox"));
  press("Scratch test with corundum");
  expect(screen.queryByText(/left$/)).toBeNull();
  press("Name it Diamond");
  expect(verdict()).toContain("No, it is talc. Your results had already ruled out diamond.");
  expect(verdict()).toContain("Test 1 (scratch test with corundum) gave something up. From there 4 tests could always be enough, but starting with that one could take 5.");
});

it("starts again with another kit, and shows a plan that names every mineral once", () => {
  lab("quartz");
  press("Rub it on the streak plate");
  fireEvent.change(screen.getByRole("combobox"), { target: { value: "mohs" } });
  expect(screen.getByText("No tests yet.")).toBeTruthy();
  const plan = screen.getByText(/^Show the best plan/).closest("details")!;
  const named = within(plan).getAllByText((_, e) => e?.tagName === "STRONG").map((e) => e.textContent);
  expect(named.sort()).toEqual(MINERALS.map((m) => m.name).sort());
});
