import { describe, expect, it } from "vitest";
import { MINERALS, STREAK_PLATE_HARDNESS, byId, scratches } from "../src/minerals";

describe("the mineral set", () => {
  it("has twenty minerals with unique ids and names, listed softest first", () => {
    expect(MINERALS).toHaveLength(20);
    expect(new Set(MINERALS.map((m) => m.id)).size).toBe(20);
    expect(new Set(MINERALS.map((m) => m.name)).size).toBe(20);
    const hardness = MINERALS.map((m) => m.hardness);
    expect(hardness).toEqual([...hardness].sort((a, b) => a - b));
    for (const m of MINERALS) expect(m.id).toMatch(/^[a-z]+$/);
  });

  it("keeps every value in a plausible range", () => {
    for (const m of MINERALS) {
      expect(m.hardness, m.name).toBeGreaterThanOrEqual(1);
      expect(m.hardness, m.name).toBeLessThanOrEqual(10);
      expect(m.specificGravity, m.name).toBeGreaterThan(1.5);
      expect(m.specificGravity, m.name).toBeLessThan(20);
    }
  });

  it("includes the ten minerals of the Mohs scale at their own numbers", () => {
    const scale = ["talc", "gypsum", "calcite", "fluorite", "apatite", "orthoclase", "quartz", "topaz", "corundum", "diamond"];
    expect(scale.map((id) => byId(id)?.hardness)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
  });

  it("gives no streak exactly to the minerals harder than the streak plate", () => {
    for (const m of MINERALS) expect(m.streak === "none", m.name).toBe(m.hardness > STREAK_PLATE_HARDNESS);
  });

  it("leaves out toxic and radioactive minerals", () => {
    const excluded = ["cinnabar", "orpiment", "realgar", "galena", "arsenopyrite", "asbestos", "chrysotile", "uraninite", "autunite", "torbernite"];
    for (const id of excluded) expect(byId(id), id).toBeUndefined();
  });
});

describe("scratching", () => {
  it("the harder mineral scratches the softer, never the other way, and equals scratch neither", () => {
    const [quartz, calcite, copper] = [byId("quartz")!, byId("calcite")!, byId("copper")!];
    expect(scratches(quartz, calcite)).toBe(true);
    expect(scratches(calcite, quartz)).toBe(false);
    expect(scratches(calcite, copper)).toBe(false);
    expect(scratches(copper, calcite)).toBe(false);
  });
});
