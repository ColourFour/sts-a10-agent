import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  ArrowLeft,
  Crown,
  Dice5,
  Gamepad2,
  Heart,
  LayoutGrid,
  Maximize,
  Minimize,
  Music2,
  Play,
  Puzzle,
  Search,
  Trophy,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import { coverStyle, favorites, games, saveFavorites, type Game } from "./collection";
import { getHighScores } from "./gameScoring";
import { blip, soundState, toggleSound } from "./sound";

function Marquee() {
  return (
    <h1 className="marquee" aria-label="Midnight Arcade">
      <svg aria-hidden="true" viewBox="0 0 574 195">
        <defs>
          <linearGradient id="chrome" x2="0" y2="1">
            <stop stopColor="#ffffff" />
            <stop offset=".32" stopColor="#92f6ff" />
            <stop offset=".51" stopColor="#43b9ff" />
            <stop offset=".53" stopColor="#5947b4" />
            <stop offset=".76" stopColor="#e3caff" />
            <stop offset="1" stopColor="white" />
          </linearGradient>
          <path id="shine" d="M0 -17 2 -2 15 0 2 2 0 17 -2 2 -15 0 -2 -2Z" fill="white" />
        </defs>
        <g
          transform="translate(32 2) skewX(-13)"
          style={{ font: "104px Russo, sans-serif", letterSpacing: "-3px" }}
        >
          {[8, 4, 0].map((y, i) => (
            <text
              key={i}
              x="0"
              y={90 + y}
              textLength={534}
              lengthAdjust="spacingAndGlyphs"
              stroke={["#1a0f40", "#5441ba", "#ddfaff"][i]}
              strokeWidth={[8, 5, 2][i]}
              fill={i === 2 ? "url(#chrome)" : "#27105c"}
            >
              MIDNIGHT
            </text>
          ))}
        </g>
        <use href="#shine" x="98" y="22" />
        <use href="#shine" x="480" y="70" />
        <g
          transform="translate(152 95) rotate(-6 165 50) skewX(-14)"
          fill="none"
          strokeLinecap="round"
          strokeLinejoin="round"
          className="hot-script"
        >
          <path
            strokeWidth="10"
            d="M3 80Q23 40 60 2L54 79M10 56Q33 46 71 47
          M76 74L89 36L83 57Q107 24 115 40
          M152 42C153 23 115 41 117 64 Q118 84 159 59
          M201 42C192 21 153 58 163 70Q172 80 204 37Q185 96 222 57
          M257 43C245 19 207 64 223 71Q237 79 272 1Q226 108 282 53
          M281 58C321 54 317 24 295 37C271 51 272 97 339 51"
          />
          <path strokeWidth="5" d="M22 98Q121 74 345 84Q170 85 101 99" />
        </g>
      </svg>
    </h1>
  );
}

function AudioSwitches() {
  const [state, set] = useState(soundState);
  const [unavailable, warn] = useState(false);
  function switchAudio(kind: keyof typeof state) {
    const enabled = toggleSound(kind);
    warn(!enabled && !state[kind]);
    set(soundState());
  }
  return (
    <div className="sound-deck">
      {unavailable && <small role="status">Audio unavailable</small>}
      <button
        type="button"
        aria-label="Music"
        aria-pressed={state.music}
        title="Synthwave music"
        onClick={() => switchAudio("music")}
      >
        {state.music ? (
          <i className="meters">
            <i />
            <i />
            <i />
            <i />
          </i>
        ) : (
          <Music2 size={17} />
        )}{" "}
        <span>Music {state.music ? "on" : "off"}</span>
      </button>
      <button
        type="button"
        aria-label="Sound effects"
        title="Sound effects"
        aria-pressed={state.effects}
        onClick={() => switchAudio("effects")}
      >
        {state.effects ? <Volume2 size={18} /> : <VolumeX size={18} />}
      </button>
    </div>
  );
}

function HeartButton({ game }: { game: Game }) {
  const [saved, set] = useState(() => favorites().includes(game.id));
  return (
    <button
      type="button"
      aria-label={"Favorite " + game.title}
      title={saved ? "Remove favorite" : "Add favorite"}
      aria-pressed={saved}
      onClick={() => {
        saveFavorites(saved ? favorites().filter((id) => id !== game.id) : [...favorites(), game.id]);
        set(!saved);
        blip("coin");
        window.dispatchEvent(new Event("cf-saved"));
      }}
      className="save-game"
    >
      <Heart size={17} fill={saved ? "currentColor" : "none"} />
    </button>
  );
}

const categories = [
  ["All games", LayoutGrid],
  ["Arcade", Gamepad2],
  ["Strategy", Crown],
  ["Puzzles", Puzzle],
  ["Favorites", Heart],
] as const;
let lastCategory = "All games",
  lastQuery = "",
  position = 0;

export function AppletHub() {
  const [category, change] = useState(lastCategory);
  const [query, search] = useState(lastQuery);
  const [saved, setSaved] = useState(favorites);
  const dialog = useRef<HTMLDialogElement>(null);
  const field = useRef<HTMLInputElement>(null);
  const results = games.filter(
    (g) =>
      (category === "All games" ||
        category === g.category ||
        (category === "Favorites" && saved.includes(g.id))) &&
      [g.title, g.genre, g.category, ...g.tags].join(" ").toLowerCase().includes(query.trim().toLowerCase()),
  );
  const records = games.map((g) => ({ g, best: getHighScores(g.id, 1)[0] })).filter((r) => r.best);
  useEffect(() => {
    const sync = () => setSaved(favorites());
    const keys = (event: KeyboardEvent) => {
      if (event.key === "/" && document.activeElement !== field.current && !dialog.current?.open) {
        event.preventDefault();
        field.current?.focus();
      }
    };
    window.addEventListener("cf-saved", sync);
    window.addEventListener("keydown", keys);
    if (position) document.documentElement.scrollTop = position;
    return () => {
      window.removeEventListener("cf-saved", sync);
      window.removeEventListener("keydown", keys);
    };
  }, []);
  function choose(name: string) {
    change((lastCategory = name));
    blip("tap");
  }
  function filter(value: string) {
    search((lastQuery = value));
  }
  function leave() {
    position = window.scrollY;
    blip("coin");
  }
  return (
    <main className="lobby">
      <header className="deck-bar">
        <div className="cf-width">
          <a
            className="cf-name"
            href="#/applets/"
            onClick={() => {
              position = 0;
              choose("All games");
              filter("");
              window.scrollTo(0, 0);
            }}
          >
            <img alt="" src="./arcade/mark.svg" />
            Colour<span>Four</span>
          </a>
          <a
            href="#/applets/chess-com-analysis"
            className="trainer-link"
            aria-label="Blake Chess Trainer"
            title="Blake Chess Trainer"
          >
            <Crown size={16} />
            <span>Blake Chess Trainer</span>
          </a>
          <AudioSwitches />
        </div>
      </header>
      <div className="skyline">
        <div className="cf-width">
          <Marquee />
          <div className="hero-buttons">
            <button
              className="cf-play"
              onClick={() => {
                const pool = results.length ? results : games;
                leave();
                location.hash = pool[Math.floor(Math.random() * pool.length)].route;
              }}
            >
              <Dice5 size={21} />
              Random game
            </button>
            <button className="cf-records" onClick={() => dialog.current?.showModal()}>
              <Trophy size={19} />
              High scores
            </button>
          </div>
        </div>
        <div className="sparks" aria-hidden="true">
          <i />
          <i />
          <i />
          <i />
          <i />
          <i />
        </div>
      </div>
      <section className="cf-width catalog" aria-label="Game library">
        <div className="cf-tools">
          <nav aria-label="Categories">
            {categories.map(([name, Icon]) => (
              <button key={name} type="button" aria-pressed={category === name} onClick={() => choose(name)}>
                <Icon size={17} />
                {name}
              </button>
            ))}
          </nav>
          <label className="cf-search">
            <Search size={18} />
            <input
              ref={field}
              aria-label="Search games"
              value={query}
              onChange={(e) => filter(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Escape") filter("");
              }}
              placeholder="Search games"
            />
            {query ? (
              <button
                onClick={() => {
                  filter("");
                  field.current?.focus();
                }}
                aria-label="Clear search"
              >
                <X size={16} />
              </button>
            ) : (
              <kbd>/</kbd>
            )}
          </label>
        </div>
        <div className="cf-shelf">
          {results.map((game) => {
            const best = getHighScores(game.id, 1)[0];
            return (
              <article className="box-art" key={game.id} data-category={game.category}>
                <a href={"#" + game.route} onClick={leave} aria-label={game.title}>
                  <div className="cf-cover">
                    <div style={coverStyle(game.index)} />
                  </div>
                  <div className="cf-caption">
                    <div>
                      <h2>{game.title}</h2>
                      <span>{game.genre}</span>
                      {best && (
                        <strong>
                          <Trophy size={13} />
                          {best.score}
                        </strong>
                      )}
                    </div>
                    <Play size={18} fill="currentColor" />
                  </div>
                </a>
                <HeartButton game={game} />
              </article>
            );
          })}
        </div>
        {!results.length && (
          <div className="cf-empty">
            <h2>{category === "Favorites" && !saved.length ? "Save your favorites" : "No matching games"}</h2>
            <p>
              {category === "Favorites" && !saved.length
                ? "Tap the heart on a game to keep it here."
                : "Try another title or category."}
            </p>
            <button
              onClick={() => {
                choose("All games");
                filter("");
              }}
            >
              Show all games
            </button>
          </div>
        )}
        <footer>
          ColourFour <span>✦</span> {games.length} games <span>✦</span> Free play
        </footer>
      </section>
      <dialog
        ref={dialog}
        className="records"
        aria-labelledby="record-title"
        onClick={(e) => {
          if (e.target === dialog.current) dialog.current.close();
        }}
      >
        <section>
          <button
            className="record-close"
            aria-label="Close high scores"
            onClick={() => dialog.current?.close()}
          >
            <X />
          </button>
          <Trophy size={28} color="#ffde64" />
          <h2 id="record-title">High scores</h2>
          <p>Personal bests on this device</p>
          {records.length ? (
            records.map(({ g, best }) => (
              <a key={g.id} href={"#" + g.route} onClick={leave}>
                {g.title} <b>{best.score}</b>
              </a>
            ))
          ) : (
            <>
              <p>Finish an arcade run or solve a scored puzzle to get on the board.</p>
              <a href="#/applets/star-drift" onClick={leave}>
                Play Star Drift <Play size={17} />
              </a>
            </>
          )}
        </section>
      </dialog>
    </main>
  );
}

export function GameRoom({ game, children }: { game: Game; children: ReactNode }) {
  const [focus, setFocus] = useState(false);
  useEffect(() => {
    document.documentElement.scrollTop = 0;
    function exit(e: KeyboardEvent) {
      if (e.key === "Escape") setFocus(false);
    }
    window.addEventListener("keydown", exit);
    return () => window.removeEventListener("keydown", exit);
  }, []);
  return (
    <div
      className={"game-room" + (focus ? " focused" : "")}
      data-title={game.id}
      data-category={game.category}
      onClickCapture={(e) => {
        if ((e.target as HTMLElement).closest(".board-panel button, .side-panel button")) blip("tap");
      }}
    >
      <header className="deck-bar">
        <div className="cf-width">
          <a href="#/applets/" aria-label="Back to Applets" className="cf-back">
            <ArrowLeft size={18} />
            Arcade
          </a>
          <span className="room-title">{game.title}</span>
          <HeartButton game={game} />
          <button
            className="focus-button"
            title="Focus mode"
            aria-label="Focus mode"
            aria-pressed={focus}
            onClick={() => {
              setFocus(!focus);
              document.documentElement.scrollTop = 0;
            }}
          >
            {focus ? <Minimize size={17} /> : <Maximize size={17} />}
          </button>
          <AudioSwitches />
        </div>
      </header>
      <div className="room-poster" aria-hidden="true" style={coverStyle(game.index)} />
      {children}
    </div>
  );
}
