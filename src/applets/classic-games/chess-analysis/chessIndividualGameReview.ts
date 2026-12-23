import { openingBookEntries } from "./chessOpenings.generated";
import { backupReview, recentReview } from "./chessReviewBackup";
import { Chess } from "chess.js";
import type { ExtractedGameMovePosition } from "./chessPgnPositionExtraction";
import { extractGameMovePositions } from "./chessPgnPositionExtraction";
import type { PersonalChessGame } from "./chessPersonalTypes";
import type { ChessPlayerColor, EngineEvaluation } from "./chessReportTypes";
import type { SelectedDayAnalysisProgress, SelectedDayAnalysisSettings } from "./chessSelectedDayAnalysis";
import type { ChessStockfishEngine, StockfishTopMove } from "./chessStockfishEngine";

export type IndividualReviewPerspective = "account" | "black" | "both" | "white";

export type IndividualMoveClassification =
  | "best"
  | "blunder"
  | "book"
  | "brilliant"
  | "excellent"
  | "good"
  | "great"
  | "inaccuracy"
  | "miss"
  | "tricky"
  | "mistake";

export type IndividualGameReviewSettings = {
  depth: number;
  lineCount: number;
  moveTimeMs: number;
};

export type IndividualClassificationCounts = Record<IndividualMoveClassification, number>;

export type IndividualGameReviewMove = ExtractedGameMovePosition & {
  accuracy: number;
  bestMove: string;
  centipawnLoss: number;
  classification: IndividualMoveClassification;
  evalAfter: EngineEvaluation;
  evalBefore: EngineEvaluation;
  expectedPointAfter: number;
  expectedPointBefore: number;
  expectedPointLoss: number;
  punishmentLines: StockfishTopMove[];
  sacrificedMaterialCp: number;
  topLineExpectedGap: number;
  topLines: StockfishTopMove[];
};

export type IndividualGameReviewSummary = {
  accountAccuracy: number | null;
  accountColor: ChessPlayerColor;
  blackAccuracy: number | null;
  blackCounts: IndividualClassificationCounts;
  classificationCounts: IndividualClassificationCounts;
  keyMoveCount: number;
  totalAnalyzedMoves: number;
  whiteAccuracy: number | null;
  whiteCounts: IndividualClassificationCounts;
};

export type IndividualGameReviewReport = {
  cacheKey: string;
  completedAt: string;
  gameId: string;
  gameUrl: string;
  incomplete: boolean;
  moves: IndividualGameReviewMove[];
  settings: IndividualGameReviewSettings;
  skippedMoves: {
    moveNumber: number;
    playedMove: string;
    ply: number;
    reason: string;
  }[];
  source: "stockfish-lite-single";
  summary: IndividualGameReviewSummary;
};

export const individualClassificationOrder: IndividualMoveClassification[] = [
  "brilliant",
  "great",
  "tricky",
  "book",
  "best",
  "excellent",
  "good",
  "inaccuracy",
  "mistake",
  "miss",
  "blunder",
];

export const individualKeyClassifications = new Set<IndividualMoveClassification>([
  "blunder",
  "inaccuracy",
  "miss",
  "mistake",
]);

const reviewCachePrefix = "sts2.chessComAnalysis.individualGameReview.v2";
const mateCentipawn = 100000;
const pieceValues: Record<string, number> = {
  b: 330,
  k: 0,
  n: 320,
  p: 100,
  q: 900,
  r: 500,
};

function canUseLocalStorage(): boolean {
  return typeof window !== "undefined" && Boolean(window.localStorage);
}

function clampWholeNumber(value: number, min: number, max: number, fallback: number): number {
  if (!Number.isFinite(value)) {
    return fallback;
  }

  return Math.min(max, Math.max(min, Math.round(value)));
}

export function normalizeIndividualGameReviewSettings(settings: SelectedDayAnalysisSettings): IndividualGameReviewSettings {
  return {
    depth: clampWholeNumber(settings.depth, 1, 18, 10),
    lineCount: 5,
    moveTimeMs: clampWholeNumber(settings.moveTimeMs, 100, 3000, 400),
  };
}

function cacheSegment(value: string): string {
  return value.replace(/[^a-z0-9_-]+/gi, "_").slice(0, 160) || "game";
}

export function buildIndividualGameReviewCacheKey({
  game,
  settings,
}: {
  game: PersonalChessGame;
  settings: IndividualGameReviewSettings;
}): string {
  return [
    reviewCachePrefix,
    cacheSegment(game.gameId || game.gameUrl),
    `t${game.endTimestamp}`,
    `d${settings.depth}`,
    `m${settings.moveTimeMs}`,
    `l${settings.lineCount}`,
    game.playerColor,
  ].join(".");
}

// Cache the expensive engine work. Derive scores again when loading so
// that older reports also benefit from scoring changes.
export function rescoreReview(report: IndividualGameReviewReport): IndividualGameReviewReport {
  const bookEnd = lastBookPly(report.moves);
  const moves = report.moves.map((move, i) => {
    const prev = report.moves[i - 1], next = report.moves[i + 1];
    const sacrificedMaterialCp = offeredMaterial(move);
    const grade = gradeMove({ ...move, sacrificedMaterialCp }, move.ply <= bookEnd, prev?.fenAfter === move.fenBefore ? prev : undefined);
    const adjacent = next && next.fenBefore === move.fenAfter;
    // A quiet alternative that leaves just one defence and elicits a
    // losing reply. Do not award a trap for a losing move or forced reply.
    if (adjacent && grade.classification === "excellent" && move.expectedPointAfter >= 45 &&
        move.expectedPointAfter <= 60 && next.topLineExpectedGap >= 20 && next.expectedPointLoss >= 25) {
      grade.classification = "tricky";
    }
    const punishmentLines = individualKeyClassifications.has(grade.classification)
      ? move.punishmentLines.length ? move.punishmentLines : adjacent ? next.topLines.slice(0, 3) : []
      : [];
    return { ...move, ...grade, sacrificedMaterialCp, punishmentLines };
  });
  const summary = summarizeIndividualGameReview({ accountColor: report.summary.accountColor, moves });
  return { ...report, moves, summary };
}

export function readCachedIndividualGameReview(cacheKey: string): IndividualGameReviewReport | null {
  try {
    const cached = recentReview(cacheKey);
    if (cached) return rescoreReview(cached);
    if (!canUseLocalStorage()) return null;
    const value = window.localStorage.getItem(cacheKey);
    if (value) return rescoreReview(JSON.parse(value));
    // Older keys were shared by both opponents. Only reuse a matching perspective.
    const side = cacheKey.match(/\.(white|black)$/)?.[1];
    if (!side) return null;
    const legacy = window.localStorage.getItem(cacheKey.slice(0, -side.length - 1));
    if (!legacy) return null;
    const report: IndividualGameReviewReport = JSON.parse(legacy);
    return report.summary.accountColor === side ? rescoreReview({ ...report, cacheKey }) : null;
  } catch {
    return null;
  }
}

export function writeCachedIndividualGameReview(cacheKey: string, report: IndividualGameReviewReport): void {
  if (report.incomplete || report.gameUrl.startsWith("#")) return;
  try {
    if (canUseLocalStorage() && !recentReview(cacheKey)) {
      window.localStorage.setItem(cacheKey, JSON.stringify(report));
      return;
    }
  } catch {
    // Fall through to a cache that does not use the localStorage quota.
  }
  void backupReview(report);
}

// Compare reached positions, so transpositions count. Only extend through
// a named position when the intervening moves are sound and contiguous.
const positionKey = (fen: string) => fen.split(" ").slice(0, 4).join(" ");
const bookPositions = new Set(openingBookEntries.map(e => positionKey(e.fen)));
function lastBookPly(moves: IndividualGameReviewMove[]) {
  if (moves[0]?.fenBefore !== new Chess().fen()) return 0;
  let last = 0;
  for (const [i,m] of moves.entries()) {
    if (m.ply !== i + 1 || m.ply > 24 || m.expectedPointLoss > 6 || m.playedMove.endsWith("#")) break;
    if (bookPositions.has(positionKey(m.fenAfter))) last = m.ply;
  }
  return last;
}

function sameMove(left: string, right: string): boolean {
  return left.trim().toLowerCase() === right.trim().toLowerCase();
}

function evaluationToCentipawns(evaluation: EngineEvaluation): number {
  return evaluation.type === "mate" ? Math.sign(evaluation.value || 1) * mateCentipawn : evaluation.value;
}

function reverseEvaluation(evaluation: EngineEvaluation): EngineEvaluation {
  return {
    type: evaluation.type,
    value: -evaluation.value,
  };
}

export function evaluationToExpectedPoints(evaluation: EngineEvaluation): number {
  if (evaluation.type === "mate") {
    return evaluation.value > 0 ? 100 : 0;
  }

  return 100 / (1 + Math.exp(-evaluation.value / 250));
}

export function expectedPointLoss(before: EngineEvaluation, after: EngineEvaluation): number {
  return Math.max(0, evaluationToExpectedPoints(before) - evaluationToExpectedPoints(after));
}

export function accuracyFromExpectedPointLoss(loss: number): number {
  if (!Number.isFinite(loss)) {
    return 0;
  }

  // Local decay scale in expected-result percentage points.
  return 100 * Math.exp(-Math.max(0, loss) / 8.5);
}

function materialBalance(fen: string, side: ChessPlayerColor): number {
  const placement = fen.split(" ")[0] ?? "";
  let total = 0;

  for (const char of placement) {
    if (char === "/") {
      continue;
    }

    if (Number.isInteger(Number(char))) {
      continue;
    }

    const value = pieceValues[char.toLowerCase()] ?? 0;
    const isWhitePiece = char === char.toUpperCase();
    const isMoverPiece = side === "white" ? isWhitePiece : !isWhitePiece;
    total += isMoverPiece ? value : -value;
  }

  return total;
}

function offeredMaterial(move: IndividualGameReviewMove) {
  const pv = move.topLines[0]?.line ?? [];
  if (pv[0] !== move.playedMoveUci || !pv[1] || move.expectedPointBefore > 82) return 0;
  const board = new Chess(move.fenAfter);
  try {
    const reply = board.move(pv[1]);
    if (!reply.captured || reply.to !== pv[0].slice(2, 4) || reply.captured === "p") return 0;
    for (const uci of pv.slice(2, 5)) {
      if (!board.move(uci).captured) { board.undo(); break; }
    }
    return Math.max(0, materialBalance(move.fenBefore, move.sideToMove) - materialBalance(board.fen(), move.sideToMove));
  } catch { return 0; }
}

function topLineExpectedGap(topLines: StockfishTopMove[]): number {
  if (topLines.length < 2) {
    return 0;
  }

  return Math.max(
    0,
    evaluationToExpectedPoints(topLines[0].evaluation) - evaluationToExpectedPoints(topLines[1].evaluation),
  );
}

export function classifyIndividualMove({
  bestMove,
  centipawnLoss,
  evalAfter,
  evalBefore,
  expectedPointLoss: loss,
  playedMoveUci,
  inBook,
  missedReply,
  sacrificedMaterialCp: sacrificed,
  topLineExpectedGap: lineGap,
}: {
  bestMove: string;
  centipawnLoss: number;
  evalAfter: EngineEvaluation;
  evalBefore: EngineEvaluation;
  expectedPointLoss: number;
  playedMoveUci: string;
  ply: number;
  inBook?: boolean;
  missedReply?: boolean;
  sacrificedMaterialCp: number;
  topLineExpectedGap: number;
}): IndividualMoveClassification {
  const isEngineMove = bestMove ? sameMove(bestMove, playedMoveUci) : false;
  const isNearBest = isEngineMove || loss <= 1.25 || centipawnLoss <= 18;
  const beforeCp = evaluationToCentipawns(evalBefore);
  const afterCp = evaluationToCentipawns(evalAfter);
  const beforeExpected = evaluationToExpectedPoints(evalBefore);
  const afterExpected = evaluationToExpectedPoints(evalAfter);

  if (inBook && loss <= 6) return "book";
  if (isNearBest && sacrificed >= 250 && afterExpected >= 45 && centipawnLoss <= 28) return "brilliant";
  if (isEngineMove && lineGap >= 10 && beforeExpected >= 40 && beforeExpected <= 82) return "great";
  if (isEngineMove || loss <= 0.5) return "best";
  if (afterCp >= 250 && centipawnLoss > 120) return "good";
  if (loss <= 3.5) return "excellent";
  if (loss <= 6) return "good";
  if (missedReply && loss >= 14 && beforeExpected >= 55) return "miss";
  if (beforeCp >= 200 && afterCp >= -80 && afterCp <= 50 && centipawnLoss >= 150) return "miss";
  if (loss >= 25 || (evalAfter.type === "mate" && afterCp < 0 && beforeCp > -mateCentipawn)) return "blunder";
  if (loss >= 8.5 || centipawnLoss >= 220) return "mistake";
  return "inaccuracy";
}

type MoveEvidence = Pick<IndividualGameReviewMove,
  "bestMove" | "evalBefore" | "evalAfter" | "playedMoveUci" | "ply" |
  "sacrificedMaterialCp" | "topLineExpectedGap" | "topLines"
>;

// Keep the raw evaluation and point loss available for the board and stats.
// Use the same evidence for the local grade, practice queue and accuracy,
// including when reloading an older review.
function gradeMove(move: MoveEvidence, inBook = false, previous?: IndividualGameReviewMove) {
  const { evalBefore, evalAfter, bestMove, playedMoveUci, topLines } = move;
  const matched = !!bestMove && sameMove(bestMove, playedMoveUci);
  const centipawnLoss = matched ? 0 : Math.max(0, evaluationToCentipawns(evalBefore) - evaluationToCentipawns(evalAfter));
  const loss = matched ? 0 : expectedPointLoss(evalBefore, evalAfter);
  let penalty = loss;

  // At shallow depth, a new search after a move can disagree with the
  // original search. Credit close alternatives compared at the same depth,
  // unless the reply exposes a larger loss or a forced mate.
  if (!matched && evalBefore.type === "cp" && evalAfter.type === "cp" && centipawnLoss <= 100) {
    const candidate = topLines.find((line) => sameMove(line.move, playedMoveUci))?.evaluation;
    if (candidate?.type === "cp" && Math.abs(evalBefore.value - candidate.value) <= 30) {
      penalty = Math.min(penalty, expectedPointLoss(evalBefore, candidate));
    }
  }

  // Converting a big lead by a slower route is still a good move. Ease
  // into the cap as the remaining advantage approaches +2.50 pawns.
  if (evalAfter.type === "cp" && evalAfter.value > 0) {
    penalty = Math.min(penalty, 3.5 + Math.max(0, 250 - evalAfter.value) / 5);
  }
  // A further fall in an already lost position conveys less than a
  // swing near equality. Keep the raw grade and forced mates intact.
  const deficit = evalBefore.type === "cp" && evalAfter.type === "cp"
    ? Math.min(1, Math.max(0, (-evalBefore.value - 200) / 200)) : 0;
  const classification = classifyIndividualMove({
    ...move, centipawnLoss, expectedPointLoss: penalty, inBook,
    missedReply: !!previous && previous.expectedPointLoss >= 14,
  });
  return {
    accuracy: accuracyFromExpectedPointLoss(penalty * (1 - 0.25 * deficit)),
    centipawnLoss,
    classification,
    expectedPointLoss: loss,
  };
}

function emptyClassificationCounts(): IndividualClassificationCounts {
  return individualClassificationOrder.reduce(
    (counts, classification) => ({
      ...counts,
      [classification]: 0,
    }),
    {} as IndividualClassificationCounts,
  );
}

function averageAccuracy(moves: IndividualGameReviewMove[]): number | null {
  if (moves.length === 0) {
    return null;
  }

  // Discount routine conversions, but restore weight if the move
  // throws away the lead. One expected point near equality is ~10 cp.
  // Forced replies convey little information about playing strength.
  const power = 0.5;
  let sum = 0, totalWeight = 0;
  for (const move of moves) {
    const lead = evaluationToCentipawns(move.evalBefore) - 10 * move.expectedPointLoss;
    const conversion = Math.min(1, Math.max(0, (lead - 50) / 200));
    const forced = move.topLines.length === 1 && new Chess(move.fenBefore).moves().length === 1;
    const weight = (forced ? 0.25 : 1) * (1 - 0.4 * conversion);
    sum += weight * move.accuracy ** power;
    totalWeight += weight;
  }
  return Math.round((sum / totalWeight) ** (1 / power) * 10) / 10;
}

function countsForMoves(moves: IndividualGameReviewMove[]): IndividualClassificationCounts {
  const counts = emptyClassificationCounts();
  for (const move of moves) {
    counts[move.classification] += 1;
  }
  return counts;
}

export function summarizeIndividualGameReview({
  accountColor,
  moves,
}: {
  accountColor: ChessPlayerColor;
  moves: IndividualGameReviewMove[];
}): IndividualGameReviewSummary {
  const whiteMoves = moves.filter((move) => move.sideToMove === "white");
  const blackMoves = moves.filter((move) => move.sideToMove === "black");
  const accountMoves = moves.filter((move) => move.sideToMove === accountColor);

  return {
    accountAccuracy: averageAccuracy(accountMoves),
    accountColor,
    blackAccuracy: averageAccuracy(blackMoves),
    blackCounts: countsForMoves(blackMoves),
    classificationCounts: countsForMoves(moves),
    keyMoveCount: moves.filter((move) => individualKeyClassifications.has(move.classification)).length,
    totalAnalyzedMoves: moves.length,
    whiteAccuracy: averageAccuracy(whiteMoves),
    whiteCounts: countsForMoves(whiteMoves),
  };
}

function progressMoveLabel(position: ExtractedGameMovePosition): string {
  return `${position.moveNumber}${position.sideToMove === "black" ? "..." : "."} ${position.playedMove}`;
}

export async function analyzeIndividualGameReview({
  engine,
  game,
  onProgress,
  settings,
  signal,
}: {
  engine: ChessStockfishEngine;
  game: PersonalChessGame;
  onProgress?: (progress: SelectedDayAnalysisProgress) => void;
  settings: IndividualGameReviewSettings;
  signal?: AbortSignal;
}): Promise<IndividualGameReviewReport> {
  const cacheKey = buildIndividualGameReviewCacheKey({ game, settings });
  const positions = extractGameMovePositions(game);
  const moves: IndividualGameReviewMove[] = [];
  const skippedMoves: IndividualGameReviewReport["skippedMoves"] = [];

  if (positions.length === 0) {
    return {
      cacheKey,
      completedAt: new Date().toISOString(),
      gameId: game.gameId,
      gameUrl: game.gameUrl,
      incomplete: true,
      moves,
      settings,
      skippedMoves,
      source: "stockfish-lite-single",
      summary: summarizeIndividualGameReview({ accountColor: game.playerColor, moves }),
    };
  }

  onProgress?.({ current: 0, message: "Initializing individual game review.", total: positions.length });
  await engine.initialize();

  for (const [index, position] of positions.entries()) {
    if (signal?.aborted) {
      break;
    }

    onProgress?.({
      current: index,
      message: `Reviewing ${progressMoveLabel(position)}.`,
      total: positions.length,
    });

    try {
      const topLines = await engine.analyzeTopMoves(position.fenBefore, {
        depth: settings.depth,
        lineCount: settings.lineCount,
        moveTimeMs: settings.moveTimeMs,
        signal,
      });
      // Terminal positions have no bestmove for the UCI worker to return.
      const end = new Chess(position.fenAfter);
      const terminal = end.isGameOver();
      const after = terminal
        ? { evaluation: end.isCheckmate() ? { type: "mate" as const, value: -1 } : { type: "cp" as const, value: 0 } }
        : await engine.analyzeFen(position.fenAfter, {
        depth: settings.depth,
        moveTimeMs: settings.moveTimeMs,
        signal,
      });
      const bestMove = topLines[0]?.move ?? "";
      const evalBefore = topLines[0]?.evaluation;
      const evalAfter = reverseEvaluation(after.evaluation);
      if (!evalBefore) {
        throw new Error("Stockfish did not return a top move.");
      }

      const evidence = {
        ...position,
        bestMove,
        evalAfter,
        evalBefore,
        sacrificedMaterialCp: 0,
        topLineExpectedGap: topLineExpectedGap(topLines),
        topLines,
      };
      const grade = gradeMove(evidence);
      let punishmentLines: StockfishTopMove[] = [];
      if (!terminal && individualKeyClassifications.has(grade.classification) && !signal?.aborted) {
        try {
          punishmentLines = await engine.analyzeTopMoves(position.fenAfter, {
            depth: settings.depth,
            lineCount: 3,
            moveTimeMs: settings.moveTimeMs,
            signal,
          });
        } catch {
          punishmentLines = [];
        }
      }

      moves.push({
        ...evidence,
        ...grade,
        expectedPointAfter: evaluationToExpectedPoints(evalAfter),
        expectedPointBefore: evaluationToExpectedPoints(evalBefore),
        punishmentLines,
      });
    } catch (error) {
      if (signal?.aborted) {
        break;
      }

      skippedMoves.push({
        moveNumber: position.moveNumber,
        playedMove: position.playedMove,
        ply: position.ply,
        reason: error instanceof Error ? error.message : "Could not review move.",
      });
    }
  }

  const report = rescoreReview({
    cacheKey,
    completedAt: new Date().toISOString(),
    gameId: game.gameId,
    gameUrl: game.gameUrl,
    incomplete: Boolean(signal?.aborted) || skippedMoves.length > 0 || moves.length < positions.length,
    moves,
    settings,
    skippedMoves,
    source: "stockfish-lite-single",
    summary: summarizeIndividualGameReview({ accountColor: game.playerColor, moves }),
  });

  if (!signal?.aborted && !game.gameUrl.startsWith("#")) {
    writeCachedIndividualGameReview(cacheKey, report);
  }

  onProgress?.({
    current: positions.length,
    message: signal?.aborted ? "Individual game review stopped." : "Individual game review complete.",
    total: positions.length,
  });

  return report;
}
