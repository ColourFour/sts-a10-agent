import { useState } from "react";
import { Chess, type Square, type Piece, type Move } from "chess.js";
import { names } from "./reviewTools";

function PieceArt({ piece }: { piece: Piece }) {
  const light = piece.color === "w";
  return (
    <svg
      className="piece-art"
      viewBox="0 0 48 48"
      aria-hidden="true"
      stroke={light ? "#233039" : "#121b25"}
      fill={light ? "#fff9e8" : "#253341"}
      strokeWidth="1.8"
      strokeLinejoin="round"
      strokeLinecap="round"
    >
      {piece.type === "p" && <path d="M13 37Q14 31 20 27L20 24C10 20 15 8 24 8S38 20 28 24V27Q34 31 35 37Z" />}
      {piece.type === "r" && <path d="M12 37L15 32V19L10 15V6H16V11H21V6H27V11H32V6H38V15L33 19V32L36 37Z" />}
      {piece.type === "k" && (
        <>
          <path d="M24 3V14M19 7H29" strokeWidth="3" />
          <path d="M13 36L11 28Q-2 11 16 14L19 15Q24 7 29 15Q49 10 37 28L35 36Z" />
        </>
      )}
      {piece.type === "q" && (
        <>
          <path d="M13 37L6 16L16 24L14 10L21 21L24 6L28 21L34 10L32 24L42 16L35 37Z" />
          {[
            [6, 15],
            [14, 9],
            [24, 6],
            [34, 9],
            [42, 15],
          ].map(([x, y]) => (
            <circle key={x} cx={x} cy={y} r="2.7" />
          ))}
        </>
      )}
      {piece.type === "b" && (
        <>
          <circle cx="24" cy="6" r="3" />
          <path d="M12 37Q20 32 18 29C5 21 22 11 24 9C26 11 43 21 30 29Q28 32 36 37Z" />
        </>
      )}
      {piece.type === "n" && (
        <path d="M11 37C11 30 27 26 23 18Q20 24 10 29L6 24L14 11L13 5L21 8L25 4L26 8C39 13 36 24 39 37Z" />
      )}
      <g stroke={light ? "#27353c" : "#bcc9cf"} fill="none" strokeWidth="1.45">
        {piece.type === "n" ? (
          <path d="M17 15H18M28 13Q36 20 34 32M11 25L12 24" />
        ) : piece.type === "r" ? (
          <path d="M16 20H32M15 31H33" />
        ) : piece.type === "b" ? (
          <path d="M19 29H29M21 15L26 22" />
        ) : piece.type === "p" ? (
          <path d="M20 25H28" />
        ) : (
          <path d="M12 29Q24 24 36 29M14 33Q24 29 34 33" />
        )}
        {piece.type === "k" && <path d="M19 16L24 25L29 16" />}
      </g>
      <path d="M10 36H38L41 42H7Z" />
    </svg>
  );
}

type Props = {
  fen: string;
  black: boolean;
  mark?: string;
  hint?: string;
  onMove?: (m: Move) => void;
  disabled?: boolean;
};
export function ReviewBoard({ fen, black, mark, hint, onMove, disabled }: Props) {
  const [source, select] = useState<Square | null>(null);
  const [choices, choose] = useState<Move[]>([]);
  const board = new Chess(fen);
  const options = source ? board.moves({ square: source, verbose: true }) : [];
  function squareClick(sq: Square) {
    if (!onMove || disabled) return;
    const matches = options.filter((m) => m.to === sq);
    if (matches.length > 1) {
      choose(matches);
      return;
    }
    if (matches.length) {
      select(null);
      onMove(matches[0]);
      return;
    }
    select(sq !== source && board.get(sq)?.color === board.turn() ? sq : null);
  }
  const files = [..."abcdefgh"],
    ranks = [..."87654321"];
  if (black) {
    files.reverse();
    ranks.reverse();
  }
  const cells = ranks.flatMap((rank) => files.map((file) => (file + rank) as Square));
  return (
    <div className="rv-board" aria-label={onMove ? "Play your move" : "Game position"}>
      {cells.map((sq, i) => {
        const piece = board.get(sq);
        const legal = options.some((m) => m.to === sq);
        const hot = mark?.slice(0, 2) === sq || mark?.slice(2, 4) === sq;
        const contents = (
          <>
            {i % 8 === 0 && <i>{sq[1]}</i>}
            {i > 55 && <small>{sq[0]}</small>}
            {piece && <PieceArt piece={piece} />}
            {legal && <span className={piece ? "rv-ring" : "rv-dot"} />}
          </>
        );
        const attrs = {
          className: [
            "rv-square",
            (i + Math.floor(i / 8)) % 2 === 0 ? "pale" : "deep",
            hot ? "played" : "",
            source === sq ? "selected" : "",
            sq === hint ? "clue" : "",
          ].join(" "),
          "aria-label":
            sq + (piece ? " " + (piece.color === "w" ? "white " : "black ") + names[piece.type] : " empty"),
        };
        return onMove ? (
          <button {...attrs} key={sq} disabled={disabled} onClick={() => squareClick(sq)}>
            {contents}
          </button>
        ) : (
          <div {...attrs} key={sq}>
            {contents}
          </div>
        );
      })}
      {choices.length > 0 && (
        <div className="rv-promote">
          {choices.map((m) => (
            <button
              key={m.promotion}
              onClick={() => {
                choose([]);
                select(null);
                onMove?.(m);
              }}
            >
              {names[m.promotion!]}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
