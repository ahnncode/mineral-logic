// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it } from "vitest";
import { generatePuzzle } from "../../core/src/generate";
import { App } from "../src/App";
import { GridPage } from "../src/GridPage";

beforeEach(() => void (window.location.hash = ""));
afterEach(cleanup);

/** What the page shows first: four minerals, three categories, gentle, puzzle 1. */
const puzzle = generatePuzzle({ seed: 1, minerals: 4, categories: 3, depth: { min: 1, max: 9 } })!;
const press = (name: string | RegExp) => fireEvent.click(screen.getByRole("button", { name }));
const square = (mineral: string, drawer: string) => screen.getByRole("button", { name: new RegExp(`^${mineral}, drawer ${drawer}:`) });

it("is reached from the page links", () => {
  window.location.hash = "#grid";
  render(<App />);
  expect(screen.getByRole("heading", { level: 1, name: "Logic grid" })).toBeTruthy();
  expect(screen.getByRole("link", { name: "Logic grid" }).getAttribute("aria-current")).toBe("page");
});

it("shows every clue, the difficulty, and a square for each pair", () => {
  render(<GridPage />);
  expect(within(screen.getByRole("region", { name: "Clues" })).getAllByRole("listitem")).toHaveLength(puzzle.grid.clues.length);
  expect(screen.getByText(new RegExp(`^Difficulty ${puzzle.grade.depth}:`))).toBeTruthy();
  // Minerals by three categories, and three pairs of categories.
  expect(screen.getAllByRole("button", { name: /: blank$/ })).toHaveLength(6 * 16);
});

it("marks a square no, then yes, then blank, and a yes rules out its row and column", () => {
  render(<GridPage />);
  const [first, second] = puzzle.grid.minerals.map((m) => m.name);
  const label = (mineral: string, drawer: string) => square(mineral, drawer).getAttribute("aria-label");
  fireEvent.click(square(first, "1"));
  expect(label(first, "1")).toMatch(/: no$/);
  expect(label(first, "2")).toMatch(/: blank$/);
  fireEvent.click(square(first, "1"));
  expect([label(first, "1"), label(first, "2"), label(second, "1"), label(second, "2")].map((x) => x!.split(": ")[1])).toEqual(["yes", "no", "no", "blank"]);
  fireEvent.click(square(first, "1"));
  expect(label(first, "2")).toMatch(/: blank$/);
  press("Undo");
  expect(label(first, "1")).toMatch(/: yes$/);
});

it("points out a mistake and removes it", () => {
  render(<GridPage />);
  const { id, name } = puzzle.grid.minerals[0];
  fireEvent.click(square(name, puzzle.answer[id].drawer));
  press("Hint");
  expect(screen.getByRole("status").textContent).toContain("1 mark on the grid cannot be right");
  press("Remove them");
  expect(square(name, puzzle.answer[id].drawer).getAttribute("aria-label")).toMatch(/: blank$/);
});

it("can be solved by hints alone, one step shown at a time", () => {
  render(<GridPage />);
  press("Hint");
  expect(screen.getByRole("status").textContent).toContain("No proof is shorter.");
  press("Show the first step");
  expect(within(screen.getByRole("status")).getAllByRole("listitem")).toHaveLength(1);
  for (let moves = 0; moves <= 12 && !screen.queryByText("Solved."); moves++) {
    press("Hint");
    press(/^Mark it/);
  }
  expect(screen.getByText("Solved.")).toBeTruthy();
});

it("starts another puzzle when the number changes", () => {
  render(<GridPage />);
  const clues = () => screen.getByRole("region", { name: "Clues" }).textContent;
  const before = clues();
  fireEvent.change(screen.getByLabelText("Puzzle number"), { target: { value: "2" } });
  expect(clues()).not.toBe(before);
});
