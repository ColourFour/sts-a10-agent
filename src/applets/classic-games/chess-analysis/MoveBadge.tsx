import { BookOpen, Check, Frown, Star, ThumbsDown, ThumbsUp, X } from "lucide-react";
import type { IndividualMoveClassification as Grade } from "./chessIndividualGameReview";

const icons = {
  brilliant: "!!", great: "!", tricky: "!?", book: <BookOpen />, best: <Star fill="currentColor"/>,
  excellent: <ThumbsUp fill="currentColor"/>, good: <Check/>, inaccuracy: "?!",
  mistake: <ThumbsDown fill="currentColor"/>, miss: <X/>, blunder: <Frown/>,
};
export function MoveBadge({ grade }: { grade: Grade }) {
  return <span className={"move-badge grade-" + grade} aria-hidden="true" title={grade}>{icons[grade]}</span>;
}
