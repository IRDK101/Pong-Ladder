// Elo ratings for Ranked online matches (players; progress/elo.ts rates characters). Everyone starts at 1000; after a
// Ranked match each player's rating moves by K × (result − expected), where
// "expected" comes from the two ratings before the match (a win over a stronger
// player gains more than a win over a weaker one). Each player updates their own
// rating from the opponent's rating at the start, so both sides agree.

export const ELO_START = 1000;
export const ELO_K = 32;

/** The chance `a` beats `b`, by the Elo formula. */
export function eloExpected(a: number, b: number): number {
  return 1 / (1 + Math.pow(10, (b - a) / 400));
}

/** A rating after a match against `opp`. */
export function eloAfter(mine: number, opp: number, won: boolean, k = ELO_K): number {
  return Math.round(mine + k * ((won ? 1 : 0) - eloExpected(mine, opp)));
}

export interface RankedRecord {
  elo: number;
  wins: number;
  losses: number;
}

/** A player's Ranked record from their profile card (missing parts are a new player's). */
export function rankedOf(card: { elo?: unknown; rankedW?: unknown; rankedL?: unknown } | null | undefined): RankedRecord {
  const num = (v: unknown, d: number) => (typeof v === 'number' && Number.isFinite(v) ? v : d);
  return { elo: Math.round(num(card?.elo, ELO_START)), wins: Math.max(0, Math.floor(num(card?.rankedW, 0))), losses: Math.max(0, Math.floor(num(card?.rankedL, 0))) };
}

/** Has this player played a Ranked match? (Only they are on the rating board.) */
export function isRanked(card: Parameters<typeof rankedOf>[0]): boolean {
  const r = rankedOf(card);
  return r.wins + r.losses > 0;
}
