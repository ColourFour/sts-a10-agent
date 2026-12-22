import { useState } from "react";
import { Chess, type Square, type Move } from "chess.js";
import { names } from "./reviewTools";

import { PieceArt } from "../../../components/chess/PieceArt";
import { MoveBadge } from "./MoveBadge";
import type { IndividualMoveClassification } from "./chessIndividualGameReview";

type Props = {
  fen: string;
  black: boolean;
  mark?: string;
  grade?: IndividualMoveClassification;
  hint?: string;
  onMove?: (m: Move) => void;
  disabled?: boolean;
};
export function ReviewBoard({ fen, black, mark, grade, hint, onMove, disabled }: Props) {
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
            {grade && mark?.slice(2, 4) === sq && <MoveBadge grade={grade} />}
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
