/** @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { ChessComAnalysisPanel } from "./ChessComAnalysisPanel";
import { readConfiguredChessComUsername } from "./chessPersonalConfig";
import { normalizePersonalChessComGames, playerName } from "./chessPersonalImport";
import { importPersonalChessGames, readPersonalChessGames, writePersonalDrillReview, replacePersonalChessMistakes, readPersonalDrillReviews } from "./chessPersonalStore";
import { buildIndividualGameReviewCacheKey } from "./chessIndividualGameReview";
import { dashboardFile, importHistory, settings } from "./reviewTools";

const url = "https://www.chess.com/game/live/101";
const prefix = "https://api.chess.com/pub/player/alpha/games/";
const pgn = `[Event "Rated Blitz"]
[White "Alpha"]
[Black "Beta"]
[Link "${url}"]
[Result "1-0"]
[ECOUrl "https://www.chess.com/openings/Kings-Pawn-Opening-1...e5"]
[TimeControl "300"]

1. e4 e5 2. Nf3 Nc6 1-0`;
const entry = {
  url, pgn, white: { username: "Alpha", rating: 1250, result: "win" },
  black: { username: "Beta", rating: 1300, result: "resigned" },
  rated: true, time_class: "blitz", rules: "chess",
  accuracies: { white: 81.2, black: 48.1 }, end_time: 1797652800,
};
const ok = (data: unknown) => ({ ok: true, status: 200, json: async () => data });
const change = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
const submit = () => fireEvent.click(screen.getByRole("button", { name: "Import games" }));
beforeEach(() => {
  window.history.replaceState({}, "", "#/applets/chess-com-analysis/dashboard");
});
afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it("imports the newest active months once, reports a gap, and keeps the previous player after a rate limit", async () => {
  const archives = ["2026/01","2026/03","2026/08","2026/12","2026/12"].map(month => prefix + month);
  const fetch = vi.fn()
    .mockResolvedValueOnce(ok({ archives }))
    .mockResolvedValueOnce(ok({ games: [entry, entry, null, {...entry, rules: "chess960"}, { url: "bad" }] }))
    .mockResolvedValueOnce({ ok: false, status: 404 })
    .mockResolvedValueOnce(ok({ games: [] }))
    .mockResolvedValueOnce({ ok: false, status: 429 });
  vi.stubGlobal("fetch", fetch);
  render(<ChessComAnalysisPanel />);
  expect((screen.getByLabelText("Chess.com username") as HTMLInputElement).value).toBe("");
  change("Chess.com username", "Alpha");
  submit();
  await screen.findByText("81.2%");
  expect(screen.getByRole("status").textContent).toContain("2 of 3 months");
  expect(fetch.mock.calls.map(([url]) => url)).toEqual([prefix + "archives", archives[3], archives[2], archives[1]]);
  expect(await readPersonalChessGames()).toHaveLength(1);
  change("Chess.com username", "Nobody");
  submit();
  expect((await screen.findByRole("alert")).textContent).toContain("Still showing Alpha");
  expect(readConfiguredChessComUsername()).toBe("alpha");
  expect(screen.queryByText(/Importing…/)).toBeNull();
  expect(screen.getByText("81.2%")).toBeTruthy();
  expect(screen.getByLabelText("Paste PGN or JSON")).toBeTruthy();
  expect(fetch).toHaveBeenCalledTimes(5);
});

it("keeps old games, scores, practice and review keys separate for both sides of one game", async () => {
  const [a] = normalizePersonalChessComGames([entry], "Alpha");
  const [b] = normalizePersonalChessComGames([entry], "Beta");
  expect(playerName({ ...a, playerUsername: undefined })).toBe("Alpha");
  expect(a.opening).toBe("Kings Pawn Opening");
  await importPersonalChessGames([{ ...a, playerUsername: undefined }]);
  await importPersonalChessGames([b]);
  await importPersonalChessGames(dashboardFile(pgn, "alpha").games);
  expect(await readPersonalChessGames()).toHaveLength(2);
  expect(buildIndividualGameReviewCacheKey({game:a,settings})).not.toEqual(buildIndividualGameReviewCacheKey({game:b,settings}));
  writePersonalDrillReview("replay:" + url + ":3:white", "solved");
  render(<ChessComAnalysisPanel />);
  await screen.findByLabelText("Saved player");
  change("Saved player", "Alpha");
  await screen.findByText("81.2%");
  expect(screen.getByText("1 / 1")).toBeTruthy();
  change("Saved player", "Beta");
  await screen.findByText("48.1%");
  expect(screen.queryByText("1 / 1")).toBeNull();
  fireEvent.click(screen.getByRole("button", {name:"Review game"}));
  await waitFor(() => expect(screen.getByRole("heading", {name:"Loss vs Alpha"})).toBeTruthy());
});

it("rejects unrelated, invalid and duplicate file entries and infers the side", () => {
  const wrong = pgn.replace("Alpha", "Unknown");
  const bad = pgn.replace("Nf3", "Nf9");
  const file = dashboardFile([pgn, pgn, wrong, bad].join("\r\n\r\n"), "Alpha");
  expect(file.skipped).toBe(3);
  expect(file.games[0]).toMatchObject({timeClass:"blitz", playerColor:"white", gameUrl:url});
  const json = dashboardFile(JSON.stringify({ games: [entry, {...entry, url:url+"3", pgn:bad}, null] }), "Beta");
  expect(json.skipped).toBe(2);
  expect(json.games[0]).toMatchObject({chessComAccuracy:48.1, playerColor:"black"});
  expect(() => dashboardFile(pgn, "nobody")).toThrow(/No playable/);
  expect(() => dashboardFile("{", "Alpha")).toThrow(/archive/);
});

it("handles an entire 46-month history in order and stops immediately on a rate limit", async () => {
  const archives = Array.from({length:46}, (_,i) => prefix + new Date(Date.UTC(2023,i,1)).toISOString().slice(0,7).replace("-", "/"));
  const fetch = vi.fn(async (url: string) => url.endsWith("archives") ? ok({archives}) :
    ok({games:[{...entry, url:entry.url + archives.indexOf(url)}]}));
  vi.stubGlobal("fetch", fetch);
  await importHistory("Alpha", true, vi.fn());
  expect(fetch.mock.calls.slice(1).map(([url]) => url)).toEqual(archives.slice().reverse());
  expect(await readPersonalChessGames()).toHaveLength(46);
  fetch.mockClear().mockResolvedValueOnce(ok({ archives })).mockResolvedValueOnce(ok({games:[entry]}))
    .mockResolvedValueOnce({...ok({}), ok:false, status:429});
  const notice = vi.fn();
  await importHistory("Alpha", true, vi.fn(), notice);
  expect(fetch).toHaveBeenCalledTimes(3);
  expect(notice).toHaveBeenCalledWith(expect.stringContaining("1 of 46"));
  expect(await readPersonalChessGames()).toHaveLength(47);
});

it("never reports success on storage exhaustion or consumes another player's archive", async () => {
  const fetch = vi.fn().mockResolvedValueOnce(ok({archives:[prefix.replace("alpha", "beta") + "2026/07"]}))
    .mockResolvedValueOnce(ok({archives:[prefix+"2026/12"]})).mockResolvedValueOnce(ok({ games:[entry] }));
  vi.stubGlobal("fetch", fetch);
  await expect(importHistory("Alpha", true, vi.fn())).rejects.toThrow(/Unexpected archive/);
  expect(fetch).toHaveBeenCalledTimes(1);
  vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {throw new DOMException("Quota", "QuotaExceededError")});
  render(<ChessComAnalysisPanel />);
  change("Chess.com username", "alpha");
  submit();
  expect((await screen.findByRole("alert")).textContent).toContain("storage");
  expect(readConfiguredChessComUsername()).toBe("");
  expect(await readPersonalChessGames()).toHaveLength(0);
});

it("paginates after filtering and still finds a game outside the first 50 rows", async () => {
  const games = Array.from({length:55}, (_,i) => ({...entry, url:url+i, end_time:entry.end_time+i,
    black:{...entry.black, username:i === 0 ? "Oldest" : "Beta"}}));
  await importPersonalChessGames(normalizePersonalChessComGames(games,"alpha"));
  window.history.replaceState({}, "", "#/applets/chess-com-analysis/games");
  render(<ChessComAnalysisPanel />);
  await screen.findByText("1–50 of 55");
  expect(screen.queryByText("Oldest")).toBeNull();
  fireEvent.click(screen.getByRole("button", {name:"Next"}));
  expect(screen.getByText("51–55 of 55")).toBeTruthy();
  expect(screen.getByText("Oldest")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", {name:"Previous"}));
  change("Search opponent","Oldest");
  expect(screen.getByText("Oldest")).toBeTruthy();
  expect(screen.queryByText("Beta")).toBeNull();
});

it("retains import progress when the player visits a different page", async () => {
  let finish!: (data: unknown) => void;
  const fetch = vi.fn().mockResolvedValueOnce(ok({archives:[prefix + "2026/12"]}))
    .mockReturnValueOnce(new Promise(resolve => { finish = resolve; }));
  vi.stubGlobal("fetch", fetch);
  render(<ChessComAnalysisPanel />);
  change("Chess.com username","Alpha");
  submit();
  await screen.findByText(/Importing 2026/);
  fireEvent.click(screen.getByRole("button", {name:"Games"}));
  fireEvent.click(screen.getByRole("button", {name:"Dashboard"}));
  expect(screen.getByText(/Importing 2026/)).toBeTruthy();
  finish(ok({games:[entry]}));
  await screen.findByText("81.2%");
  expect(fetch).toHaveBeenCalledTimes(2);
});

it("checks rapid drills on the board, shows the mate threat, and excludes assisted solves", async () => {
  const { Chess } = await import("chess.js");
  const board = new Chess();
  board.loadPgn("1. e4 e5 2. Qh5 Nc6 3. Bc4 Nf6 *");
  const fenAfter = board.fen();
  board.undo();
  const [game] = normalizePersonalChessComGames([{...entry,time_class:"rapid"}],"Beta");
  await importPersonalChessGames([game]);
  await replacePersonalChessMistakes([{
    id:"101:3:g8f6", bestMove:"g7g6", bestReply:"h5f7", centipawnLoss:100025, createdAt:game.importedAt,
    date:game.endDate, evalAfter:{type:"mate",value:-1}, evalBefore:{type:"cp",value:25}, evalDrop:100025,
    fenAfter, fenBefore:board.fen(), gameId:"101", gameUrl:url, leakTag:"king-safety",
    moveNumber:3, playedMove:"Nf6", playedMoveUci:"g8f6", playerColor:"black",sideToMove:"black",
    source:"stockfish-lite-single",timeClass:"rapid"
  }]);
  window.history.replaceState({}, "", "#/applets/chess-com-analysis/drills");
  render(<ChessComAnalysisPanel />);
  await screen.findByText("0 of 1 solved");
  const click = (name:string) => fireEvent.click(screen.getByRole("button",{name}));
  click("g8 black knight");
  click("f6 empty");
  expect(screen.getByText(/was your game move/)).toBeTruthy();
  click("g7 black pawn");
  click("g6 empty");
  expect(screen.getByText(/White can checkmate with Qxf7#/)).toBeTruthy();
  expect(screen.queryByText(/100025 cp/)).toBeNull();
  expect(readPersonalDrillReviews()["101:3:g8f6"].status).toBe("needs-review");
  expect(screen.getByText("0 of 1 solved")).toBeTruthy();
});
