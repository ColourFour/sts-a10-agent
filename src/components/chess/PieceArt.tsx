import type { Piece } from "chess.js";

export function FenPiece({ symbol }: { symbol: string }) {
  return <PieceArt piece={{ type: symbol.toLowerCase() as Piece["type"], color: symbol === symbol.toUpperCase() ? "w" : "b" }} />;
}

// A single set of scalable silhouettes for the board, previews and player cards.
export function PieceArt({ piece }: { piece: Piece }) {
  const white = piece.color === "w";
  const ink = "#080e19";
  const detail = white ? ink : "#fff";
  return (
    <svg className="piece-art" viewBox="0 0 48 48" aria-hidden="true"
      stroke={ink} fill={white ? "#fff" : "#05070c"} strokeWidth="1.65" strokeLinejoin="round" strokeLinecap="round">
      {piece.type === "p" && <path d="M10 43Q10 34 17 29C13 25 15 19 20 17A6.7 6.7 0 1 1 28 17C33 19 35 25 31 29Q38 34 38 43Z" />}
      {piece.type === "r" && <>
        <path d="M9 42V37H12V33L15 30V19L10 15V6H16V10H21V6H27V10H32V6H38V15L33 19V30L36 33V37H39V42Z" />
        <path stroke={detail} fill="none" d="M11 15H37M16 19H32M16 30H32M13 33H35M13 37H35"/>
      </>}
      {piece.type === "n" && <>
        <path d="M10 42C11 34 21 29 22 20L13 26Q10 32 5 28L3 24L10 12L13 10L12 3L20 7L24 3L26 8C40 10 43 27 44 42Z" />
        <path fill="none" stroke={detail} strokeWidth="2" d="M29 12C37 17 37 28 38 39M14 16l1-1M8 25l1-1"/>
      </>}
      {piece.type === "q" && <>
        <path d="M11 31L5 14L15 24L14 9L21 22L24 6L27 22L34 9L33 24L43 14L37 31Q34 35 39 42Q24 39 9 42Q14 35 11 31Z"/>
        {[[5,13],[14,8],[24,5],[34,8],[43,13]].map(([cx,cy])=><circle key={cx} cx={cx} cy={cy} r="2.7"/>)}
        <path fill="none" stroke={detail} d="M12 30Q24 24 36 30M13 34Q24 29 35 34M12 38Q24 34 36 38"/>
      </>}
      {piece.type === "k" && <>
        <path d="M24 3V12M19 7H29" strokeWidth="2.8" />
        <path d="M11 30C-3 13 9 8 18 15Q24 4 30 15C39 8 51 13 37 30L36 40Q24 45 12 40Z" />
        <path fill="none" stroke={detail} d="M18 16L24 26L30 16M12 29Q24 23 36 29M13 34Q24 28 35 34M13 39Q24 33 35 39"/>
      </>}
      {piece.type === "b" && <>
        <path d="M14 32V29Q3 19 24 7Q45 19 34 29V32L29 35Q32 39 44 38V42Q31 45 24 40Q17 45 4 42V38Q16 39 19 35Z"/>
        <circle cx="24" cy="6" r="3.3"/>
        <path fill="none" stroke={detail} d="M15 29Q24 26 33 29M16 32H32M20 35H28M24 15V24M20 19H28"/>
      </>}
    </svg>
  );
}
