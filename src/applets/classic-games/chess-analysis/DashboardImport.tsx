import { useEffect, useState } from "react";
import { Download, FileUp } from "lucide-react";
import { readConfiguredChessComUsername, saveConfiguredChessComUsername } from "./chessPersonalConfig";
import { importPersonalChessGames } from "./chessPersonalStore";
import { ArchiveError, dashboardFile, importHistory, monthPath } from "./reviewTools";

export function DashboardImport({ visible, current, profiles, months, onSelect }: {
  visible: boolean;
  current: string;
  profiles: string[];
  months: number;
  onSelect: (name: string) => Promise<void>;
}) {
  const [username, setUsername] = useState(readConfiguredChessComUsername);
  const [all, setAll] = useState(false);
  const [progress, setProgress] = useState("");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [manual, setManual] = useState(false);
  const [text, setText] = useState("");
  const [month, setMonth] = useState(() => monthPath().replace("/", "-"));
  const handle = username.trim().toLowerCase();
  const valid = /^[a-z0-9_-]{1,64}$/.test(handle);
  useEffect(() => {
    if (current) setUsername(current === "Other games" ? "" : current);
  }, [current]);

  function resetStatus() {
    setMessage("");
    setError("");
  }

  async function load(file = false) {
    if (progress) return;
    resetStatus();
    if (!valid) {
      setError("Enter your Chess.com username.");
      return;
    }
    setProgress(file ? "Reading games…" : "Finding your archives…");
    try {
      let notice = "";
      let count = 0;
      if (file) {
        const { games, skipped } = dashboardFile(text, handle);
        await importPersonalChessGames(games);
        count = games.length;
        if (skipped) notice = skipped + " unmatched, duplicate or unreadable entries skipped.";
        setManual(false);
        setText("");
      } else {
        const games = await importHistory(handle, all, setProgress, s => { notice = s; }, months);
        count = games.length;
        if (!count) throw new ArchiveError("No standard games found. Try all months or import a file.");
      }
      saveConfiguredChessComUsername(handle);
      await onSelect(handle);
      setMessage("Checked " + count + (count === 1 ? " game" : " games") + " for " + handle + ". " + notice);
    } catch (e) {
      const reason = e instanceof ArchiveError || (file && e instanceof Error && !(e instanceof DOMException))
        ? e.message : "Couldn’t save games. Check available browser storage and try again.";
      setError(reason + (current ? " Still showing " + current + "’s saved games." : ""));
      if (!file && e instanceof ArchiveError && e.status !== 404) setManual(true);
    } finally {
      setProgress("");
    }
  }

  // Keep a full-history import and its progress alive across navigation.
  if (!visible) return null;
  return (
    <section className="library-panel" aria-label="Game library">
      <div className="library-owner">
        <span className="trainer-current-section">{current ? "Saved player" : "Game library"}</span>
        {profiles.length > 1 ? (
          <select aria-label="Saved player" disabled={!!progress} value={current} onChange={e => {
            const name = e.target.value;
            resetStatus();
            setManual(false);
            setText("");
            if (name !== "Other games") saveConfiguredChessComUsername(name);
            void onSelect(name);
          }}>
            {profiles.map(name => <option key={name}>{name}</option>)}
          </select>
        ) : <h1>{current || "Import your games"}</h1>}
        <small>Games are saved in this browser.</small>
      </div>
      <form onSubmit={e => { e.preventDefault(); void load(); }}>
        <label>Chess.com username
          <input autoComplete="off" autoCapitalize="none" spellCheck={false} disabled={!!progress}
            placeholder="Your username" value={username} onChange={e => { setUsername(e.target.value); resetStatus(); }} />
        </label>
        <label>History
          <select disabled={!!progress} value={all ? "all" : "recent"} onChange={e => setAll(e.target.value === "all")}>
            <option value="recent">{months === 1 ? "Latest month" : "Last " + months + " active months"}</option>
            <option value="all">All months</option>
          </select>
        </label>
        <button className="secondary-button primary-action" disabled={!!progress} type="submit">
          <Download size={17} />{progress ? "Importing…" : "Import games"}
        </button>
        <div className="library-tools">
          <button className="trainer-text-action" type="button" disabled={!!progress} aria-expanded={manual}
            onClick={() => setManual(!manual)}><FileUp size={15} />{manual ? "Close file import" : "Import PGN or JSON"}</button>
          <small>Blocked requests use the trainer’s relay for public Chess.com games.</small>
        </div>
      </form>
      {(progress || message) && <p className="library-status" role="status">{progress || message}</p>}
      {error && <p role="alert" className="error-text">{error}</p>}
      {manual && (
        <div className="library-file">
          <div>
            <h2>Import from a file</h2>
            <p>Enter your username above. Choose a PGN or copy the full monthly JSON archive here.</p>
            {valid && <div className="trainer-button-row">
              <input aria-label="Archive month" type="month" value={month} onChange={e => setMonth(e.target.value)} />
              {/^\d{4}-\d\d$/.test(month) && <a target="_blank" rel="noreferrer"
                href={"https://api.chess.com/pub/player/" + handle + "/games/" + month.replace("-", "/")}>
                Open monthly archive ↗
              </a>}
            </div>}
          </div>
          <div>
            <input type="file" aria-label="PGN or JSON file" accept=".json,.pgn,.txt" disabled={!!progress}
              onChange={async e => {
                const file = e.currentTarget.files?.[0];
                if (!file) return;
                resetStatus();
                setText("");
                try { setText(await file.text()); } catch { setError("Couldn’t read the file. Paste the games below."); }
              }} />
            <textarea rows={3} aria-label="Paste PGN or JSON" placeholder="Paste PGN or JSON" value={text}
              onChange={e => setText(e.target.value)} />
            <button type="button" className="secondary-button primary-action" disabled={!!progress || !text.trim()}
              onClick={() => void load(true)}>Save games to this browser</button>
          </div>
        </div>
      )}
    </section>
  );
}
