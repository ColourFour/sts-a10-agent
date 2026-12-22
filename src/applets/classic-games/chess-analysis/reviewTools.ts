import { Chess, type Move } from "chess.js";
import type { PersonalChessGame as Game } from "./chessPersonalTypes";
import type { IndividualGameReviewMove as RatedMove } from "./chessIndividualGameReview";
import { individualKeyClassifications, evaluationToExpectedPoints } from "./chessIndividualGameReview";
import {
  type ChessComApiGame,
  type ChessComArchiveListResponse,
  type ChessComArchiveResponse,
} from "./chessComApi";
import { normalizePersonalChessComGames } from "./chessPersonalImport";
import { importPersonalChessGames, writePersonalChessSyncMeta } from "./chessPersonalStore";
import { saveConfiguredChessComUsername } from "./chessPersonalConfig";
import type { EngineEvaluation } from "./chessReportTypes";

export const names: Record<string, string> = {
  q: "queen",
  k: "king",
  n: "knight",
  b: "bishop",
  r: "rook",
  p: "pawn",
};
// The time limit is a ceiling. Allow slower devices to reach the same
// depth as a desktop before the timer terminates a search.
export const settings = { depth: 10, moveTimeMs: 1500, lineCount: 5 };
export function play(fen: string, uci: string) {
  try {
    const board = new Chess(fen);
    return board.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
  } catch {
    return null;
  }
}
export const label = (m: { moveNumber: number; playedMove: string; sideToMove: string }) =>
  m.moveNumber + (m.sideToMove === "white" ? ". " : "... ") + m.playedMove;
export const result = (game: Game) =>
  ({ win: "Win", draw: "Draw", loss: "Loss", other: "Game" })[game.normalizedResult];
export const rating = (move: RatedMove) =>
  move.playedMove.endsWith("#")
    ? "Checkmate"
    : {
        book: "Book",
        tricky: "Tricky",
        best: "Best",
        good: "Good",
        excellent: "Excellent",
        great: "Great",
        brilliant: "Brilliant",
        inaccuracy: "Inaccuracy",
        miss: "Missed chance",
        mistake: "Mistake",
        blunder: "Blunder",
      }[move.classification];
export function line(fen: string, moves: string[], limit = 4) {
  const out: Move[] = [];
  for (const uci of moves.slice(0, limit)) {
    const m = play(fen, uci);
    if (!m) break;
    out.push(m);
    fen = m.after;
  }
  return out;
}
export function reason(m: Move | undefined | null, who: string) {
  if (!m) return "";
  if (m.san.endsWith("#")) return who + " can checkmate with " + m.san + ".";
  if (m.captured)
    return (
      who + " can take the " + names[m.captured] + " on " + m.to + (m.san.endsWith("+") ? " with check." : ".")
    );
  if (m.san.endsWith("+")) return who + " can give check with " + m.san + ".";
  return who + " can play " + m.san + ".";
}
export function why(m: RatedMove) {
  const bad = individualKeyClassifications.has(m.classification);
  const played = play(m.fenBefore, m.playedMoveUci);
  const best = play(m.fenBefore, m.bestMove);
  const reply = line(m.fenAfter, m.punishmentLines[0]?.line ?? [], 1)[0];
  const who = m.isPlayerMove ? "Your opponent" : "You";
  if (!bad) {
    if (played?.san.endsWith("#")) return "Checkmate.";
    if (m.classification === "book") return "This position is in the opening book.";
    if (m.classification === "tricky") return "This move set a trap. The reply gave up the advantage.";
    if (m.bestMove === m.playedMoveUci) return "Stockfish picked this move too.";
    if (played?.captured)
      return "Took the " + names[played.captured] + " on " + played.to + " without giving up much.";
    return "Close to the strongest line.";
  }
  if (reply?.san.endsWith("#") || reply?.captured || reply?.san.includes("+")) return reason(reply, who);
  if (best?.san.endsWith("#")) return best.san + " was checkmate.";
  if (best?.captured) return best.san + " takes the " + names[best.captured] + " on " + best.to + ".";
  if (m.evalAfter.type === "mate" && m.evalAfter.value < 0)
    return who + " can force mate in " + Math.abs(m.evalAfter.value) + ".";
  return reply ? reason(reply, who) : "Compare the two lines on the board.";
}
export function formatEval(e: EngineEvaluation) {
  if (e.type === "mate") return e.value > 0 ? "Mate in " + e.value : "Mated in " + Math.abs(e.value);
  return (e.value > 0 ? "+" : "") + (e.value / 100).toFixed(1);
}
export function chooseDrills(moves: RatedMove[]) {
  const mine = moves.filter(
    (m) =>
      m.isPlayerMove &&
      m.bestMove &&
      play(m.fenBefore, m.bestMove) &&
      new Chess(m.fenBefore).moves().length > 1,
  );
  const missed = mine
    .filter((m) => individualKeyClassifications.has(m.classification) && m.playedMoveUci !== m.bestMove)
    .sort((a, b) => b.expectedPointLoss - a.expectedPointLoss);
  return missed.length ? missed : mine.sort((a, b) => b.topLineExpectedGap - a.topLineExpectedGap).slice(0, 3);
}
export function strongAlternative(m: RatedMove, uci: string) {
  const alt = m.topLines.find((entry) => entry.move === uci);
  if (!alt) return false;
  if (alt.evaluation.type === "mate" && alt.evaluation.value < 0) return false;
  if (
    alt.evaluation.type === "cp" &&
    m.evalBefore.type === "cp" &&
    m.evalBefore.value - alt.evaluation.value > 35
  )
    return false;
  if (m.evalBefore.type === "mate" && m.evalBefore.value > 0)
    return (
      alt.evaluation.type === "mate" && alt.evaluation.value > 0 && alt.evaluation.value <= m.evalBefore.value
    );
  return evaluationToExpectedPoints(m.evalBefore) - evaluationToExpectedPoints(alt.evaluation) <= 1.5;
}
export function mistakeTip(move: Move, rated: RatedMove) {
  const original = move.lan === rated.playedMoveUci;
  const reply = original
    ? rated.punishmentLines[0]?.move
    : rated.topLines.find((t) => t.move === move.lan)?.line[1];
  const mate = new Chess(move.after).moves({ verbose: true }).find((m) => m.san.endsWith("#"));
  if (mate) return reason(mate, "They");
  if (reply) return reason(play(move.after, reply), "They");
  const tactic = rated.punishmentLines[0]?.move;
  const danger = tactic && play(move.after, tactic);
  if (danger && (danger.captured || danger.san.endsWith("+"))) return reason(danger, "They");
  if (original) return "That’s what you played. Find a stronger move.";
  const best = play(rated.fenBefore, rated.bestMove);
  if (best?.san.endsWith("#")) return "You have mate in one.";
  if (best?.san.endsWith("+")) return "Look for a check.";
  if (best?.captured) return "Look for a capture.";
  return "Find a stronger move. Try a hint if you’re stuck.";
}
export function solutionTip(move: Move, rated: RatedMove) {
  const reply = rated.punishmentLines[0]?.move;
  const threat = reply ? play(rated.fenAfter, reply) : null;
  if (move.san.endsWith("#")) return move.san + " is checkmate.";
  if (threat?.san.endsWith("#") && !new Chess(move.after).moves().some((v) => v.endsWith("#")))
    return move.san + " stops mate on " + threat.to + ".";
  if (move.captured)
    return move.san + " takes the " + names[move.captured] + (move.san.endsWith("+") ? " with check." : ".");
  if (move.san.endsWith("+")) return move.san + " puts the king in check.";
  if (move.isKingsideCastle() || move.isQueensideCastle()) return "Castling brings the rook into play.";
  if (threat?.captured && move.from === threat.to)
    return move.san + " moves the " + names[move.piece] + " away from the attack.";
  const follow = rated.topLines.find((t) => t.move === move.lan)?.line;
  const moves = follow ? line(rated.fenBefore, follow, 3) : [];
  if (moves.length >= 3)
    return "If they play " + moves[1].san + ", you can follow up with " + moves[2].san + ".";
  return move.san + " is one of the strongest moves here.";
}
export const samplePgn =
  '[White "Guest"]\n[Black "You"]\n[Result "1-0"]\n\n1. e4 e5 2. Qh5 Nc6 3. Bc4 Nf6 4. Qxf7# 1-0';
export function fromPgn(pgn: string, color: Game["playerColor"], sample = false): Game {
  const chess = new Chess();
  chess.loadPgn(pgn.trim());
  if (!chess.history().length) throw new Error("No moves");
  const h = chess.getHeaders();
  const white = color === "white";
  const score = h.Result;
  const outcome =
    score === "1/2-1/2"
      ? "draw"
      : score === "1-0" || score === "0-1"
        ? (score === "1-0") === white
          ? "win"
          : "loss"
        : "other";
  let hash = 17;
  for (const ch of pgn) hash = (Math.imul(hash, 31) + ch.charCodeAt(0)) >>> 0;
  const id = (sample ? "example" : "pgn") + "-" + hash + "-" + color;
  const now = new Date(),
    opponent = white ? h.Black : h.White;
  return {
    gameId: id,
    gameUrl: "#" + id,
    pgn,
    playerColor: color,
    opponentUsername: opponent && opponent !== "?" ? opponent : "Opponent",
    endDate: h.Date?.match(/^\d{4}\.\d{2}\.\d{2}$/)
      ? h.Date.replaceAll(".", "-")
      : now.toISOString().slice(0, 10),
    importedAt: now.toISOString(),
    endTimestamp: sample
      ? 1
      : Math.floor(
          (Date.parse(
            (h.UTCDate || h.Date || "").replaceAll(".", "-") + "T" + (h.UTCTime || "00:00:00") + "Z",
          ) || now.getTime()) / 1000,
        ),
    eco: h.ECO ?? null,
    opening: h.Opening ?? null,
    rules: "chess",
    timeClass: "other",
    rawTimeClass: null,
    normalizedResult: outcome,
    result: outcome === "other" ? "unknown" : outcome,
    moveCount: Math.ceil(chess.history().length / 2),
    opponentRating: Number(white ? h.BlackElo : h.WhiteElo) || null,
    playerRatingAfterGame: Number(white ? h.WhiteElo : h.BlackElo) || null,
    rated: false,
    ratingChange: null,
    termination: null,
    timeControl: null,
  };
}

// File/paste imports live in the tab. For an archive, infer the side from each game's headers.
export function pgnBatch(source: string, handle: string, side: Game["playerColor"]) {
  const username = handle.trim().toLowerCase();
  const chunks = source
    .trim()
    .replace(/\r\n?/g, "\n")
    .split(/\n(?=\[Event\s+")/i);
  const games: Game[] = [];
  const seen = new Set<string>();
  let skipped = 0;
  for (const pgn of chunks) {
    let color = side;
    if (chunks.length > 1) {
      const white = pgn.match(/^\[White\s+"([^"]+)"\]/im)?.[1].toLowerCase();
      const black = pgn.match(/^\[Black\s+"([^"]+)"\]/im)?.[1].toLowerCase();
      if (username && username === white) color = "white";
      else if (username && username === black) color = "black";
      else {
        skipped++;
        continue;
      }
    }
    try {
      const game = fromPgn(pgn.trim(), color);
      if (!seen.has(game.gameUrl)) games.push(game);
      seen.add(game.gameUrl);
    } catch {
      skipped++;
    }
  }
  if (!games.length)
    throw new Error(
      chunks.length > 1
        ? "Check your username against the White and Black tags."
        : "Paste one complete PGN with its moves.",
    );
  return { games: games.sort((a, b) => b.endTimestamp - a.endTimestamp), skipped };
}
// A monthly Chess.com JSON export includes color-specific accuracies that are
// missing from PGN files. Keep manual imports in the tab, separate from sync.
export function archiveBatch(text: string, handle: string) {
  let archive: unknown;
  try {
    archive = JSON.parse(text);
  } catch {
    throw new Error("Copy the whole monthly archive, including the braces.");
  }
  if (!archive || typeof archive !== "object" || !("games" in archive) || !Array.isArray(archive.games)) {
    throw new Error("Use a monthly Chess.com games archive.");
  }
  const username = handle.trim().toLowerCase();
  if (!username) throw new Error("Enter your Chess.com username.");
  const raw: ChessComApiGame[] = [];
  for (const item of archive.games) {
    if (
      typeof item?.url !== "string" ||
      !/^https:\/\/www\.chess\.com\/game\/(live|daily)\/[a-z0-9-]+\/?$/i.test(item.url) ||
      typeof item.pgn !== "string" ||
      !Number.isSafeInteger(item.end_time) ||
      typeof item.white?.username !== "string" ||
      typeof item.black?.username !== "string"
    )
      continue;
    raw.push(item);
  }
  const games = normalizePersonalChessComGames(raw, username)
    .reverse()
    .map((game) => ({
      ...game,
      gameUrl: "#archive-" + game.gameId + "-" + game.playerColor,
      gameId: "archive-" + game.gameId + "-" + game.playerColor,
    }));
  if (!games.length) throw new Error("No standard games for this username in the archive.");
  return { games, skipped: archive.games.length - games.length };
}

// Monthly JSON stays temporary, even if the same game is also in the
// saved account. Only deduplicate the list displayed in the current tab.
export function mergeReviewGames(previous: Game[], incoming: Game[]) {
  const temporary = incoming[0]?.gameUrl.startsWith("#");
  const identity = (game: Game) => {
    if (game.gameUrl.startsWith("#")) return game.gameUrl;
    return "#archive-" + game.gameId + "-" + game.playerColor;
  };
  const seen = new Set(incoming.map(identity));
  return [
    ...incoming,
    ...previous.filter((game) => (temporary || game.gameUrl.startsWith("#")) && !seen.has(identity(game))),
  ];
}

export class ArchiveError extends Error {
  constructor(
    message: string,
    readonly status?: number,
  ) {
    super(message);
  }
}
async function readArchive<T>(url: string, where: string): Promise<T> {
  try {
    return await requestArchive<T>(url, where);
  } catch (error) {
    // A failed connection or gateway can recover on a second request.
    // Do not retry throttling, access errors, bad input or malformed JSON.
    if (
      !(error instanceof TypeError) &&
      !(error instanceof ArchiveError && [502, 503, 504].includes(error.status ?? 0))
    )
      throw error;
    await new Promise((resolve) => setTimeout(resolve, 750));
    try {
      return await requestArchive<T>(url, where);
    } catch (retryError) {
      if (retryError instanceof TypeError)
        throw new ArchiveError("Couldn’t reach Chess.com for " + where + ".");
      throw retryError;
    }
  }
}
async function requestArchive<T>(url: string, where: string): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 25000);
  try {
    const response = await fetch(url, {
      // A later game review can add scores without changing the PGN.
      cache: "no-store",
      credentials: "omit",
      referrerPolicy: "no-referrer",
      signal: controller.signal,
    });
    if (response.status === 404) throw new ArchiveError("Chess.com couldn’t find " + where + ".", 404);
    if (response.status === 429) throw new ArchiveError("Chess.com is busy. Try again in a few minutes.", 429);
    if (!response.ok)
      throw new ArchiveError("Chess.com returned " + response.status + " for " + where + ".", response.status);
    return await response.json();
  } catch (e) {
    if (e instanceof ArchiveError || (e instanceof TypeError && !controller.signal.aborted)) throw e;
    if (e instanceof SyntaxError) throw new ArchiveError("Chess.com returned an unreadable " + where + ".");
    throw new ArchiveError(
      "Couldn’t reach Chess.com for " + where + (controller.signal.aborted ? " in time." : "."),
    );
  } finally {
    clearTimeout(timer);
  }
}
export function monthPath(delta = 0) {
  const d = new Date();
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() - delta, 1))
    .toISOString()
    .slice(0, 7)
    .replace("-", "/");
}
export async function importHistory(
  handle: string,
  all: boolean,
  progress: (s: string) => void,
  notice: (s: string) => void = () => {},
) {
  const username = handle.trim().toLowerCase();
  if (!/^[a-z0-9_-]+$/.test(username)) throw new ArchiveError("Enter a Chess.com username.");
  const prefix = "https://api.chess.com/pub/player/" + username + "/games/";
  let urls: string[];
  try {
    const { archives } = await readArchive<ChessComArchiveListResponse>(
      prefix + "archives",
      "the archive list",
    );
    if (!Array.isArray(archives)) throw new ArchiveError("Chess.com returned an unreadable archive list.");
    urls = (all ? archives : archives.slice(-3)).slice().reverse();
  } catch (e) {
    if (all || !(e instanceof ArchiveError) || e.status) throw e;
    urls = [0, 1, 2].map((n) => prefix + monthPath(n));
    notice("The archive list was unavailable. Checked the last three calendar months.");
  }
  const raw: ChessComApiGame[] = [];
  const loaded: string[] = [];
  let issue: ArchiveError | undefined;
  for (const [i, url] of urls.entries()) {
    if (!url.toLowerCase().startsWith(prefix) || !/^\d{4}\/\d{2}$/.test(url.slice(prefix.length)))
      throw new ArchiveError("Unexpected archive address.");
    progress("Importing " + url.slice(-7) + " · " + (i + 1) + "/" + urls.length + "…");
    try {
      const data = await readArchive<ChessComArchiveResponse>(url, url.slice(-7));
      if (!Array.isArray(data.games)) throw new ArchiveError("No game data for " + url.slice(-7) + ".");
      for (const entry of data.games) raw.push(entry);
      loaded.push(url);
    } catch (e) {
      if (!(e instanceof ArchiveError)) throw e;
      issue ??= e;
      if (e.status === 429 || e.status === 403 || (!loaded.length && i > 0)) break;
    }
  }
  if (issue && !raw.length) throw issue;
  if (issue) notice("Imported " + loaded.length + " of " + urls.length + " months. " + issue.message);
  progress("Sorting games…");
  const games = normalizePersonalChessComGames(raw, username);
  if (!games.length) return [];
  const saved = await importPersonalChessGames(games);
  saveConfiguredChessComUsername(username);
  writePersonalChessSyncMeta({
    username,
    archiveUrls: loaded.reverse(),
    importedGameCount: saved.totalCount,
    lastError: issue?.message ?? null,
    lastSyncedAt: new Date().toISOString(),
  });
  return games;
}
