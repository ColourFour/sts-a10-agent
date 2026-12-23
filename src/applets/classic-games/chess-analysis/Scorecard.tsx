import { Fragment } from "react";
import { evaluationToExpectedPoints, individualClassificationOrder, type IndividualGameReviewReport as Report } from "./chessIndividualGameReview";
import type { EngineEvaluation } from "./chessReportTypes";
import type { PersonalChessGame as Game } from "./chessPersonalTypes";
import { MoveBadge } from "./MoveBadge";
import { PieceArt } from "../../../components/chess/PieceArt";
import { label } from "./reviewTools";

const sides = ["white", "black"] as const;
type Side = typeof sides[number];

export function player(game: Game, side: Side) {
  const mine = side === game.playerColor;
  const header = side === "white" ? /^\[White\s+"([^"]+)"\]/im : /^\[Black\s+"([^"]+)"\]/im;
  const name = mine ? game.pgn.match(header)?.[1] : game.opponentUsername;
  return {
    name: name && name !== "?" ? name : mine ? "You" : "Opponent",
    rating: mine ? game.playerRatingAfterGame : game.opponentRating,
    accuracy: mine ? game.chessComAccuracy : game.opponentAccuracy,
  };
}

// A rough one-game estimate, shrunk toward the player's known rating for
// short samples. Avoid presenting a short forced sequence as a rating test.
export function performance(score: number | null, prior: number | null, decisions: number) {
  if (score == null || decisions < 8) return "—";
  const fromScore = Math.max(100, Math.min(3000, 1000 + 45 * (score - 70)));
  const weight = decisions / (decisions + 24);
  const estimate = prior && prior > 0 ? prior + weight * (fromScore - prior) : fromScore;
  return "≈" + Math.round(estimate / 50) * 50;
}
function grade(score: number | null) {
  return score == null ? "—" : score >= 95 ? "A+" : score >= 90 ? "A" : score >= 80 ? "B" : score >= 70 ? "C" : score >= 60 ? "D" : "E";
}

export function Scorecard({ game, report, go }: { game: Game; report: Report | null; go: (ply:number) => void }) {
  const players = sides.map(side => {
    const { name, rating, accuracy } = player(game, side);
    const local = report?.summary[side === "white" ? "whiteAccuracy" : "blackAccuracy"] ?? null;
    const decisions = report?.moves.filter(m => m.sideToMove === side && m.classification !== "book" && m.topLines.length > 1).length ?? 0;
    const score = accuracy ?? (report?.incomplete ? null : local);
    return { side, name, rating, score, local, decisions, published: accuracy != null };
  });
  return (
    <section className="scorecard" aria-label="Game summary">
      <div className="comparison">
        <b>Players</b>
        {players.map(p => <div key={p.side} className="side-name">
          <PieceArt piece={{ type: "k", color: p.side === "white" ? "w" : "b" }} />
          <b>{p.name}</b>
          <small>{p.side === "white" ? "White" : "Black"}{p.rating ? " · " + p.rating : ""}</small>
        </div>)}
        <b>Accuracy</b>
        {players.map(p => <div key={p.side} className="big-score">
          <b>{p.score?.toFixed(1) ?? "—"}</b>
          <small>{p.published ? game.gameUrl.startsWith("#") ? "Archive" : "Chess.com" : "Estimate"}</small>
        </div>)}
        <span>Game rating</span>
        {players.map(p => <b key={p.side}>{grade(p.score)}</b>)}
        <span>Est. Elo</span>
        {players.map(p => <b key={p.side}>{performance(p.score,p.rating,p.decisions)}</b>)}
      </div>
      <div className="comparison breakdown" aria-label="Move counts by side">
        {individualClassificationOrder.map(c => (
          <Fragment key={c}>
            <span><MoveBadge grade={c}/>{c[0].toUpperCase() + c.slice(1)}</span>
            {players.map(({side}) => {
              const n = report?.summary[side === "white" ? "whiteCounts" : "blackCounts"][c];
              const first = report?.moves.find(m => m.sideToMove === side && m.classification === c);
              return first ? <button key={side} onClick={() => go(first.ply)}
                aria-label={side + " " + c + " moves: " + n + ". Go to " + label(first)}>{n}</button>
                : <span key={side} className="no-moves">{n ?? "—"}</span>;
            })}
          </Fragment>
        ))}
      </div>
      <details><summary>How ratings work</summary>
        <p>Published accuracy takes priority. Stockfish estimates missing scores and grades each move. Select a count to jump to the first example.</p>
        <p>The game grade uses accuracy. A+ starts at 95, A at 90, B at 80, C at 70 and D at 60. Lower scores get E.</p>
        <p>Estimated Elo is a rough single-game comparison. It anchors 70% at 1000, adjusts by 45 per percentage point and blends in the player’s rating. It needs eight decisions outside the opening book. It isn’t a measured skill rating.</p>
        {report && <p>Local accuracy · White {players[0].local?.toFixed(1) ?? "—"} · Black {players[1].local?.toFixed(1) ?? "—"}</p>}
      </details>
    </section>
  );
}

// Stockfish scores in the report are relative to the player making the move.
// Keep the sign fixed to White even when the viewer flips the board.
export function whiteScore(evaluation: EngineEvaluation, side: Side): EngineEvaluation {
  return side === "white" ? evaluation : { ...evaluation, value: -evaluation.value };
}

export function scoreText(score: EngineEvaluation) {
  const sign = score.value > 0 ? "+" : "-";
  if (score.type === "mate") return sign + "M" + Math.abs(score.value);
  const pawns = Math.round(Math.abs(score.value) / 10) / 10;
  return pawns ? sign + pawns : "0.0";
}

export function EvaluationBar({ score, black, checkmate, variation }: {
  score?: EngineEvaluation;
  black: boolean;
  checkmate: boolean;
  variation: boolean;
}) {
  const white = score ? evaluationToExpectedPoints(score) : 50;
  // Begin in gray and reach full black and white at a three-pawn advantage.
  const intensity = !score ? 0 : score.type === "mate" ? 1 : Math.min(1, Math.abs(score.value) / 300);
  const text = !score ? "—" : checkmate ? (white > 50 ? "1-0" : "0-1") : scoreText(score);
  const leader = white > 50 ? "White" : "Black";
  const description = !score ? "Evaluation unavailable" : checkmate ? leader + " wins by checkmate"
    : score.type === "mate" ? leader + " has mate in " + Math.abs(score.value)
    : text === "0.0" ? "Equal position" : leader + " ahead, " + text;
  const name = variation && !checkmate ? "Line evaluation" : "Position evaluation";
  return (
    <div className={"eval-bar" + (black ? " flipped" : "")} role="meter" aria-label={name}
      aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(white)} aria-valuetext={description}
      title={name + " · " + description} style={{ backgroundColor: score ? `hsl(210 4% ${44 - intensity * 40}%)` : "hsl(210 5% 67%)" }}>
      <div className="eval-white" style={{ height: white + "%", backgroundColor: `hsl(210 5% ${67 + intensity * 33}%)` }} />
      <b className={white < 50 ? "black-lead" : "white-lead"}>{text}</b>
    </div>
  );
}

export function EvaluationGraph({ report, ply, total, position, go }: {
  report: Report;
  ply: number;
  total: number;
  position: string;
  go: (ply: number) => void;
}) {
  if (!report.moves.length) return null;
  const points = report.moves.map(m => [100 * m.ply / total, m.sideToMove === "white" ? 100-m.expectedPointAfter : m.expectedPointAfter]);
  const path = "M0 50 " + points.map(([x,y]) => "L" + x + " " + y).join(" ");
  const critical = report.moves.reduce((a,b) => a.expectedPointLoss >= b.expectedPointLoss ? a : b);
  return <div className="eval-graph">
    <div className="eval-history">
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
        <path d={path+" L100 100 L0 100Z"} fill="#fff"/>
        <path d="M0 50H100" stroke="#87919b" strokeDasharray="2 2"/>
        <path d={path} fill="none" stroke="#929aa4" strokeWidth="2" vectorEffect="non-scaling-stroke"/>
        <path d={`M${100 * ply / total} 0V100`} stroke="#3488fa" strokeWidth="3" vectorEffect="non-scaling-stroke"/>
      </svg>
      <input type="range" min={0} max={total} value={ply} onChange={e => go(e.currentTarget.valueAsNumber)}
        aria-label="Game evaluation by move" aria-valuetext={position} title="Jump to a position" />
    </div>
    {critical.expectedPointLoss > 5 && <button onClick={() => go(critical.ply)}>Biggest swing · {label(critical)} →</button>}
  </div>;
}
