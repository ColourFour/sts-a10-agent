import { useEffect, useRef } from "react";
import { Chess, type Move } from "chess.js";
import type { IndividualGameReviewMove as RatedMove } from "./chessIndividualGameReview";
import type { ExtractedGameMovePosition } from "./chessPgnPositionExtraction";
import type { EngineEvaluation } from "./chessReportTypes";
import { line } from "./reviewTools";
import { scoreText, whiteScore } from "./Scorecard";

type ReviewLine = {
  name: string;
  startPly: number;
  steps: Pick<Move, "after" | "lan" | "san">[];
  score: EngineEvaluation;
  empty?: string;
};

export type Preview = { row: number; step: number };

export function reviewLines(
  moves: ExtractedGameMovePosition[],
  move: RatedMove,
  next?: RatedMove,
): ReviewLine[] {
  const { ply, fenBefore, fenAfter, sideToMove, playedMoveUci, topLines } = move;
  const alternative = topLines.find(t => t.move !== playedMoveUci);
  const best = alternative?.line.length ? alternative.line : alternative ? [alternative.move] : [];
  // Quiet moves don't get a separate reply search. The next position's
  // principal variation is rooted at exactly the same board.
  const reply = move.punishmentLines[0] ?? (next?.fenBefore === fenAfter ? next.topLines[0] : undefined);
  const replies = reply ? (reply.line.length ? reply.line : [reply.move])
    : topLines.find(t => t.move === playedMoveUci)?.line.slice(1) ?? [];
  const after = whiteScore(move.evalAfter, sideToMove);
  return [
    {
      name: "Game",
      startPly: ply - 1,
      steps: moves.slice(ply - 1).map(m => ({ san: m.playedMove, after: m.fenAfter, lan: m.playedMoveUci })),
      score: after,
    },
    {
      name: "Best alternative",
      startPly: ply - 1,
      steps: line(fenBefore, best, best.length),
      score: whiteScore(alternative?.evaluation ?? move.evalBefore, sideToMove),
      empty: !alternative && new Chess(fenBefore).moves().length === 1 ? "Only legal move" : "No alternative analyzed",
    },
    {
      name: "Best reply",
      startPly: ply,
      steps: line(fenAfter, replies, replies.length),
      score: reply ? whiteScore(reply.evaluation, sideToMove === "white" ? "black" : "white") : after,
      empty: move.playedMove.endsWith("#") ? "Checkmate" : !replies.length && new Chess(fenAfter).isGameOver()
        ? "Draw" : "No reply analyzed",
    },
  ];
}

export function ReviewLines({ lines, preview, select }: {
  lines: ReviewLine[];
  preview: Preview | null;
  select: (preview: Preview) => void;
}) {
  const selected = useRef<HTMLButtonElement>(null);
  const activeStrip = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const strip = activeStrip.current;
    if (!strip) return;
    const button = selected.current;
    if (!button) {
      strip.scrollLeft = 0;
      return;
    }
    if (strip.contains(document.activeElement)) button.focus({ preventScroll: true });
    if (button.offsetLeft < strip.scrollLeft || button.offsetLeft + button.offsetWidth > strip.scrollLeft + strip.clientWidth)
      strip.scrollLeft = button.offsetLeft - (strip.clientWidth - button.offsetWidth) / 2;
  }, [preview]);

  return (
    <div className="rv-lines">
      {lines.map(({ name, score, steps, empty }, row) => (
        <div key={name} className="rv-line" role="group" aria-label={name} data-active={row === preview?.row}>
          <div className="rv-row">
            <strong>{name}</strong>
            {!!steps.length && <span>{scoreText(score)}</span>}
          </div>
          {steps.length ? (
            <div className="rv-line-steps" ref={row === preview?.row ? activeStrip : null}>
              {steps.map(({ san }, i) => {
                const active = row === preview?.row && preview.step === i + 1;
                return (
                  <button key={i} ref={active ? selected : null} aria-pressed={active}
                    tabIndex={active || (i === 0 && (row !== preview?.row || !preview.step)) ? 0 : -1}
                    onClick={() => select({ row, step: i + 1 })}>
                    {san}
                  </button>
                );
              })}
            </div>
          ) : <small>{empty}</small>}
        </div>
      ))}
    </div>
  );
}
