import { unitIntervalS } from '@domain/progression';
import type { HandMode } from '@domain/runParams';

/**
 * §X — a progression interval as the run actually showed it. `interval_s` is the shared
 * per-triplet interval; a Single run shows each card for a third of it.
 */
export function formatUnitSeconds(interval_s: number, hand: HandMode): string {
  const s = unitIntervalS(interval_s, hand);
  return hand === 'single' ? `${s.toFixed(2)}s` : `${s.toFixed(1)}s`;
}

export function unitLabel(hand: HandMode): string {
  return hand === 'single' ? 'per card' : 'per triplet';
}

export function formatUnitInterval(interval_s: number, hand: HandMode): string {
  return `${formatUnitSeconds(interval_s, hand)} ${unitLabel(hand)}`;
}
