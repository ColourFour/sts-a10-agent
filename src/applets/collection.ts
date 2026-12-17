import { appletsRegistry } from "./appletsRegistry";

// Ordered as printed on the two cover sheets.
const covers = [
  "star-drift",
  "neon-snake",
  "wing-dash",
  "block-stack",
  "super-hexagon",
  "sector-invaders",
  "brick-breaker",
  "paddle-pop",
  "wall-pong",
  "chess",
  "hex",
  "twelve-janggi",
  "nine-mens-morris",
  "mini-shogi",
  "amazons-mini",
  "domineering",
  "konane",
  "xo-game-lab",
  "lights-out",
  "sliding-tiles",
  "towers-of-hanoi",
  "mastermind",
  "peg-solitaire",
  "sokoban-mini",
];
const genres = [
  "Space shooter",
  "Survival",
  "Precision",
  "Block puzzle",
  "Reflex",
  "Space shooter",
  "Brick smash",
  "Target rush",
  "Rally",
  "Classic",
  "Connection",
  "Tactics",
  "Alignment",
  "Tactics",
  "Territory",
  "Placement",
  "Capture",
  "Patterns",
  "Logic",
  "Sliding puzzle",
  "Planning",
  "Deduction",
  "Solitaire",
  "Box pushing",
];
export const games = covers.map((id, index) => ({
  ...appletsRegistry.find((entry) => entry.id === id)!,
  category: index < 9 ? "Arcade" : index < 17 ? "Strategy" : "Puzzles",
  genre: genres[index],
  index,
}));
export type Game = (typeof games)[number];
export function coverStyle(index: number) {
  const col = index % 3,
    row = Math.floor(index / 3) % 4;
  // CSS positions are fractions of the excess image size. Trim a small
  // gutter on each edge so adjacent covers never bleed into view.
  const position = (n: number, count: number, scale: number) =>
    (100 * (((n + 0.5) * scale) / count - 0.5)) / (scale - 1);
  return {
    backgroundImage: 'url("./arcade/side-' + (index < 12 ? "a" : "b") + '.webp")',
    backgroundPosition: position(col, 3, 3.04) + "% " + position(row, 4, 4.06) + "%",
  };
}
let temporary: string[] = [];
export function favorites(): string[] {
  try {
    const data = JSON.parse(localStorage.getItem("cf.favorites") || "[]");
    if (Array.isArray(data)) return games.filter((g) => data.includes(g.id)).map((g) => g.id);
  } catch {
    /* private browsing */
  }
  return temporary;
}
export function saveFavorites(ids: string[]) {
  temporary = ids;
  try {
    localStorage.setItem("cf.favorites", JSON.stringify(ids));
  } catch {
    /* in memory for this visit */
  }
}
