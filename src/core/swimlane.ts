export const MIN_LANE_HEIGHT = 96;

/** An omitted height lets the band extend to the bottom of the stage. */
export function laneHeight(value: unknown): { height?: number } {
  return typeof value === 'number' && Number.isFinite(value) && value >= MIN_LANE_HEIGHT
    ? { height: Math.round(value) }
    : {};
}
