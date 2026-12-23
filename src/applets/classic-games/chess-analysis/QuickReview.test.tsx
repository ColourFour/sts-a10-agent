/** @vitest-environment jsdom */
import { cleanup, render, screen, fireEvent, within } from "@testing-library/react";
import { afterEach, it, expect, vi } from "vitest";
import { QuickReview } from "./QuickReview";
import { Rehearsal } from "./Rehearsal";
import { ReviewBoard } from "./ReviewBoard";
import {
  samplePgn,
  pgnBatch,
  archiveBatch,
  fromPgn,
  settings,
  importHistory,
  mergeReviewGames,
  chooseDrills,
  line,
  solutionTip,
  play,
} from "./reviewTools";
import {
  analyzeIndividualGameReview,
  buildIndividualGameReviewCacheKey,
  readCachedIndividualGameReview,
  rescoreReview,
  writeCachedIndividualGameReview,
} from "./chessIndividualGameReview";
import { extractGameMovePositions } from "./chessPgnPositionExtraction";
import type { ChessStockfishEngine } from "./chessStockfishEngine";
import { importPersonalChessGames, readPersonalChessGames } from "./chessPersonalStore";
import { Chess } from "chess.js";
import { normalizePersonalChessComGames } from "./chessPersonalImport";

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
it("finishes a revealed drill without an immediate replay or credit for a solve", async () => {
  render(<Rehearsal moves={chooseDrills((await review()).moves)} leave={() => {}} />);
  expect(screen.queryByText("Hint")).toBeNull();
  click(/^g8 /);
  click(/^f6 /);
  expect(screen.getByText(/can checkmate/)).toBeTruthy();
  click("Hint");
  click("Show the move");
  expect(screen.queryByText("Prove it")).toBeNull();
  expect(screen.getByRole("button", { name: "g6 black pawn" })).toBeTruthy();
  click("Finish set");
  expect(screen.getByText(/0 on the first try · 0 after practice · 1 revealed/)).toBeTruthy();
  click("Play again");
  click(/^g7 /);
  click(/^g6 /);
  click("Finish set");
  expect(screen.getByText(/1 on the first try · 0 after practice/)).toBeTruthy();
});
it("advances to a different drill immediately after correcting a mistake", async () => {
  const moves = (await review()).moves;
  render(<Rehearsal moves={[moves[5], moves[1]]} leave={() => {}} />);
  click(/^g8 /);
  click(/^f6 /);
  click("Try again");
  click(/^g7 /);
  click(/^g6 /);
  click("Next position");
  expect(screen.getByText("Practice · 2 / 2")).toBeTruthy();
  click(/^e7 /);
  click(/^e5 /);
  click("Finish set");
  expect(screen.getByText(/1 on the first try · 1 after practice · 0 revealed/)).toBeTruthy();
});
it("supports PGN validation, replay from black, keyboard and side filters", async () => {
  render(<QuickReview />);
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
  click("Start review");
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

const archiveGame = {
  url: "https://www.chess.com/game/live/43210",
  pgn: samplePgn,
  end_time: 1797492587,
  white: { username: "Guest", result: "win" },
  black: { username: "You", result: "checkmated" },
  accuracies: { white: 78.77, black: 48.02 },
};

it("reads the correct side's published score including zero, and rejects invalid and absent scores", () => {
  const read = (white: number | null) =>
    normalizePersonalChessComGames([{ ...archiveGame, accuracies: { white, black: 80 } }], "Guest")[0]
      .chessComAccuracy;
  expect(read(0)).toBe(0);
  expect(read(100)).toBe(100);
  for (const bad of [-1, 100.1, NaN, null]) expect(read(bad)).toBeNull();
  expect(normalizePersonalChessComGames([archiveGame], "YOU")[0].chessComAccuracy).toBe(48.02);
  expect(normalizePersonalChessComGames([archiveGame], "Guest")[0].chessComAccuracy).toBe(78.77);
});

it("updates an existing import, keeps the last valid accuracy and isolates opposite sides", async () => {
  const [entry] = normalizePersonalChessComGames([archiveGame], "you");
  const noScore = { ...entry, chessComAccuracy: null };
  await importPersonalChessGames([noScore]);
  await importPersonalChessGames([entry]);
  await importPersonalChessGames([noScore]);
  expect((await readPersonalChessGames()).map((g) => g.chessComAccuracy)).toEqual([48.02]);
  await importPersonalChessGames([{ ...noScore, playerColor: "white" }]);
  expect((await readPersonalChessGames())[0].chessComAccuracy).toBeNull();
});

it("shows a published decimal immediately before computer analysis finishes", async () => {
  const stored = normalizePersonalChessComGames([archiveGame], "you");
  await importPersonalChessGames(stored);
  render(<QuickReview />);
  await screen.findByText("Chess.com accuracy");
  expect(screen.getByText("48.0", { selector: "strong" }).textContent).toBe("48.0/100");
  expect(screen.getByRole("progressbar", { name: "Analyzing moves" })).toBeTruthy();
  expect(screen.queryByText(/^Stockfish estimate/)).toBeNull();
});

it("rescales older cached reviews and prioritizes new archive scores over them", async () => {
  const [entry] = normalizePersonalChessComGames([archiveGame], "you");
  const key = buildIndividualGameReviewCacheKey({ game: entry, settings });
  const r = await review();
  r.moves.forEach((m) => {
    m.accuracy = 100;
  });
  r.summary.accountAccuracy = 100;
  writeCachedIndividualGameReview(key, { ...r, cacheKey: key, gameUrl: entry.gameUrl, gameId: entry.gameId });
  expect(readCachedIndividualGameReview(key)?.summary.accountAccuracy).toBeLessThan(60);
  await importPersonalChessGames([entry]);
  render(<QuickReview />);
  await screen.findByText("Chess.com accuracy");
  expect(screen.getByText("48.0", { selector: "strong" })).toBeTruthy();
  expect(screen.getByRole("button", { name: /Practice my mistakes/ })).toBeTruthy();
  click("Start review");
  fireEvent.click(screen.getByText("About the score"));
  expect(screen.getByText(/^Stockfish estimate/).textContent).toContain(
    readCachedIndividualGameReview(key)!.summary.accountAccuracy!.toFixed(1),
  );
});

it("shows an estimate when the archive contains only the opponent's score", async () => {
  const [entry] = normalizePersonalChessComGames([{ ...archiveGame, accuracies: { white: 90 } }], "you");
  const key = buildIndividualGameReviewCacheKey({ game: entry, settings });
  const r = await review();
  writeCachedIndividualGameReview(key, { ...r, cacheKey: key, gameUrl: entry.gameUrl, gameId: entry.gameId });
  await importPersonalChessGames([entry]);
  render(<QuickReview />);
  await screen.findByText("Estimated accuracy");
  expect(screen.queryByText("Chess.com accuracy")).toBeNull();
  expect(screen.getByText(r.summary.accountAccuracy!.toFixed(1), { selector: "strong" })).toBeTruthy();
  expect(screen.getByRole("button", { name: "Recent games" }).getAttribute("aria-expanded")).toBe("true");
  expect((await screen.findByTitle("Stockfish estimate")).textContent).toBe(
    "≈" + r.summary.accountAccuracy!.toFixed(1),
  );
});

it("provides the archive fallback without saving unverified pasted games to the account", async () => {
  const text = JSON.stringify({ games: [archiveGame, { url: "broken" }, null] });
  const data = archiveBatch(text, "guest");
  expect(data.skipped).toBe(2);
  expect(data.games[0].chessComAccuracy).toBe(78.77);
  expect(() => archiveBatch(text, "Nobody")).toThrow();
  expect(() => archiveBatch("not json", "Guest")).toThrow();
  render(<QuickReview />);
  await screen.findByText("Paste PGN");
  click("Paste PGN");
  fireEvent.change(screen.getByLabelText("PGN"), { target: { value: text } });
  fireEvent.change(screen.getByLabelText("My username"), { target: { value: "Guest" } });
  click("Review archive");
  await screen.findByText("Archive accuracy");
  expect(screen.getByText("78.8", { selector: "strong" })).toBeTruthy();
  expect(await readPersonalChessGames()).toEqual([]);
});

it("reuses completed analyses when browser local storage has no space left", async () => {
  const [entry] = normalizePersonalChessComGames(
    [{ ...archiveGame, url: "https://www.chess.com/game/live/quota-case" }],
    "you",
  );
  const key = buildIndividualGameReviewCacheKey({ game: entry, settings });
  const data = { ...(await review()), cacheKey: key, gameId: entry.gameId, gameUrl: entry.gameUrl };
  const quota = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
    throw new DOMException("Storage full", "QuotaExceededError");
  });
  try {
    writeCachedIndividualGameReview(key, { ...data, incomplete: true });
    expect(readCachedIndividualGameReview(key)).toBeNull();
    writeCachedIndividualGameReview(key, data);
    expect(readCachedIndividualGameReview(key)?.moves).toHaveLength(7);
    expect(readCachedIndividualGameReview(key)?.summary.accountAccuracy).toBe(data.summary.accountAccuracy);
  } finally {
    quota.mockRestore();
  }
});

it("separates imported players and resets the search when switching sides and accounts", async () => {
  const [first] = normalizePersonalChessComGames([archiveGame], "you");
  const [second] = normalizePersonalChessComGames(
    [{ ...archiveGame, url: archiveGame.url + "2", end_time: archiveGame.end_time - 5 }],
    "guest",
  );
  await importPersonalChessGames([first, second]);
  render(<QuickReview />);
  await screen.findByText("Recent games");
  expect(screen.getByLabelText("Search games")).toBeTruthy();
  click("Recent games");
  expect(screen.queryByLabelText("Search games")).toBeNull();
  click("Recent games");
  const who = await screen.findByLabelText("Review games for");
  expect(screen.getByTitle("Chess.com accuracy").textContent).toBe("48.0");
  fireEvent.change(screen.getByLabelText("Search games"), { target: { value: "nobody" } });
  expect(screen.getByText("No matches.")).toBeTruthy();
  fireEvent.change(who, { target: { value: "guest" } });
  expect(screen.getByTitle("Chess.com accuracy").textContent).toBe("78.8");
  expect(screen.getByText("Win vs You")).toBeTruthy();
  expect(screen.queryByText("48.0", { selector: "strong" })).toBeNull();
});

it("rescoring forgives a slower win but still drills a lost win or forced mate", async () => {
  const report = await review();
  const error = report.moves[5];
  function replaceEvaluations(before: number, after: number) {
    const moves = report.moves.slice();
    moves[5] = {
      ...error,
      evalBefore: { type: "cp", value: before },
      evalAfter: { type: "cp", value: after },
    };
    return rescoreReview({ ...report, moves });
  }
  const stillWinning = replaceEvaluations(700, 320);
  expect(stillWinning.moves[5].classification).toBe("good");
  expect(stillWinning.moves[5].expectedPointLoss).toBeGreaterThan(13);
  expect(stillWinning.moves[5].accuracy).toBeGreaterThan(60);
  expect(stillWinning.summary.keyMoveCount).toBe(0);
  expect(rescoreReview(stillWinning)).toEqual(stillWinning);
  const missed = replaceEvaluations(700, 0);
  expect(missed.moves[5].classification).toBe("miss");
  expect(missed.moves[5].accuracy).toBeLessThan(5);
  expect(chooseDrills(missed.moves).map((m) => m.ply)).toEqual([6]);
  expect(rescoreReview(report).moves[5].classification).toBe("blunder");
});

it("credits a close engine alternative without masking a tactical refutation", async () => {
  const report = await review();
  const move = report.moves[5];
  move.topLines.push({
    rank: 2,
    move: move.playedMoveUci,
    evaluation: { type: "cp", value: -5 },
    line: [move.playedMoveUci],
  });
  expect(rescoreReview(report).moves[5].classification).toBe("blunder");
  move.evalAfter = { type: "cp", value: -75 };
  expect(rescoreReview(report).moves[5].accuracy).toBeGreaterThan(90);
  move.evalAfter = { type: "cp", value: -350 };
  expect(rescoreReview(report).moves[5].accuracy).toBeLessThan(5);
});

it("merges a pasted monthly archive and a sync once per side, in either order", () => {
  const [synced] = normalizePersonalChessComGames([archiveGame], "you");
  const source = JSON.stringify({ games: [archiveGame] });
  const [manual] = archiveBatch(source, "you").games;
  const [opponent] = archiveBatch(source, "Guest").games;
  expect(mergeReviewGames([manual, opponent, game], [synced])).toEqual([synced, opponent, game]);
  expect(mergeReviewGames([synced], [manual])).toEqual([manual]);
  expect(mergeReviewGames([synced], [opponent])).toEqual([opponent, synced]);
});

it("recovers from a transient connection failure and respects rate limits", async () => {
  const url = "https://api.chess.com/pub/player/you/games/2026/12";
  const fetch = vi
    .fn()
    .mockResolvedValueOnce({ ok: true, json: async () => ({ archives: [url] }) })
    .mockRejectedValueOnce(new TypeError("network connection lost"))
    .mockResolvedValueOnce({ ok: true, json: async () => ({ games: [archiveGame] }) })
    .mockResolvedValueOnce({ ok: false, status: 429 });
  vi.stubGlobal("fetch", fetch);
  const games = await importHistory("you", false, () => {});
  expect(games[0].chessComAccuracy).toBe(48.02);
  expect(fetch.mock.calls.slice(1).map(([path]) => path)).toEqual([url, url]);
  await expect(importHistory("you", false, () => {})).rejects.toMatchObject({ status: 429 });
  expect(fetch).toHaveBeenCalledTimes(4);
});

it("keeps the grade on the destination when flipped and hides it at the start", () => {
  const fen = history[0].fenAfter;
  const { rerender } = render(<ReviewBoard fen={fen} black={false} mark="e2e4" grade="blunder"/>);
  for (const black of [true, false]) {
    rerender(<ReviewBoard fen={fen} black={black} mark="e2e4" grade="blunder"/>);
    expect(screen.getByTitle("blunder").parentElement?.getAttribute("aria-label")).toBe("e4 white pawn");
  }
  rerender(<ReviewBoard fen={history[0].fenBefore} black={false}/>);
  expect(screen.queryByTitle("blunder")).toBeNull();
});

it("shows the actual reply, lets the player rewind and resets the position", async () => {
  const moves = chooseDrills((await review()).moves);
  render(<Rehearsal moves={moves} leave={() => {}}/>);
  click(/^g8 /);
  click(/^f6 /);
  expect(screen.getByRole("button", { name: "f6 black knight" })).toBeTruthy();
  click("Qxf7#");
  expect(screen.getByRole("button", { name: "f7 white queen" })).toBeTruthy();
  click("Nf6");
  expect(screen.getByRole("button", { name: "f7 black pawn" })).toBeTruthy();
  click("Try again");
  expect(screen.getByRole("button", { name: "g8 black knight" })).toBeTruthy();
});

it("keeps both players' scores and opens a count at its first move", async () => {
  const [entry] = normalizePersonalChessComGames([archiveGame], "you");
  await importPersonalChessGames([entry]);
  await importPersonalChessGames([{...entry, opponentAccuracy:null}]);
  expect((await readPersonalChessGames())[0].opponentAccuracy).toBe(78.77);
  const key = buildIndividualGameReviewCacheKey({game:entry, settings});
  writeCachedIndividualGameReview(key, {...await review(), gameUrl:entry.gameUrl, cacheKey:key});
  render(<QuickReview/>);
  await screen.findByLabelText("Game summary");
  expect(screen.getByText("78.8")).toBeTruthy();
  click(/^black blunder moves: 1/);
  expect(screen.getByRole("heading",{name:"3... Nf6"})).toBeTruthy();
  click("Summary");
  expect(screen.getByText("Start review")).toBeTruthy();
});

it("replays the summary, including the initial board, without losing the scorecard or flipping score signs", async () => {
  const [entry] = normalizePersonalChessComGames([archiveGame], "you");
  await importPersonalChessGames([entry]);
  const key = buildIndividualGameReviewCacheKey({ game: entry, settings });
  const report = await review();
  report.moves[0].evalAfter = report.moves[1].evalAfter = { type: "cp", value: 300 };
  writeCachedIndividualGameReview(key, { ...report, gameUrl: entry.gameUrl, cacheKey: key });
  render(<QuickReview />);
  const summary = await screen.findByLabelText("Game summary");
  const meter = screen.getByRole("meter", { name: "Position evaluation" });
  const graph = screen.getByRole("slider", { name: "Game evaluation by move" });
  expect(meter.getAttribute("aria-valuetext")).toBe("White wins by checkmate");
  expect(screen.getByLabelText("f7 white queen")).toBeTruthy();
  expect(screen.getByRole("button", { name: "Next move" }).hasAttribute("disabled")).toBe(true);
  fireEvent.keyDown(screen.getByLabelText("Search games"), { key: "ArrowLeft" });
  expect(graph.getAttribute("aria-valuetext")).toContain("Final position");
  fireEvent.keyDown(window, { key: "ArrowLeft" });
  expect(meter.textContent).toBe("+M1");
  expect(screen.getByLabelText("f7 black pawn")).toBeTruthy();
  expect(screen.getByLabelText("f6 black knight").querySelector('[title="blunder"]')).toBeTruthy();
  click("Starting position");
  expect(screen.getByLabelText("e2 white pawn")).toBeTruthy();
  expect(meter.getAttribute("aria-valuenow")).toBe("50");
  fireEvent.keyDown(window, { key: "ArrowRight" });
  expect(screen.getByLabelText("e4 white pawn")).toBeTruthy();
  expect(meter.textContent).toBe("+3");
  expect(Number(meter.getAttribute("aria-valuenow"))).toBeGreaterThan(50);
  click("Next move");
  expect(meter.textContent).toBe("-3");
  expect(Number(meter.getAttribute("aria-valuenow"))).toBeLessThan(50);
  click("Flip board");
  expect(meter.textContent).toBe("-3");
  fireEvent.change(graph, { target: { value: "3" } });
  expect(screen.getByLabelText("h5 white queen")).toBeTruthy();
  click("Previous move");
  expect(screen.getByText("1... e5")).toBeTruthy();
  click("Last move");
  expect(screen.getByLabelText("Game summary")).toBe(summary);
  expect(screen.getByLabelText("f7 white queen")).toBeTruthy();
  click("Start review");
  click("Mine");
  click("Summary");
  click("Next move");
  expect(screen.getByText("2. Qh5")).toBeTruthy();
});

it("keeps the selected game move while stepping through the game, a different candidate and the reply", async () => {
  const [entry] = normalizePersonalChessComGames([archiveGame], "you");
  const key = buildIndividualGameReviewCacheKey({ game: entry, settings });
  const report = await review();
  report.moves[0].topLines.push({
    rank: 2, move: "d2d4", line: ["d2d4", "d7d5", "c2c4"], evaluation: { type: "cp", value: 25 },
  });
  report.moves[1].topLines[0].line = ["e7e5", "g1f3", "b8c6"];
  await importPersonalChessGames([entry]);
  writeCachedIndividualGameReview(key, { ...report, gameUrl: entry.gameUrl, cacheKey: key });
  render(<QuickReview />);
  await screen.findByText("Start review");
  click("Start review");
  const choose = (row: string, san: string) =>
    fireEvent.click(within(screen.getByRole("group", { name: row })).getByRole("button", { name: san }));
  choose("Game", "Qh5");
  expect(screen.getByLabelText("h5 white queen")).toBeTruthy();
  choose("Best alternative", "d4");
  expect(screen.getByLabelText("e2 white pawn")).toBeTruthy();
  fireEvent.keyDown(window, { key: "ArrowRight" });
  expect(screen.getByLabelText("d5 black pawn")).toBeTruthy();
  click("End of line");
  expect(screen.getByLabelText("c4 white pawn")).toBeTruthy();
  fireEvent.keyDown(window, { key: "ArrowRight" });
  expect(screen.getByLabelText("c4 white pawn")).toBeTruthy();
  choose("Best reply", "Nf3");
  expect(screen.getByLabelText("e4 white pawn")).toBeTruthy();
  expect(screen.getByLabelText("e5 black pawn")).toBeTruthy();
  expect(screen.getByLabelText("f3 white knight")).toBeTruthy();
  click("Start of line");
  expect(screen.getByLabelText("e7 black pawn")).toBeTruthy();
  click("Next move");
  expect(screen.getByLabelText("e5 black pawn")).toBeTruthy();
  click("Back to game");
  expect(screen.getByLabelText("e7 black pawn")).toBeTruthy();
  click("Next move");
  expect(screen.getByRole("heading", { name: "1... e5" })).toBeTruthy();
  click("Last move");
  expect(within(screen.getByRole("group", { name: "Best reply" })).getByText("Checkmate")).toBeTruthy();
});

it("keeps a pasted game and the selected move across navigation", async () => {
  const view = render(<QuickReview/>);
  await screen.findByText("Paste PGN");
  click("Paste PGN");
  fireEvent.change(screen.getByLabelText("PGN"), { target: { value: samplePgn } });
  click("Review PGN");
  click("Start review");
  click("Next move");
  view.rerender(<QuickReview visible={false}/>);
  view.rerender(<QuickReview/>);
  await screen.findByRole("heading", { name: "1... e5" });
  expect(screen.queryByLabelText("Game summary")).toBeNull();
});
