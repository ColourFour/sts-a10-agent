import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import { cabinets } from "./ArcadeGamePages";
import { games } from "../collection";
import { Blocks, Snake, Rally } from "./reflex";
import { Invaders, Drift, Wing } from "./flight";
import { shuffleLights, shuffleTiles } from "../puzzle-games/PuzzleGamePages";

describe("Midnight Arcade", () => {
  beforeEach(() => {
    let seed = 8917;
    vi.spyOn(Math, "random").mockImplementation(() => (seed = (seed * 16807) % 2147483647) / 2147483647);
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });
  it("covers every arcade title once", () => {
    expect(new Set(games.map((g) => g.id)).size).toBe(24);
    expect(Object.keys(cabinets).sort()).toEqual(
      games
        .filter((g) => g.category === "Arcade")
        .map((g) => g.id)
        .sort(),
    );
  });
  for (const [name, cab] of Object.entries(cabinets)) {
    it("runs " + name + " through active play and freezes at the finish", () => {
      const run = cab.make();
      for (let i = 0; i < 120 * 120 && !run.over; i++) {
        if (i % 48 === 0 && i < 360) run.press("left");
        if (i % 80 === 0 && i < 360) run.press("action");
        run.update(1 / 120);
      }
      expect(Number.isFinite(run.score)).toBe(true);
      expect(run.over).toBe(true);
      const time = run.time;
      run.update(1);
      expect(run.time).toBe(time);
    });
  }
  it("buffers turns and rejects immediate reversals", () => {
    const snake = new Snake();
    snake.press("left");
    snake.press("up");
    snake.press("left");
    snake.update(0.16);
    snake.update(0.16);
    expect(snake.body[0]).toBe(187);
  });
  it("clears complete rows and uses the projected landing", () => {
    const block = new Blocks();
    block.rows[19].fill("red");
    block.rows[19].fill("", 3, 7);
    block.active = { rows: ["1111"], color: "blue" };
    expect(block.bottom()).toBe(19);
    block.press("action");
    expect(block.score).toBe(100);
    expect(block.rows[19].every((n) => !n)).toBe(true);
  });
  it("scores a whole wall and a fresh wave", () => {
    const bricks = new Rally("brick");
    bricks.targets = bricks.targets.slice(0, 1);
    bricks.x = 64;
    bricks.y = 60;
    bricks.update(0.001);
    expect(bricks.won).toBe(true);
    expect(bricks.score).toBe(275);
    const bugs = new Invaders();
    bugs.fleet = bugs.fleet.slice(0, 1);
    bugs.shots = [{ x: 55, y: 55, vx: 0, vy: -20 }];
    bugs.update(0.001);
    expect(bugs.wave).toBe(2);
    expect(bugs.score).toBe(265);
  });
  it("fires down the starting sight line", () => {
    const drift = new Drift();
    drift.press("action");
    for (let i = 0; i < 60; i++) drift.update(1 / 120);
    expect(drift.score).toBe(18);
  });
  it("awards a gate only after the tail has cleared it", () => {
    const wing = new Wing();
    wing.gates[0].x = 13;
    wing.update(0.001);
    expect(wing.score).toBe(0);
    wing.update(0.02);
    expect(wing.score).toBe(1);
  });
  it("generates solvable sliding boards and nonempty light grids", () => {
    for (let n = 0; n < 40; n++) {
      const tiles = shuffleTiles();
      const numbers = tiles.filter((v): v is number => v !== null);
      const inversions = numbers.reduce(
        (total, v, i) => total + numbers.slice(i + 1).filter((k) => k < v).length,
        0,
      );
      expect((inversions + Math.floor(tiles.indexOf(null) / 4)) % 2).toBe(1);
      expect(shuffleLights().flat().some(Boolean)).toBe(true);
    }
  });
});
