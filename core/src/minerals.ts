/**
 * The sample set the puzzles are about: twenty everyday minerals and a few of their textbook properties.
 *
 * Written by hand from general knowledge, as approximate classroom values, not copied from a reference and
 * not to be used as one. Real minerals vary; each value here is one representative figure. Toxic and
 * radioactive minerals are left out on purpose, and no property here is about hazard.
 */

export type Lustre = "vitreous" | "pearly" | "metallic" | "adamantine" | "earthy";
export type CrystalSystem = "cubic" | "hexagonal" | "trigonal" | "orthorhombic" | "monoclinic" | "triclinic";
export type Group = "silicate" | "carbonate" | "oxide" | "sulfide" | "sulfate" | "halide" | "phosphate" | "native element";

export interface Mineral {
  id: string;
  name: string;
  group: Group;
  /** Mohs hardness, 1 (softest) to 10. */
  hardness: number;
  /** Density relative to water. */
  specificGravity: number;
  lustre: Lustre;
  /** Colour of the powder left on an unglazed tile. "none" when the mineral is harder than the tile. */
  streak: "white" | "black" | "red-brown" | "greenish-black" | "golden" | "copper-red" | "none";
  crystalSystem: CrystalSystem;
}

export const MINERALS: Mineral[] = [
  { id: "talc", name: "Talc", group: "silicate", hardness: 1, specificGravity: 2.75, lustre: "pearly", streak: "white", crystalSystem: "monoclinic" },
  { id: "graphite", name: "Graphite", group: "native element", hardness: 1.5, specificGravity: 2.2, lustre: "metallic", streak: "black", crystalSystem: "hexagonal" },
  { id: "gypsum", name: "Gypsum", group: "sulfate", hardness: 2, specificGravity: 2.3, lustre: "vitreous", streak: "white", crystalSystem: "monoclinic" },
  { id: "kaolinite", name: "Kaolinite", group: "silicate", hardness: 2, specificGravity: 2.6, lustre: "earthy", streak: "white", crystalSystem: "triclinic" },
  { id: "halite", name: "Halite", group: "halide", hardness: 2.5, specificGravity: 2.17, lustre: "vitreous", streak: "white", crystalSystem: "cubic" },
  { id: "muscovite", name: "Muscovite", group: "silicate", hardness: 2.5, specificGravity: 2.8, lustre: "pearly", streak: "white", crystalSystem: "monoclinic" },
  { id: "gold", name: "Gold", group: "native element", hardness: 2.75, specificGravity: 19.3, lustre: "metallic", streak: "golden", crystalSystem: "cubic" },
  { id: "calcite", name: "Calcite", group: "carbonate", hardness: 3, specificGravity: 2.71, lustre: "vitreous", streak: "white", crystalSystem: "trigonal" },
  { id: "copper", name: "Copper", group: "native element", hardness: 3, specificGravity: 8.9, lustre: "metallic", streak: "copper-red", crystalSystem: "cubic" },
  { id: "dolomite", name: "Dolomite", group: "carbonate", hardness: 3.5, specificGravity: 2.85, lustre: "vitreous", streak: "white", crystalSystem: "trigonal" },
  { id: "fluorite", name: "Fluorite", group: "halide", hardness: 4, specificGravity: 3.18, lustre: "vitreous", streak: "white", crystalSystem: "cubic" },
  { id: "apatite", name: "Apatite", group: "phosphate", hardness: 5, specificGravity: 3.2, lustre: "vitreous", streak: "white", crystalSystem: "hexagonal" },
  { id: "hematite", name: "Hematite", group: "oxide", hardness: 5.5, specificGravity: 5.26, lustre: "metallic", streak: "red-brown", crystalSystem: "trigonal" },
  { id: "orthoclase", name: "Orthoclase", group: "silicate", hardness: 6, specificGravity: 2.56, lustre: "vitreous", streak: "white", crystalSystem: "monoclinic" },
  { id: "magnetite", name: "Magnetite", group: "oxide", hardness: 6, specificGravity: 5.18, lustre: "metallic", streak: "black", crystalSystem: "cubic" },
  { id: "pyrite", name: "Pyrite", group: "sulfide", hardness: 6.5, specificGravity: 5.0, lustre: "metallic", streak: "greenish-black", crystalSystem: "cubic" },
  { id: "quartz", name: "Quartz", group: "silicate", hardness: 7, specificGravity: 2.65, lustre: "vitreous", streak: "none", crystalSystem: "trigonal" },
  { id: "topaz", name: "Topaz", group: "silicate", hardness: 8, specificGravity: 3.5, lustre: "vitreous", streak: "none", crystalSystem: "orthorhombic" },
  { id: "corundum", name: "Corundum", group: "oxide", hardness: 9, specificGravity: 4.0, lustre: "vitreous", streak: "none", crystalSystem: "trigonal" },
  { id: "diamond", name: "Diamond", group: "native element", hardness: 10, specificGravity: 3.52, lustre: "adamantine", streak: "none", crystalSystem: "cubic" },
];

/** Hardness of an unglazed streak plate. A harder mineral scratches the plate and leaves no streak. */
export const STREAK_PLATE_HARDNESS = 6.5;

export const byId = (id: string): Mineral | undefined => MINERALS.find((m) => m.id === id);

/** Does `a` scratch `b`? The harder mineral scratches the softer; equal hardness scratches neither way. */
export const scratches = (a: Mineral, b: Mineral): boolean => a.hardness > b.hardness;
