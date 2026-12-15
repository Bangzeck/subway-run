export const PLAYER_STYLES = [
  { id: 'classic', label: 'styleClassic', swatch: '#ee5b52' },
  { id: 'ocean', label: 'styleOcean', swatch: '#28a9dc' },
  { id: 'ember', label: 'styleEmber', swatch: '#f07942' },
  { id: 'violet', label: 'styleViolet', swatch: '#9b69e8' },
] as const;

export type PlayerStyleId = (typeof PLAYER_STYLES)[number]['id'];
export const DEFAULT_PLAYER_STYLE: PlayerStyleId = 'ocean';

export function isPlayerStyleId(value: unknown): value is PlayerStyleId {
  return PLAYER_STYLES.some((style) => style.id === value);
}
