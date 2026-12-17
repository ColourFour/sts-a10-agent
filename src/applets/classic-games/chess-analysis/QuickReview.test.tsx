/** @vitest-environment jsdom */
import { cleanup, render, screen, fireEvent } from "@testing-library/react";
import { afterEach, it, expect, vi } from "vitest";
import { QuickReview } from "./QuickReview";
import { Rehearsal } from "./Rehearsal";
import { ReviewBoard } from "./ReviewBoard";
import {
  samplePgn,
  pgnBatch,
  fromPgn,
  settings,
  importHistory,
  chooseDrills,
  line,
  solutionTip,
  play,
} from "./reviewTools";
import { analyzeIndividualGameReview } from "./chessIndividualGameReview";
import { extractGameMovePositions } from "./chessPgnPositionExtraction";
import type { ChessStockfishEngine } from "./chessStockfishEngine";
import { readPersonalChessGames } from "./chessPersonalStore";
import { Chess } from "chess.js";

afterEach(() => {
  cleanup();
  window.localStorage.clear();
  vi.unstubAllGlobals();
});
const game = fromPgn(samplePgn, "black", true);
const history = extractGameMovePositions(game);
function exampleEngine(): ChessStockfishEngine {
  return {
    initialize: async () => {},
    stop: () => {},
    dispose: () => {},
    analyzeTopMoves: async (fen) => {
      const pos = history.find((v) => v.fenBefore === fen)!;
      const best = pos.ply === 6 ? "g7g6" : pos.playedMoveUci;
      return [
        {
          move: best,
          rank: 1,
          evaluation: pos.ply === 7 ? { type: "mate", value: 1 } : { type: "cp", value: 0 },
          line: [best],
        },
      ];
    },
    analyzeFen: async (fen) => {
      if (new Chess(fen).isGameOver()) throw new Error("no more moves");
      return {
        bestMove: "",
        rawInfo: [],
        evaluation: fen === history[5].fenAfter ? { type: "mate", value: 1 } : { type: "cp", value: 0 },
      };
    },
  };
}
const review = () => analyzeIndividualGameReview({ engine: exampleEngine(), game, settings });
const click = (name: string | RegExp) => fireEvent.click(screen.getByRole("button", { name }));
it("scores the actual player and the final checkmate, with a legal counter to the mistake", async () => {
  const report = await review();
  expect(report.incomplete).toBe(false);
  expect(report.moves.at(-1)?.accuracy).toBe(100);
  expect(report.summary.whiteAccuracy).toBe(100);
  expect(report.summary.accountAccuracy).toBeLessThan(90);
  const drills = chooseDrills(report.moves);
  expect(drills.map((m) => m.ply)).toEqual([6]);
  const m = drills[0];
  expect(line(m.fenAfter, m.punishmentLines[0].line)[0].san).toBe("Qxf7#");
  expect(solutionTip(play(m.fenBefore, m.bestMove)!, m)).toContain("stops mate");
  expect(window.localStorage.length).toBe(0);
});
it("makes the player reproduce a revealed answer without a hint", async () => {
  render(<Rehearsal moves={chooseDrills((await review()).moves)} leave={() => {}} />);
  expect(screen.queryByText("Hint")).toBeNull();
  click(/^g8 /);
  click(/^f6 /);
  expect(screen.getByText(/can checkmate/)).toBeTruthy();
  click("Hint");
  click("Show the move");
  click("Prove it");
  expect(screen.queryByText("Finish set")).toBeNull();
  click(/^g7 /);
  click(/^g6 /);
  click("Finish set");
  expect(screen.getByText(/0 on the first try · 1 after practice/)).toBeTruthy();
  click("Play again");
  click(/^g7 /);
  click(/^g6 /);
  click("Finish set");
  expect(screen.getByText(/1 on the first try · 0 after practice/)).toBeTruthy();
});
it("supports PGN validation, replay from black, keyboard and side filters", async () => {
  render(<QuickReview navigate={() => {}} />);
  await screen.findByText("Paste PGN");
  click("Paste PGN");
  const field = screen.getByLabelText("PGN");
  fireEvent.change(field, { target: { value: "not chess" } });
  click("Review PGN");
  expect(screen.getByRole("alert")).toBeTruthy();
  fireEvent.change(field, { target: { value: samplePgn } });
  fireEvent.change(screen.getByLabelText("My side"), { target: { value: "black" } });
  click("Review PGN");
  await screen.findByText("Loss vs Guest");
  click("Mine");
  expect(screen.getByRole("heading", { name: "1... e5" })).toBeTruthy();
  fireEvent.keyDown(window, { key: "ArrowRight" });
  expect(screen.getByRole("heading", { name: "2... Nc6" })).toBeTruthy();
  click("Starting position");
  click("Next move");
  expect(screen.getByRole("heading", { name: "1... e5" })).toBeTruthy();
});
it("fetches fresh months, deduplicates games and skips variants", async () => {
  const root = "https://api.chess.com/pub/player/newplayer/games/";
  const archives = ["01", "02", "03", "04"].map((m) => root + "2026/" + m);
  const entry = {
    url: "https://www.chess.com/game/live/123",
    end_time: 1750099000,
    white: { username: "Guest", result: "win" },
    black: { username: "NewPlayer", result: "checkmated" },
    pgn: samplePgn,
  };
  const fetch = vi.fn(async (url: string) => ({
    ok: true,
    json: async () =>
      url === root + "archives"
        ? { archives }
        : { games: [entry, { ...entry, rules: "crazyhouse", url: "other" }] },
  }));
  vi.stubGlobal("fetch", fetch);
  const imported = await importHistory("NewPlayer", false, () => {});
  expect(fetch.mock.calls.map((args) => args[0])).toEqual([root + "archives", ...archives.slice(1).reverse()]);
  expect(imported[0].playerColor).toBe("black");
  await importHistory("NewPlayer", true, () => {});
  expect(fetch).toHaveBeenCalledTimes(9);
  expect(await readPersonalChessGames()).toHaveLength(1);
});
it("lets a player underpromote", () => {
  const onMove = vi.fn();
  render(<ReviewBoard fen="7k/1P6/8/8/8/8/8/7K w - - 0 1" onMove={onMove} black={false} />);
  click(/^b7 /);
  click(/^b8 /);
  click("knight");
  expect(onMove.mock.calls[0][0].lan).toBe("b7b8n");
});

it("loads both colors from a PGN archive, skipping unrelated games", () => {
  const sample =
    '[Event "First"]\n' +
    samplePgn +
    '\n\n[Event "Second"]\n' +
    samplePgn.replace('White "Guest"', 'White "You"').replace('Black "You"', 'Black "B"') +
    '\n\n[Event "Third"]\n' +
    samplePgn.replace('"You"', '"Other"');
  const { games, skipped } = pgnBatch(sample, "you", "white");
  expect(games.map((g) => g.playerColor)).toEqual(["black", "white"]);
  expect(skipped).toBe(1);
});
it("keeps a good month even if a different month fails", async () => {
  const prefix = "https://api.chess.com/pub/player/test/games/";
  const notice = vi.fn();
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string) => ({
      ok: !url.endsWith("/01"),
      status: url.endsWith("/01") ? 503 : 200,
      json: async () =>
        url.endsWith("archives")
          ? { archives: [prefix + "2026/01", prefix + "2026/02"] }
          : {
              games: [
                {
                  url: "https://www.chess.com/game/live/333",
                  end_time: 1770011000,
                  white: { username: "Test" },
                  black: { username: "other" },
                  pgn: samplePgn,
                },
              ],
            },
    })),
  );
  expect(await importHistory("test", false, () => {}, notice)).toHaveLength(1);
  expect(notice).toHaveBeenCalledWith(expect.stringContaining("1 of 2 months"));
});
