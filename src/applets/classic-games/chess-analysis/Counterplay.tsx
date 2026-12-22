import { Chess, type Move } from "chess.js";
import { useEffect, useState } from "react";
import type { IndividualGameReviewMove } from "./chessIndividualGameReview";
import { createStockfishEngine } from "./chessStockfishEngine";
import { line, reason, settings } from "./reviewTools";

export type Attempt = { move: Move; replies: Move[]; status: string; pending: boolean };

export function explore(move: Move, rated: IndividualGameReviewMove): Attempt {
  const pos = new Chess(move.after);
  if (pos.isGameOver()) return { move, replies: [], pending: false, status: pos.isCheckmate() ? "Checkmate" : "Draw" };
  const mate = pos.moves({ verbose: true }).find(v => v.san.endsWith("#"));
  const known = move.lan === rated.playedMoveUci ? rated.punishmentLines[0]?.line : undefined;
  const variation = known ?? rated.topLines.find(v => v.move === move.lan)?.line.slice(1) ?? [];
  const replies = mate ? [mate] : line(move.after, variation, 5);
  return { move, replies, status: "", pending: !replies.length };
}

// Keep a search tied to the exact position the student played, even if
// they retry, reveal the answer or leave before the worker responds.
export function useCounterplay() {
  const [attempt, set] = useState<Attempt | null>(null);
  const [index, jump] = useState(0);
  useEffect(() => {
    if (!attempt?.pending) return;
    const engine = createStockfishEngine();
    const controller = new AbortController();
    const { signal } = controller;
    async function search() {
      let replies: Move[] = [];
      try {
        await engine.initialize();
        if (signal.aborted) return;
        const [best] = await engine.analyzeTopMoves(attempt!.move.after, { ...settings, lineCount: 1, signal });
        if (best) replies = line(attempt!.move.after, best.line.length ? best.line : [best.move], 5);
      } catch {
        // Offer an explicitly labelled legal example if Stockfish is offline.
      } finally {
        engine.dispose();
      }
      if (signal.aborted) return;
      const status = replies.length ? "" : "Example reply · engine unavailable";
      if (!replies.length) {
        const options = new Chess(attempt!.move.after).moves({ verbose: true });
        const reply = options.find(m => m.captured) ?? options.find(m => m.san.includes("+")) ?? options[0];
        if (reply) replies = [reply];
      }
      set({ ...attempt!, replies, status, pending: false });
    }
    void search();
    return () => { controller.abort(); engine.dispose(); };
  }, [attempt]);
  useEffect(() => {
    if (!attempt?.replies.length) return;
    const timer = window.setTimeout(() => jump(1), 850);
    return () => clearTimeout(timer);
  }, [attempt]);
  function reset(value: Attempt | null = null) { set(value); jump(0); }
  const steps = attempt ? [attempt.move, ...attempt.replies] : [];
  return { attempt, reset, visible: steps[index], controls: attempt && (
    <>
      <div className="rv-try" aria-live="polite">
        {attempt.move.san} · {attempt.pending ? "Finding the reply…" : attempt.status || reason(attempt.replies[0], "They")}
      </div>
      <div className="rv-variation" aria-label="Your line">
        {steps.map((m,i) => <button key={i} aria-pressed={index === i} onClick={() => jump(i)}>{m.san}</button>)}
      </div>
      <button onClick={() => reset()}>Try again</button>
    </>
  ) };
}
