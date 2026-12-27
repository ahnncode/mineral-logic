// @vitest-environment jsdom
import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import { MINERALS } from "../../core/src/minerals";
import { App } from "../src/App";

afterEach(cleanup);

it("lists every mineral in the sample set, with its hardness", () => {
  render(<App />);
  expect(screen.getByRole("heading", { level: 1, name: "Mineral Logic" })).toBeTruthy();
  const rows = within(screen.getByRole("table")).getAllByRole("row").slice(1);
  expect(rows).toHaveLength(MINERALS.length);
  expect(within(rows[0]).getByRole("rowheader").textContent).toBe("Talc");
  expect(rows.at(-1)!.textContent).toContain("Diamond");
});
