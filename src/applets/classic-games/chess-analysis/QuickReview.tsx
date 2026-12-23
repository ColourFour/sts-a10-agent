import { Scorecard, EvaluationBar, EvaluationGraph, player, whiteScore } from "./Scorecard";
import { MoveBadge } from "./MoveBadge";
import { History } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  Download,
  Dumbbell,
  FlipVertical2,
  Info,
  RotateCcw,
  X,
} from "lucide-react";
import { Chess, type Move } from "chess.js";
import { readConfiguredChessComUsername } from "./chessPersonalConfig";
import { playerName } from "./chessPersonalImport";
import { saveConfiguredChessComUsername } from "./chessPersonalConfig";
import { readPersonalChessGames } from "./chessPersonalStore";
import { type PersonalChessGame as Game } from "./chessPersonalTypes";
import { extractGameMovePositions } from "./chessPgnPositionExtraction";
import { createStockfishEngine } from "./chessStockfishEngine";
import {
  analyzeIndividualGameReview,
  readCachedIndividualGameReview,
  rescoreReview,
  buildIndividualGameReviewCacheKey,
  individualKeyClassifications,
  type IndividualGameReviewReport as Report,
} from "./chessIndividualGameReview";
import { restoreReview } from "./chessReviewBackup";
import { ReviewBoard } from "./ReviewBoard";
import { ReviewLines, reviewLines, type Preview } from "./ReviewLines";
import { Rehearsal } from "./Rehearsal";
import {
  settings,
  formatEval,
  chooseDrills,
  fromPgn,
  ArchiveError,
  archiveBatch,
  monthPath,
  pgnBatch,
  importHistory,
  mergeReviewGames,
  label,
  rating,
  result,
  samplePgn,
  why,
} from "./reviewTools";
import "./review.css";

function ImportForm({
  openGame,
  hasGames,
}: {
  openGame: (g: Game, stored?: Game[], message?: string) => void;
  hasGames: boolean;
}) {
  const [handle, update] = useState(readConfiguredChessComUsername);
  const [all, history] = useState(false);
  const [text, paste] = useState("");
  const [color, side] = useState<"white" | "black">("white");
  const [error, warn] = useState("");
  const [busy, progress] = useState("");
  const [manual, toggle] = useState(false);
  const archive = /^\s*\{\s*"games"\s*:/.test(text);
  const multi = archive || /\n\[Event\s+"/i.test(text.trim());
  const [archiveHelp, setArchiveHelp] = useState(false);
  const archiveUrl =
    "https://api.chess.com/pub/player/" +
    encodeURIComponent(handle.trim().toLowerCase()) +
    "/games/" +
    monthPath();
  async function load() {
    warn("");
    if (manual) {
      try {
        const { games, skipped } =
          archive || archiveHelp ? archiveBatch(text, handle) : pgnBatch(text, handle, color);
        openGame(games[0], games, skipped ? skipped + " unmatched or unreadable games skipped." : "");
      } catch (e) {
        warn(e instanceof Error ? e.message : "Check the PGN.");
      }
      return;
    }
    if (!/^[\w-]+$/.test(handle.trim())) {
      warn("Check the username.");
      return;
    }
    progress("Finding games…");
    try {
      let notice = "";
      const imported = await importHistory(handle, all, progress, (s) => (notice = s));
      if (!imported.length) {
        warn("No standard games found. Try all months or paste a PGN.");
        return;
      }
      const saved = await readPersonalChessGames();
      const latest = imported[imported.length - 1];
      openGame(saved.find(g => reviewId(g) === reviewId(latest)) ?? latest, saved.reverse(), notice);
    } catch (e) {
      warn(e instanceof ArchiveError ? e.message : "Couldn’t save the games in this browser.");
    } finally {
      progress("");
    }
  }
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (!busy) void load();
      }}
      className="rv-import"
    >
      <h2>{hasGames ? "Import games" : "Review your games"}</h2>
      <div className="rv-switch">
        {["Chess.com", "Paste PGN"].map((name, i) => (
          <button
            type="button"
            key={name}
            disabled={!!busy}
            aria-pressed={manual === !!i}
            onClick={() => {
              toggle(!!i);
              setArchiveHelp(false);
              warn("");
            }}
          >
            {name}
          </button>
        ))}
      </div>
      {manual ? (
        <>
          <label className="rv-file">
            Open a PGN or JSON file
            <input
              type="file"
              key="pgn-file"
              accept=".pgn,.txt,.json,application/json,application/x-chess-pgn"
              onChange={async (e) => {
                const file = e.currentTarget.files?.[0];
                if (!file) return;
                try {
                  const source = await file.text();
                  paste(source);
                  warn("");
                  const black = source.match(/^\[Black\s+"([^"]+)"\]/im)?.[1];
                  if (black?.toLowerCase() === handle.trim().toLowerCase()) side("black");
                  else side("white");
                } catch {
                  warn("Couldn’t read the file. Paste the moves below.");
                }
              }}
            />
          </label>
          {archiveHelp && <small>Copy the entire archive page and paste it here.</small>}
          <textarea
            value={text}
            onChange={(e) => paste(e.target.value)}
            rows={5}
            aria-label={archiveHelp ? "Monthly archive" : "PGN"}
            placeholder={archiveHelp ? '{"games":[…]}' : "1. e4 e5 2. Nf3 …"}
            required
          />
          {multi || archiveHelp ? (
            <label>
              My username
              <input required value={handle} onChange={(e) => update(e.target.value)} />
            </label>
          ) : (
            <label>
              I played{" "}
              <select
                aria-label="My side"
                value={color}
                onChange={(e) => side(e.target.value as Game["playerColor"])}
              >
                <option value="white">White</option>
                <option value="black">Black</option>
              </select>
            </label>
          )}
        </>
      ) : (
        <>
          <label>
            Chess.com username
            <input
              key="handle"
              aria-label="Chess.com username"
              disabled={!!busy}
              value={handle}
              onChange={(e) => update(e.target.value)}
              required
            />
          </label>
          <label>
            <input
              type="checkbox"
              checked={all}
              disabled={!!busy}
              onChange={(e) => history(e.target.checked)}
            />{" "}
            Include older games
          </label>
        </>
      )}
      <button type="submit" className="rv-primary" disabled={!!busy}>
        {busy || (manual ? (archive || archiveHelp ? "Review archive" : "Review PGN") : "Import games")}
        <ArrowRight size={17} />
      </button>
      {error && (
        <p className="rv-alert" role="alert">
          {error}
          {!manual && /^[a-z0-9_-]+$/i.test(handle.trim()) && (
            <>
              <br />
              <a
                className="rv-direct"
                target="_blank"
                rel="noreferrer"
                href={archiveUrl}
                onClick={() => {
                  toggle(true);
                  setArchiveHelp(true);
                  warn("");
                  paste("");
                }}
              >
                Open this month’s archive ↗
              </a>
              <a className="rv-direct" target="_blank" rel="noreferrer" href={archiveUrl + "/pgn"}>
                Get PGN ↗
              </a>
            </>
          )}
        </p>
      )}
      <small>
        {manual
          ? "File and paste imports stay in this tab."
          : (all ? "All months. " : "Last three active months. ") + "Saved in this browser."}
        {!manual && (
          <>
            <br />
            Not affiliated with Chess.com.
          </>
        )}
      </small>
      {!hasGames && (
        <button
          className="rv-subtle"
          type="button"
          disabled={!!busy}
          onClick={() => openGame(fromPgn(samplePgn, "black", true))}
        >
          Try a sample game
        </button>
      )}
    </form>
  );
}

function Warmup() {
  const [won, set] = useState<Move | null>(null);
  const [miss, wrong] = useState(false);
  const fen = useMemo(() => {
    const board = new Chess();
    board.loadPgn(samplePgn);
    board.undo();
    return board.fen();
  }, []);
  return (
    <section className="rv-warm">
      <div className="rv-row">
        <b>{won ? "Checkmate!" : miss ? "Try another move" : "White to play"}</b>
        {won ? (
          <button
            onClick={() => {
              set(null);
              wrong(false);
            }}
          >
            <RotateCcw size={16} />
            Reset
          </button>
        ) : (
          <span>Mate in one</span>
        )}
      </div>
      <ReviewBoard
        fen={won?.after ?? fen}
        black={false}
        mark={won?.lan}
        disabled={!!won}
        onMove={(m) => (m.san.endsWith("#") ? set(m) : wrong(true))}
      />
    </section>
  );
}

function useReview(game: Game, valid: boolean) {
  const key = buildIndividualGameReviewCacheKey({ game, settings });
  const [report, setReport] = useState<Report | null>(() => {
    const cached = readCachedIndividualGameReview(key);
    return cached && !cached.incomplete && cached.moves[0]?.playerColor === game.playerColor ? cached : null;
  });
  const [error, warn] = useState("");
  const [version, retry] = useState(0);
  const [progress, tick] = useState({ current: 0, total: 0 });
  useEffect(() => {
    if (!valid || (report && !report.incomplete)) return;
    const controller = new AbortController();
    const { signal } = controller;
    const engine = createStockfishEngine();
    const start = window.setTimeout(async () => {
      if (!version && !game.gameUrl.startsWith("#")) {
        const stored = await restoreReview(key);
        if (signal.aborted) return;
        if (
          stored &&
          !stored.incomplete &&
          stored.gameUrl === game.gameUrl &&
          stored.moves[0]?.playerColor === game.playerColor
        ) {
          setReport(rescoreReview(stored));
          return;
        }
      }
      analyzeIndividualGameReview({
        engine,
        settings,
        game,
        signal,
        onProgress: (p) => {
          if (!signal.aborted) tick(p);
        },
      })
        .then((r) => {
          if (!signal.aborted) {
            setReport(r);
            if (r.incomplete) warn("Some moves couldn’t be scored.");
          }
        })
        .catch(() => {
          if (!signal.aborted) warn("Stockfish couldn’t finish. You can still replay the moves.");
        })
        .finally(() => engine.dispose());
    }, 120);
    return () => {
      clearTimeout(start);
      controller.abort();
      engine.dispose();
    };
  }, [game, version, valid]);
  return {
    report,
    error,
    progress,
    retry: () => {
      setReport(null);
      warn("");
      tick({ current: 0, total: 0 });
      retry((n) => n + 1);
    },
  };
}

function formatScore(value: number) {
  return (Math.round(value * 10) / 10).toFixed(1);
}

function Review({ game, onEstimate }: { game: Game; onEstimate: (game: Game, value: number) => void }) {
  const moves = useMemo(() => {
    try {
      return extractGameMovePositions(game);
    } catch {
      return [];
    }
  }, [game]);
  const { report, error, progress, retry } = useReview(game, !!moves.length);
  const [summary, summarize] = useState(true);
  const [ply, jump] = useState(moves.length);
  const [black, flip] = useState(game.playerColor === "black");
  const [filter, limit] = useState("All");
  const [practice, train] = useState(false);
  const [preview, setPreview] = useState<Preview | null>(null);
  const selected = useRef<HTMLButtonElement>(null);
  const boardWrap = useRef<HTMLDivElement>(null);
  function bringBoardIntoView() {
    const el = boardWrap.current;
    if (el && window.innerWidth <= 740 && el.getBoundingClientRect().top < 0)
      el.scrollIntoView({ block: "start" });
  }
  useEffect(() => {
    bringBoardIntoView();
  }, [preview, filter, ply]);
  const map = useMemo(() => new Map(report?.moves.map((m) => [m.ply, m])), [report]);
  const drills = useMemo(() => chooseDrills(report?.moves ?? []), [report]);
  const list = moves.filter(
    (m) =>
      filter === "All" ||
      (filter === "Mine" && m.isPlayerMove) ||
      (filter === "Fix" &&
        m.isPlayerMove &&
        individualKeyClassifications.has(map.get(m.ply)?.classification ?? "good")),
  );
  const move = moves[ply - 1];
  const rated = map.get(ply);
  const lines = useMemo(
    () => !summary && rated ? reviewLines(moves, rated, map.get(ply + 1)) : [],
    [summary, rated, moves, map, ply],
  );
  const active = preview && lines[preview.row];
  const current = active ? preview.step : ply;
  const last = active ? active.steps.length : list.at(-1)?.ply ?? moves.length;
  const unfiltered = active || filter === "All";
  const previous = unfiltered ? current - 1 : list.slice().reverse().find(m => m.ply < ply)?.ply;
  const next = unfiltered ? current + 1 : list.find(m => m.ply > ply)?.ply;
  const published = game.chessComAccuracy != null;
  const estimate = report?.summary.accountAccuracy;
  const score = game.chessComAccuracy ?? estimate;
  useEffect(() => {
    if (!published && !report?.incomplete && estimate != null) onEstimate(game, estimate);
  }, [estimate, game, onEstimate, published, report?.incomplete]);
  function go(n: number) {
    jump(n);
    setPreview(null);
  }
  function startReview(n: number) {
    limit("All");
    summarize(false);
    go(n);
  }
  function seek(n: number | undefined) {
    if (n == null || n < 0 || n > last) return;
    if (active) setPreview({ row: preview.row, step: n });
    else go(n);
  }
  useEffect(() => {
    if (!selected.current) return;
    const button = selected.current,
      parent = button.parentElement!;
    parent.scrollTop = button.offsetTop - parent.clientHeight / 2 + button.offsetHeight / 2;
  }, [ply, filter, practice, summary]);
  useEffect(() => {
    function arrows(e: KeyboardEvent) {
      if (
        practice || !boardWrap.current || boardWrap.current.closest("[hidden]") ||
        e.altKey ||
        e.ctrlKey ||
        e.metaKey ||
        document.querySelector("dialog[open]") ||
        (e.target instanceof HTMLElement && (e.target.isContentEditable || e.target.matches("input,select,textarea")))
      )
        return;
      if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
        e.preventDefault();
        seek(e.key === "ArrowLeft" ? previous : next);
      }
      if (e.key === "Escape" && active) setPreview(null);
    }
    window.addEventListener("keydown", arrows);
    return () => window.removeEventListener("keydown", arrows);
  });
  if (!moves.length) return <p className="rv-alert">No playable moves in this game. Try a different game.</p>;
  if (practice && drills.length) return <Rehearsal moves={drills} leave={() => train(false)} />;
  const shown = active?.steps[current - 1];
  const gamePly = active ? active.startPly + current : ply;
  const played = moves[gamePly - 1];
  const gameScore = map.get(gamePly);
  const first = map.get(1);
  const isVariation = !!shown && preview?.row !== 0;
  const evaluation = isVariation ? active?.score
    : gameScore ? whiteScore(gameScore.evalAfter, gameScore.sideToMove)
    : !gamePly && first ? whiteScore(first.evalBefore, first.sideToMove) : undefined;
  const position = !move ? "Starting position" : (ply === moves.length ? "Final position · " : "") + label(move);
  const issues =
    report?.moves.filter((m) => m.isPlayerMove && individualKeyClassifications.has(m.classification)).length ??
    0;
  const pct = progress.total ? Math.floor((100 * progress.current) / progress.total) : 0;
  const gameLabel = game.gameId.startsWith("example-")
    ? "Sample game"
    : result(game) + " vs " + game.opponentUsername;
  return (
    <section className={"rv-work" + (summary ? " rv-summary" : "")}>
      <div className="rv-result rv-row">
        <div>
          <small>
            {game.playerColor === "white" ? "White" : "Black"}{" "}
            {game.timeClass !== "other" && "· " + game.timeClass}{" "}
            {game.gameId.startsWith("example-") ? "" : "· " + game.endDate}
          </small>
          <h2>{gameLabel}</h2>
        </div>
        {!summary && <button onClick={() => {
          limit("All");
          go(ply);
          summarize(true);
        }}>Summary</button>}
        <div className="rv-score" aria-live="polite">
          {score != null ? (
            <>
              <strong>
                {formatScore(score)}
                <small>/100</small>
              </strong>
              <span>
                {published
                  ? game.gameUrl.startsWith("#")
                    ? "Archive accuracy"
                    : "Chess.com accuracy"
                  : report?.incomplete
                    ? "Partial estimate"
                    : "Estimated accuracy"}
              </span>
            </>
          ) : error || report ? (
            <b>Unscored</b>
          ) : (
            <>
              <b>{pct}%</b>
              <span>Reviewing</span>
            </>
          )}
        </div>
      </div>
      <div className="rv-play" ref={boardWrap}>
        {summary && (
          <div className="board-player">
            {player(game, black ? "white" : "black").name}
            <small aria-live="polite">{position}</small>
          </div>
        )}
        <div className="rv-position">
          <EvaluationBar
            black={black}
            score={evaluation}
            variation={isVariation}
            checkmate={!!(shown?.san ?? played?.playedMove)?.endsWith("#")}
          />
          <ReviewBoard
            black={black}
            fen={shown?.after ?? played?.fenAfter ?? moves[0].fenBefore}
            mark={shown?.lan ?? played?.playedMoveUci}
            grade={isVariation ? undefined : gameScore?.classification}
          />
        </div>
        {summary && (
          <div className="board-player">
            {player(game, black ? "black" : "white").name}
            <button onClick={() => flip(!black)} aria-label="Flip board" title="Flip board"><FlipVertical2 size={16}/></button>
          </div>
        )}
        {active && (
          <div className="rv-row rv-preview">
            <strong aria-live="polite">{active.name} · {shown?.san ?? "Start"}</strong>
            <button onClick={() => setPreview(null)} title="Return to the game (Esc)">Back to game</button>
          </div>
        )}
        <div className="rv-nav" role="group" aria-label={active ? "Line navigation" : "Move navigation"}>
          <button onClick={() => seek(0)} disabled={!current} aria-label={active ? "Start of line" : "Starting position"} title={active ? "Start of line" : "Starting position"}>
            <ChevronsLeft />
          </button>
          <button
            onClick={() => seek(previous)}
            disabled={!current || previous == null}
            aria-label="Previous move" title="Previous move (←)"
          >
            <ChevronLeft />
          </button>
          <span>
            {current} / {active ? last : moves.length}
          </span>
          <button onClick={() => seek(next)} disabled={next == null || current >= last} aria-label="Next move" title="Next move (→)">
            <ChevronRight />
          </button>
          <button onClick={() => seek(last)} disabled={current === last} aria-label={active ? "End of line" : "Last move"} title={active ? "End of line" : "Last move"}>
            <ChevronsRight />
          </button>
          {!summary && (
            <button onClick={() => flip(!black)} aria-label="Flip board" title="Flip board">
              <FlipVertical2 size={17} />
            </button>
          )}
        </div>
        {summary && report && (
          <EvaluationGraph report={report} ply={ply} total={moves.length} position={position} go={go} />
        )}
      </div>
      <div className="rv-details">
        {summary && <button className="rv-primary" onClick={() => startReview(1)}>Start review <ArrowRight size={18}/></button>}
        {error && (
          <div className="rv-alert">
            {error} <button onClick={() => { setPreview(null); retry(); }}>Retry</button>
          </div>
        )}
        {!report && !error && (
          <div className="rv-progress">
            {published && <small>{pct ? `Analyzing moves · ${pct}%` : "Loading Stockfish…"}</small>}
            <progress aria-label="Analyzing moves" value={pct} max={100} />
          </div>
        )}
        {report && (
          <button className={summary ? "practice-link" : "rv-primary"} disabled={!drills.length} onClick={() => train(true)}>
            <Dumbbell size={19} />
            {!drills.length
              ? "No positions to practice"
              : issues
                ? "Practice my mistakes"
                : "Practice key moves"}
            {drills.length > 0 && <b>{drills.length}</b>}
          </button>
        )}
        {summary ? <Scorecard game={game} report={report} go={startReview}/> : <>
        <div className="rv-note">
          {move ? (
            <>
              <div className="rv-row">
                <h3>{label(move)}</h3>
                {rated && (
                  <b className={individualKeyClassifications.has(rated.classification) ? "bad" : "good"}>
                    <MoveBadge grade={rated.classification}/> {rating(rated)}
                  </b>
                )}
              </div>
              <p>{rated ? why(rated) : move.isPlayerMove ? "Your move" : "Opponent’s move"}</p>
              {rated && <ReviewLines key={ply} lines={lines} preview={preview} select={setPreview} />}
            </>
          ) : (
            <h3>Starting position</h3>
          )}
        </div>
        <div className="rv-switch" aria-label="Filter moves">
          {["All", "Mine", "Fix"].map((f) => (
            <button
              key={f}
              disabled={f === "Fix" && !issues}
              aria-pressed={filter === f}
              onClick={() => {
                limit(f);
                const start = moves.find(
                  (m) =>
                    f === "All" ||
                    (m.isPlayerMove &&
                      (f === "Mine" ||
                        individualKeyClassifications.has(map.get(m.ply)?.classification ?? "good"))),
                );
                go(start?.ply ?? 0);
              }}
            >
              {f === "Fix" ? "Mistakes" + (issues ? " · " + issues : "") : f}
            </button>
          ))}
        </div>
        <div className="rv-moves" aria-label="Moves">
          {list.map((m) => {
            const r = map.get(m.ply),
              bad = r && individualKeyClassifications.has(r.classification);
            return (
              <button
                key={m.ply}
                ref={ply === m.ply ? selected : null}
                aria-pressed={ply === m.ply}
                onClick={() => go(m.ply)}
              >
                <span>{label(m)}</span>
                <small>{m.isPlayerMove ? "You" : "Them"}</small>
                {r && <b className={bad ? "bad" : "good"}><MoveBadge grade={r.classification}/>{rating(r)}</b>}
              </button>
            );
          })}
        </div>
        </>}
        {!summary && score != null && (
          <details>
            <summary>
              <Info size={14} />
              About the score
            </summary>
            <p>
              {published
                ? "Chess.com supplied this score. Stockfish grades the moves and picks your drills."
                : "Stockfish estimates how much each move cost you. Big mistakes count more. This may differ from Chess.com."}
            </p>
            {published && estimate != null && !report?.incomplete && (
              <p>Stockfish estimate · {formatScore(estimate)}/100</p>
            )}
            {rated && (
              <p>
                For {rated.isPlayerMove ? "you" : "your opponent"} · {formatEval(rated.evalBefore)} →{" "}
                {formatEval(rated.evalAfter)}
              </p>
            )}
          </details>
        )}
      </div>
    </section>
  );
}

function reviewId(game: Game) {
  return game.gameUrl + ":" + game.endTimestamp + ":" + game.playerColor;
}

export function QuickReview({ visible = true, requested, onPlayer }: {
  visible?: boolean;
  requested?: Game | null;
  onPlayer?: (name: string) => void;
}) {
  const applied = useRef<Game | null>(null);
  const [historyOpen, toggleHistory] = useState(true);
  const [games, setGames] = useState<Game[]>([]);
  const [active, pick] = useState<Game | null>(null);
  const [estimates, setEstimates] = useState(new Map<string, number>());
  const rememberEstimate = useCallback((game: Game, value: number) => {
    const id = reviewId(game);
    setEstimates((prev) => (prev.get(id) === value ? prev : new Map(prev).set(id, value)));
  }, []);
  const players = useMemo(() => {
    const groups = new Map<string, { name: string; games: Game[] }>();
    for (const game of games) {
      const name = playerName(game);
      const id = name.toLowerCase();
      const group = groups.get(id) ?? { name, games: [] };
      group.games.push(game);
      groups.set(id, group);
    }
    return groups;
  }, [games]);
  const player = active ? playerName(active).toLowerCase() : "";
  const history = players.get(player)?.games ?? games;
  const [loaded, ready] = useState(false);
  const [query, search] = useState("");
  const [count, more] = useState(30);
  const modal = useRef<HTMLDialogElement>(null);
  const [notice, notify] = useState("");
  useEffect(() => {
    if (!visible) return;
    let mounted = true;
    readPersonalChessGames()
      .then((stored) => {
        if (!mounted) return;
        const ordered = stored.slice().reverse();
        setGames(prev => mergeReviewGames(prev, ordered));
        const last = readConfiguredChessComUsername().toLowerCase();
        const target = requested && applied.current !== requested ? requested : null;
        if (target) {
          applied.current = target;
          search("");
          more(30);
          notify("");
        }
        pick(current => {
          if (target) return ordered.find(g => reviewId(g) === reviewId(target)) ?? target;
          if (current?.gameUrl.startsWith("#")) return current;
          const match = current && ordered.find(g => reviewId(g) === reviewId(current));
          if (match) return match.chessComAccuracy === current.chessComAccuracy &&
            match.opponentAccuracy === current.opponentAccuracy ? current : match;
          return ordered.find(g => playerName(g).toLowerCase() === last) ?? ordered[0] ?? null;
        });
      })
      .catch(() => {})
      .finally(() => {
        if (mounted) ready(true);
      });
    return () => {
      mounted = false;
    };
  }, [visible, requested]);
  function open(game: Game, stored?: Game[], message = "") {
    if (stored) {
      notify(message);
      setGames((prev) => mergeReviewGames(prev, stored));
    }
    if (!game.gameUrl.startsWith("#")) {
      const name = playerName(game);
      if (name !== "Other games") saveConfiguredChessComUsername(name);
      onPlayer?.(name);
    }
    pick(game);
    if (!stored && window.innerWidth < 1000) toggleHistory(false);
    if (modal.current?.open) modal.current.close();
    if (stored) {
      search("");
      more(30);
    }
    document.documentElement.scrollTop = 0;
  }
  const filtered = history.filter((g) =>
    [g.opponentUsername, g.endDate, result(g), g.opening, g.timeClass]
      .join(" ")
      .toLowerCase()
      .includes(query.trim().toLowerCase()),
  );
  return (
    <div className="rv">
      <header>
        <div className="rv-inner rv-row">
          {games.length > 0 && <button aria-expanded={historyOpen} onClick={() => toggleHistory(!historyOpen)}>
            <History size={17}/> Recent games
          </button>}
          {active && (
            <button className="rv-primary" onClick={() => modal.current?.showModal()}>
              <Download size={17} />
              Import
            </button>
          )}
        </div>
      </header>
      <main className="rv-inner">
        {!loaded ? (
          <p>Loading games…</p>
        ) : !active ? (
          <div className="rv-empty">
            <ImportForm openGame={open} hasGames={false} />
            <Warmup />
          </div>
        ) : (
          <div className={games.length > 0 && historyOpen ? "rv-layout" : "rv-layout rv-solo"}>
            {notice && (
              <div role="status" className="rv-status">
                {notice}
                <button aria-label="Dismiss" onClick={() => notify("")}>
                  <X size={16} />
                </button>
              </div>
            )}
            {games.length > 0 && historyOpen && (
              <aside className="rv-games">
                {players.size > 1 ? (
                  <select
                    aria-label="Review games for"
                    value={player}
                    onChange={(event) => {
                      const first = players.get(event.target.value)?.games[0];
                      if (first) {
                        search("");
                        more(30);
                        open(first);
                      }
                    }}
                  >
                    {Array.from(players, ([id, group]) => (
                      <option key={id} value={id}>
                        {group.name} ({group.games.length})
                      </option>
                    ))}
                  </select>
                ) : (
                  <h2>
                    Games <small>{history.length}</small>
                  </h2>
                )}
                <input
                  type="search"
                  value={query}
                  aria-label="Search games"
                  placeholder="Opponent, date, result…"
                  onChange={(e) => {
                    search(e.target.value);
                    more(30);
                  }}
                />
                <div className="rv-recent" key={player}>
                  {filtered.slice(0, count).map((g) => (
                    <button key={g.gameUrl} aria-pressed={active.gameUrl === g.gameUrl} onClick={() => open(g)}>
                      <strong className={g.normalizedResult}>{result(g)[0]}</strong>
                      <span>
                        {g.opponentUsername}
                        <small>
                          {g.endDate}
                          {g.timeClass !== "other" && " · " + g.timeClass}
                        </small>
                      </span>
                      {g.chessComAccuracy != null ? (
                        <b className="rv-saved-score" title="Chess.com accuracy">
                          {formatScore(g.chessComAccuracy)}
                        </b>
                      ) : (
                        estimates.has(reviewId(g)) && (
                          <b className="rv-saved-score rv-estimate" title="Stockfish estimate">
                            ≈{formatScore(estimates.get(reviewId(g))!)}
                          </b>
                        )
                      )}
                    </button>
                  ))}
                  {count < filtered.length && <button onClick={() => more(count + 30)}>More games</button>}
                  {!filtered.length && <p>No matches.</p>}
                </div>
              </aside>
            )}
            <Review key={reviewId(active)} game={active} onEstimate={rememberEstimate} />
            <dialog ref={modal} aria-label="Import games">
              <button className="rv-close" aria-label="Close" onClick={() => modal.current?.close()}>
                <X size={20} />
              </button>
              <ImportForm openGame={open} hasGames />
            </dialog>
          </div>
        )}
      </main>
    </div>
  );
}
