import { Medal, Pause, Play, RotateCcw, Trophy } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { coverStyle, games } from "../collection";
import { getHighScores, recordHighScore } from "../gameScoring";
import { HighScorePanel } from "../GameUi";
import { blip } from "../sound";
import { Drift, Invaders, Wing } from "./flight";
import { Blocks, Orbit, Rally, Snake } from "./reflex";
import type { Key, Run } from "./renderer";

type Config = {
  make: () => Run;
  targets: [number, number, number];
  goal: string;
  tip: string;
  controls: Partial<Record<Key, string>>;
};
const sides = { left: "Left", right: "Right" };
export const cabinets: Record<string, Config> = {
  "star-drift": {
    targets: [50, 150, 300],
    make: () => new Drift(),
    goal: "Blast the asteroids. Stay in one piece.",
    tip: "Hold fire and sweep your aim. Fly off an edge to reappear on the other side.",
    controls: { left: "Turn left", right: "Turn right", up: "Thrust", action: "Fire" },
  },
  "sector-invaders": {
    targets: [180, 480, 1200],
    make: () => new Invaders(),
    goal: "Keep the fleet above the defense line.",
    tip: "Hold fire and dodge the pink shots. Clear a wave for 250 extra points.",
    controls: { ...sides, action: "Fire" },
  },
  "wing-dash": {
    targets: [3, 10, 25],
    make: () => new Wing(),
    goal: "Fly through the gaps for one point each.",
    tip: "Tap the sky to flap. Let go early so the bird can fall into the next gap.",
    controls: { action: "Flap" },
  },
  "neon-snake": {
    targets: [50, 150, 300],
    make: () => new Snake(),
    goal: "Collect sparks without hitting a wall or your tail.",
    tip: "Each spark adds 10 points and speeds you up. Swipe to steer or queue two quick turns.",
    controls: { left: "Left", up: "Up", down: "Down", right: "Right" },
  },
  "block-stack": {
    targets: [200, 700, 1500],
    make: () => new Blocks(),
    goal: "Fill rows before the stack reaches the top.",
    tip: "The outline marks your landing spot. Clear two rows together for 400 points, three for 900.",
    controls: { left: "Left", up: "Rotate", right: "Right", down: "Soft drop", action: "Drop" },
  },
  "brick-breaker": {
    targets: [200, 600, 1250],
    make: () => new Rally("brick"),
    goal: "Smash the wall without losing the ball.",
    tip: "Drag to aim. Catch with the edge for a sharp rebound. Each brick earns 25 points, a clear adds 250.",
    controls: sides,
  },
  "paddle-pop": {
    targets: [160, 500, 1000],
    make: () => new Rally("bubble"),
    goal: "Burst the bubbles for 20 points each.",
    tip: "Drag the paddle. The ball cuts through bubbles, so aim along a row. A clean sweep adds 200.",
    controls: sides,
  },
  "wall-pong": {
    targets: [3, 10, 20],
    make: () => new Rally("wall"),
    goal: "Return every shot against the neon wall.",
    tip: "Drag vertically to move. Hit near the middle to flatten the angle. Each return picks up speed.",
    controls: { up: "Up", down: "Down" },
  },
  "super-hexagon": {
    targets: [50, 150, 300],
    make: () => new Orbit(),
    goal: "Thread the open gaps as the rings close in.",
    tip: "Get into position early and hold still until the whole ring has passed. Earn 10 points a second.",
    controls: sides,
  },
};
const keyMap: Record<string, Key> = {
  a: "left",
  d: "right",
  w: "up",
  s: "down",
  arrowleft: "left",
  arrowright: "right",
  arrowup: "up",
  arrowdown: "down",
  " ": "action",
};
const labels = { left: "← A", right: "→ D", up: "↑ W", down: "↓ S", action: "Space" };
type Phase = "ready" | "running" | "paused" | "over";
function Cabinet({ id }: { id: string }) {
  const game = games.find((entry) => entry.id === id)!;
  const { make, goal, tip, controls, targets } = cabinets[id];
  const canvas = useRef<HTMLCanvasElement>(null);
  const [phase, setPhase] = useState<Phase>("ready");
  const [score, setScore] = useState(0);
  const [best, setBest] = useState(() => getHighScores(id));
  const [finish, setFinish] = useState("Game over");
  const action = useRef({
    toggle() {},
    reset() {},
    press(_k: Key) {},
    release(_k: Key) {},
    point(_x: number, _y: number) {},
  });
  const swipe = useRef([0, 0]);
  useEffect(() => {
    const ctx = canvas.current?.getContext("2d");
    if (!ctx) return;
    let run = make(),
      mode: Phase = "ready",
      raf = 0,
      prev = 0,
      carry = 0,
      displayed = 0;
    const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
    function state(p: Phase) {
      mode = p;
      setPhase(p);
      run.keys.clear();
      cancelAnimationFrame(raf);
      if (p === "running") {
        prev = performance.now();
        raf = requestAnimationFrame(frame);
      }
    }
    function frame(now: number) {
      if (mode !== "running") return;
      carry += Math.max(0, Math.min(0.06, (now - prev) / 1000));
      prev = now;
      while (carry >= 1 / 120 && !run.over) {
        run.update(1 / 120);
        carry -= 1 / 120;
      }
      run.render(ctx!);
      if (displayed !== run.score) {
        displayed = run.score;
        setScore(displayed);
      }
      if (run.over) {
        const record = run.score > (getHighScores(id, 1)[0]?.score ?? 0);
        setFinish(run.won ? "Stage clear" : record ? "New best!" : "Game over");
        setBest(recordHighScore({ gameId: id, score: run.score, settings: "standard" }));
        blip(run.won || record ? "win" : "lose");
        state("over");
      } else raf = requestAnimationFrame(frame);
    }
    function reset() {
      state("ready");
      carry = displayed = 0;
      setScore(0);
      run = make();
      run.reduced = reduced;
    }
    function toggle() {
      if (mode === "running") {
        state("paused");
        return;
      }
      if (mode === "over") reset();
      state("running");
      blip("coin");
    }
    function press(k: Key) {
      if (mode !== "running") {
        if (k === "action" || (id === "wing-dash" && k === "up")) {
          const resuming = mode === "paused";
          toggle();
          if (!resuming && (id === "star-drift" || id === "sector-invaders")) {
            run.keys.add(k);
            run.press(k);
          }
        }
        return;
      }
      if (k === "action" && !controls.action) {
        state("paused");
        return;
      }
      if (!run.keys.has(k)) {
        run.keys.add(k);
        run.press(k);
      }
    }
    function release(k: Key) {
      run.keys.delete(k);
    }
    function down(e: KeyboardEvent) {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const k = keyMap[e.key.toLowerCase()];
      if (e.key.toLowerCase() === "p" || e.key === "Escape") {
        if (!e.repeat && (mode === "running" || (mode === "paused" && e.key !== "Escape"))) toggle();
      } else if (k) {
        if (
          k === "action" &&
          e.target instanceof HTMLElement &&
          e.target.matches("button:focus-visible,a:focus-visible")
        )
          return;
        e.preventDefault();
        if (!e.repeat) press(k);
      }
    }
    const up = (e: KeyboardEvent) => release(keyMap[e.key.toLowerCase()]);
    function pause() {
      if (mode === "running") state("paused");
    }
    function hidden() {
      if (document.hidden) pause();
    }
    run.reduced = reduced;
    action.current = {
      toggle,
      reset,
      press,
      release,
      point: (x, y) => {
        if (mode === "running") run.point(x, y);
      },
    };
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    window.addEventListener("blur", pause);
    document.addEventListener("visibilitychange", hidden);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
      window.removeEventListener("blur", pause);
      document.removeEventListener("visibilitychange", hidden);
    };
  }, [id, make, controls]);
  const keys = Object.keys(controls) as Key[];
  const playing = phase === "running",
    paused = phase === "paused",
    ready = phase === "ready";
  const toggle = () => action.current.toggle();
  const record = best[0]?.score ?? 0;
  return (
    <main className="cabinet cf-width" data-phase={phase}>
      <section className="cab-info">
        <div className="poster-window">
          <div className="cab-cover" style={coverStyle(game.index)} />
        </div>
        <div className="cab-text">
          <small>{game.genre}</small>
          <h1>{game.title}</h1>
          <p>{goal}</p>
          <div className="controls-list">
            {keys.map((k) => (
              <div key={k}>
                <kbd>{labels[k]}</kbd>
                {controls[k]}
              </div>
            ))}
            <div>
              <kbd>P</kbd>Pause / resume
            </div>
          </div>
          <p className="cab-tip">{tip}</p>
        </div>
      </section>
      <section className="machine">
        <div className="machine-bar">
          <div aria-label={"Score " + score + " / Best " + record}>
            <span>
              Score <b>{score}</b>
            </span>{" "}
            <span>
              <Trophy size={14} /> Best <b>{record}</b>
            </span>
          </div>
          {playing && (
            <button aria-label="Pause" title="Pause (P)" onClick={toggle}>
              <Pause size={18} fill="currentColor" />
            </button>
          )}
          <button aria-label="Reset" title="Reset" onClick={() => action.current.reset()}>
            <RotateCcw size={18} />
          </button>
        </div>
        <div className="screen">
          <canvas
            ref={canvas}
            width="520"
            height="520"
            aria-label={game.title + " playfield"}
            onPointerDown={(e) => {
              e.currentTarget.setPointerCapture(e.pointerId);
              swipe.current = [e.clientX, e.clientY];
              const rect = e.currentTarget.getBoundingClientRect();
              action.current.point(
                ((e.clientX - rect.left) * 520) / rect.width,
                ((e.clientY - rect.top) * 520) / rect.height,
              );
              if (id === "wing-dash" || id === "sector-invaders") action.current.press("action");
            }}
            onPointerUp={() => action.current.release("action")}
            onPointerCancel={() => action.current.release("action")}
            onPointerMove={(e) => {
              if (!e.buttons) return;
              const rect = e.currentTarget.getBoundingClientRect();
              action.current.point(
                ((e.clientX - rect.left) * 520) / rect.width,
                ((e.clientY - rect.top) * 520) / rect.height,
              );
              if (id === "neon-snake") {
                const dx = e.clientX - swipe.current[0],
                  dy = e.clientY - swipe.current[1];
                if (Math.max(Math.abs(dx), Math.abs(dy)) < 19) return;
                const dir = Math.abs(dx) > Math.abs(dy) ? (dx < 0 ? "left" : "right") : dy < 0 ? "up" : "down";
                action.current.press(dir);
                action.current.release(dir);
                swipe.current = [e.clientX, e.clientY];
              }
            }}
          />
          {!playing && (
            <div className={"attract" + (ready ? " ready" : "")}>
              {ready && <div className="cab-cover" style={coverStyle(game.index)} />}
              <div className="attract-text">
                <strong>{ready ? game.title : paused ? "Paused" : finish}</strong>
                <p>{ready ? goal : "Score " + score}</p>
                <button className="launch" aria-label={paused ? "Resume" : "Start"} onClick={toggle}>
                  <Play size={19} fill="currentColor" />
                  {paused ? "Resume" : ready ? "Start" : "Play again"}
                </button>
                <span>or press Space</span>
              </div>
            </div>
          )}
        </div>
        <div className="play-pad" aria-label="Touch controls">
          {keys.map((k) => (
            <button
              key={k}
              data-key={k}
              onPointerDown={(e) => {
                e.preventDefault();
                e.currentTarget.setPointerCapture(e.pointerId);
                action.current.press(k);
              }}
              onPointerUp={() => action.current.release(k)}
              onPointerCancel={() => action.current.release(k)}
              onLostPointerCapture={() => action.current.release(k)}
              onClick={(e) => {
                if (!e.detail) {
                  action.current.press(k);
                  action.current.release(k);
                }
              }}
            >
              {controls[k]}
            </button>
          ))}
        </div>
      </section>
      <aside className="cab-scores">
        <HighScorePanel gameId={id} entries={best} />
        <section className="medals">
          <h2 className="eyebrow">Medal targets</h2>
          {targets.map((value, i) => {
            const earned = record >= value;
            const name = ["Bronze", "Silver", "Gold"][i];
            return (
              <div
                key={value}
                data-unlocked={earned}
                aria-label={name + " " + value + (earned ? " earned" : "")}
              >
                <Medal size={21} color={["#f19b73", "#bfdaef", "#ffdc57"][i]} />
                {name}
                <strong>
                  {earned ? "✓ " : ""}
                  {value}
                </strong>
              </div>
            );
          })}
          <progress aria-label="Best score toward gold" value={record} max={targets[2]} />
        </section>
      </aside>
    </main>
  );
}
export const NeonSnakePage = () => <Cabinet id="neon-snake" />;
export const BlockStackPage = () => <Cabinet id="block-stack" />;
export const BrickBreakerPage = () => <Cabinet id="brick-breaker" />;
export const WingDashPage = () => <Cabinet id="wing-dash" />;
export const WallPongPage = () => <Cabinet id="wall-pong" />;
export const PaddlePopPage = () => <Cabinet id="paddle-pop" />;
export const SectorInvadersPage = () => <Cabinet id="sector-invaders" />;
export const StarDriftPage = () => <Cabinet id="star-drift" />;
export const SuperHexagonPage = () => <Cabinet id="super-hexagon" />;
