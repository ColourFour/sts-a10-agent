import { explore, useCounterplay } from "./Counterplay";
import { useState } from "react";
import type { Move } from "chess.js";
import { ArrowRight, Check, Lightbulb, RotateCcw, X } from "lucide-react";
import { ReviewBoard } from "./ReviewBoard";
import { line, names, play, reason, solutionTip, strongAlternative } from "./reviewTools";
import type { IndividualGameReviewMove as RatedMove } from "./chessIndividualGameReview";
import { writePersonalDrillReview } from "./chessPersonalStore";
import { blip } from "../../sound";

function idFor(m: RatedMove) {
  return "replay:" + m.gameUrl + ":" + m.ply + ":" + m.sideToMove;
}

export function Rehearsal({ moves, leave }: { moves: RatedMove[]; leave: () => void }) {
  const [queue, setQueue] = useState(moves);
  const [attempts, setAttempts] = useState(0);
  const [hint, setHint] = useState(false);
  const [shown, reveal] = useState(false);
  const [feedback, say] = useState("");
  const [answer, accept] = useState<Move | null>(null);
  const [clean, setClean] = useState(0);
  const [fixed, setFixed] = useState(0);
  const [view, show] = useState(0);
  const [again, repeat] = useState(false);
  const counter = useCounterplay();
  const m = queue[0];
  if (!m)
    return (
      <section className="rv-complete">
        <div className="rv-halo">
          <Check size={46} />
        </div>
        <h2>Set complete</h2>
        <p>
          {clean} on the first try · {fixed} after practice
        </p>
        <button className="rv-primary" onClick={leave}>
          Back to the game
        </button>
        <button
          onClick={() => {
            setQueue(moves);
            setClean(0);
            setFixed(0);
          }}
        >
          Play again
        </button>
      </section>
    );
  const best = play(m.fenBefore, m.bestMove)!;
  const solution = answer || best;
  const continuation = m.topLines.find((t) => t.move === solution.lan)?.line ?? [solution.lan];
  const steps = line(m.fenBefore, continuation, 4);
  const display = (answer || shown) && view > 0 ? steps[view - 1] : counter.visible;
  const retry = attempts > 0 || hint || shown;
  function attempt(move: Move) {
    if (answer || shown || counter.attempt) return;
    if (move.san.endsWith("#") || move.lan === m.bestMove || strongAlternative(m, move.lan)) {
      const assisted = retry;
      accept(move);
      show(1);
      blip("win");
      say(move.lan === m.bestMove ? "That’s the move." : "That works too.");
      if (!m.gameUrl.startsWith("#")) writePersonalDrillReview(idFor(m), assisted ? "needs-review" : "solved");
      if (!assisted) {
        if (again) setFixed((n) => n + 1);
        else setClean((n) => n + 1);
      }
      return;
    }
    blip("bounce");
    counter.reset(explore(move, m));
    setAttempts((n) => n + 1);
    if (!m.gameUrl.startsWith("#")) writePersonalDrillReview(idFor(m), "failed");
  }
  function next() {
    if (shown || retry) {
      repeat(true);
    } else {
      repeat(false);
      setQueue((q) => q.slice(1));
    }
    setAttempts(0);
    setHint(false);
    accept(null);
    say("");
    show(0);
    reveal(false);
  }
  return (
    <section className="rv-work rv-practice">
      <div className="rv-board-wrap">
        <ReviewBoard
          key={m.ply + "-" + again + "-" + view}
          fen={display?.after ?? m.fenBefore}
          mark={display?.lan}
          onMove={attempt}
          disabled={!!answer || shown || !!counter.attempt}
          black={m.sideToMove === "black"}
          hint={hint && !answer && !shown && !counter.attempt ? best.from : undefined}
        />
      </div>
      <div className="rv-drill">
        <div className="rv-row">
          <b>
            Practice · {moves.length - queue.length + 1} / {moves.length}
          </b>
          <button onClick={leave} aria-label="End practice">
            <X size={19} />
          </button>
        </div>
        <div className="rv-track">
          {moves.map((v, i) => (
            <i
              key={v.ply}
              className={i < moves.length - queue.length + (answer && !retry ? 1 : 0) ? "done" : ""}
            />
          ))}
        </div>
        {!answer && !shown ? (
          <>
            <h2>
              {counter.attempt ? "What happens next?" : again ? "Play it from memory" : m.sideToMove === "white" ? "White to move" : "Black to move"}
            </h2>
            {counter.controls || <p>{again ? "Same position. Find it without the hint." : "Choose a piece, then its destination."}</p>}
            {hint && (
              <p className="rv-hint">
                Look at the {names[best.piece]} on {best.from}.
              </p>
            )}
            {!!attempts && (
              <div className="rv-row">
                {!hint ? (
                  <button onClick={() => { counter.reset(); setHint(true); }}>
                    <Lightbulb size={16} />
                    Hint
                  </button>
                ) : (
                  <button
                    onClick={() => {
                      counter.reset();
                      reveal(true);
                      show(1);
                    }}
                  >
                    Show the move
                  </button>
                )}
              </div>
            )}
          </>
        ) : (
          <>
            <h2 className="rv-success">{shown ? "Try " + best.san : feedback}</h2>
            <p>{solutionTip(solution, m)}</p>
            {m.playedMoveUci !== solution.lan && m.punishmentLines[0] && (
              <p>
                You played {m.playedMove}. {reason(play(m.fenAfter, m.punishmentLines[0].move), "They")}
              </p>
            )}
            <div className="rv-variation">
              {steps.map((v, i) => (
                <button key={i} aria-pressed={view === i + 1} onClick={() => show(i + 1)}>
                  {v.san}
                </button>
              ))}
            </div>
            <button className="rv-primary" onClick={next}>
              {shown || retry ? (
                <>
                  <RotateCcw size={17} />
                  Prove it
                </>
              ) : (
                <>
                  {queue.length > 1 ? "Next position" : "Finish set"}
                  <ArrowRight size={17} />
                </>
              )}
            </button>
          </>
        )}
      </div>
    </section>
  );
}
