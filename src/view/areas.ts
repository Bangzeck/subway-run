export type AreaId = 'city' | 'depot' | 'night';

export const AREA_LENGTH = 1000;
export const AREA_TRANSITION_LENGTH = 100;
const AREA_ORDER: AreaId[] = ['city', 'depot', 'night'];

export function areaAt(distance: number): AreaId {
  const safeDistance = Math.max(0, Number.isFinite(distance) ? distance : 0);
  return AREA_ORDER[Math.floor(safeDistance / AREA_LENGTH) % AREA_ORDER.length];
}

export function areaTransitionAt(distance: number): { from: AreaId; to: AreaId; mix: number } {
  const safeDistance = Math.max(0, Number.isFinite(distance) ? distance : 0);
  const segment = Math.floor(safeDistance / AREA_LENGTH);
  const from = AREA_ORDER[segment % AREA_ORDER.length];
  const localDistance = safeDistance - segment * AREA_LENGTH;
  const start = AREA_LENGTH - AREA_TRANSITION_LENGTH;
  if (localDistance < start) return { from, to: from, mix: 0 };
  const next = AREA_ORDER[(segment + 1) % AREA_ORDER.length];
  const t = Math.min(1, Math.max(0, (localDistance - start) / AREA_TRANSITION_LENGTH));
  const mix = t * t * (3 - 2 * t);
  return { from, to: next, mix };
}
