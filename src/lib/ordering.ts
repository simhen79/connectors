export const POSITION_STEP = 1000;

/**
 * Once two neighbours are this close, halving the gap again risks float64
 * running out of room and two rows sharing a position — at which point the
 * order goes non-deterministic. Rebalance instead.
 */
const MIN_GAP = 0.0001;

/**
 * Midpoint insertion: a drop is one UPDATE of one row, with no renumbering of
 * the column. That is what keeps dragging feeling instant.
 */
export function positionBetween(prev?: number, next?: number): number {
  if (prev === undefined && next === undefined) return POSITION_STEP;
  if (prev === undefined) return next! - POSITION_STEP;
  if (next === undefined) return prev + POSITION_STEP;
  return (prev + next) / 2;
}

export function needsRebalance(prev?: number, next?: number): boolean {
  return prev !== undefined && next !== undefined && next - prev < MIN_GAP;
}

/** Clean multiples of POSITION_STEP for a list that has been rebalanced. */
export function rebalancedPositions(count: number): number[] {
  return Array.from({ length: count }, (_, i) => (i + 1) * POSITION_STEP);
}
