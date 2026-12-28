import { cn } from "@/lib/utils";

/**
 * The brand in one shape. A right answer is a whole dot; a mistake is the
 * same dot, cut and slipped by one step. What each shape means never depends
 * on its colour:
 *
 *   whole   right
 *   slip    wrong: one step went astray
 *   half    right so far, not finished
 *   ring    nothing yet, or not sure
 *
 * Changing `shape` animates, so a mistake that gets fixed slides back whole.
 */
export type DotShape = "whole" | "slip" | "half" | "ring";

export function Dot({ shape = "whole", className, style }: { shape?: DotShape; className?: string; style?: React.CSSProperties }) {
  return <span className={cn("dot", className)} data-shape={shape} style={style} aria-hidden="true"><i /><i /></span>;
}
