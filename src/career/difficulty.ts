/**
 * Difficulty levels (M4.2). The user picks one when taking over a club. Harder levels make
 * selling clubs and players ask for more, make stars refuse clubs below their level sooner,
 * and make AI clubs shop more sensibly and a little more often.
 */
import type { GameState } from '../core/types';

export type Difficulty = GameState['settings']['difficulty'];

export interface DifficultyProfile {
  /** Multiplies what AI clubs ask the user for their players. */
  readonly price: number;
  /** Multiplies the wage players ask the user for. */
  readonly wage: number;
  /** A star joins only clubs whose reputation is at least his own minus this. */
  readonly starGap: number;
  /** Random noise in AI transfer choices; less noise means more sensible buys. */
  readonly aiNoise: number;
  /** Extra signings an AI club may make in a summer window. */
  readonly aiExtraSignings: number;
  /** Offers the user may make before a club or player ends the talks. */
  readonly talkRounds: number;
}

export const DIFFICULTY: Readonly<Record<Difficulty, DifficultyProfile>> = {
  easy: { price: 0.9, wage: 0.9, starGap: 22, aiNoise: 3, aiExtraSignings: 0, talkRounds: 4 },
  normal: { price: 1, wage: 1, starGap: 12, aiNoise: 2, aiExtraSignings: 0, talkRounds: 3 },
  hard: { price: 1.15, wage: 1.1, starGap: 6, aiNoise: 0.5, aiExtraSignings: 1, talkRounds: 2 },
};

/** Overall rating from which a player counts as a star who cares about the club's stature. */
export const STAR_OVERALL = 78;

export const difficultyOf = (state: GameState): DifficultyProfile => DIFFICULTY[state.settings.difficulty] ?? DIFFICULTY.normal;
