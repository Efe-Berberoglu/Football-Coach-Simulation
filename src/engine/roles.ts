/**
 * A small set of player roles. Each shifts what a player contributes, always as
 * a trade-off: the four effects of a role add up to 0, so no role is simply better.
 * Labels: i18n keys "role.<id>" and "role.<id>.desc".
 */

import type { AttributeKey, Position, RoleId } from '../core/types';

export interface RoleEffect {
  /** Share added to the player's contribution, e.g. 0.06 = +6 %. */
  attack: number;
  control: number;
  defence: number;
  /** Resistance to counter-attacks: holding position (+) or leaving space behind (-). */
  cover: number;
}

export interface RoleDef {
  id: RoleId;
  positions: readonly Position[];
  effect: RoleEffect;
  /** Attributes that decide how well the role is played; shown in the UI. */
  keyAttributes: readonly AttributeKey[];
}

const role = (
  id: RoleId,
  positions: string,
  [attack, control, defence, cover]: [number, number, number, number],
  keys: string,
): RoleDef => ({
  id,
  positions: positions.split(' ') as Position[],
  effect: { attack, control, defence, cover },
  keyAttributes: keys.split(' ') as AttributeKey[],
});

/** The first role listed for a position is its neutral default. */
export const ROLES: readonly RoleDef[] = [
  role('goalkeeper', 'GK', [0, 0, 0, 0], 'gkReflexes gkHandling gkPositioning'),
  role('sweeperKeeper', 'GK', [0, 0.04, 0.02, -0.06], 'gkPositioning gkKicking reactions'),
  role('centralDefender', 'CB', [0, 0, 0, 0], 'marking tackling interceptions'),
  role('ballPlayingDefender', 'CB', [0.02, 0.05, -0.03, -0.04], 'passing composure vision'),
  role('stopper', 'CB', [0, -0.03, 0.07, -0.04], 'tackling aggression strength'),
  role('fullBack', 'LB RB LWB RWB', [0, 0, 0, 0], 'tackling interceptions stamina'),
  role('wingBack', 'LB RB LWB RWB', [0.07, 0.02, -0.03, -0.06], 'crossing pace stamina'),
  role('defensiveFullBack', 'LB RB LWB RWB', [-0.06, -0.02, 0.04, 0.04], 'marking tackling interceptions'),
  role('centralMidfielder', 'CM DM', [0, 0, 0, 0], 'passing reactions stamina'),
  role('holdingMidfielder', 'DM CM', [-0.06, -0.01, 0.03, 0.04], 'interceptions tackling reactions'),
  role('boxToBox', 'CM DM', [0.05, -0.02, 0.02, -0.05], 'stamina aggression offTheBall'),
  role('playmaker', 'CM DM AM', [0.01, 0.07, -0.05, -0.03], 'passing vision composure'),
  role('attackingMidfielder', 'AM', [0, 0, 0, 0], 'vision firstTouch dribbling'),
  role('shadowStriker', 'AM', [0.07, -0.04, -0.01, -0.02], 'offTheBall finishing acceleration'),
  role('wideMidfielder', 'LM RM', [0, 0, 0, 0], 'crossing stamina passing'),
  role('winger', 'LW RW LM RM', [0.04, -0.02, -0.01, -0.01], 'pace crossing dribbling'),
  role('insideForward', 'LW RW LM RM', [0.07, 0, -0.04, -0.03], 'finishing dribbling offTheBall'),
  role('defensiveWinger', 'LW RW LM RM', [-0.06, 0, 0.04, 0.02], 'aggression tackling stamina'),
  role('completeForward', 'ST', [0, 0, 0, 0], 'finishing offTheBall composure'),
  role('targetForward', 'ST', [-0.01, 0.04, 0, -0.03], 'heading strength jumping'),
  role('advancedForward', 'ST', [0.06, -0.05, -0.01, 0], 'pace offTheBall finishing'),
  role('pressingForward', 'ST', [-0.04, 0, 0.05, -0.01], 'aggression stamina acceleration'),
];

const BY_ID = new Map(ROLES.map((r) => [r.id, r]));
const DEFAULTS: Partial<Record<Position, RoleId>> = { DM: 'centralMidfielder', LW: 'winger', RW: 'winger' };

export function rolesFor(position: Position): RoleDef[] {
  return ROLES.filter((r) => r.positions.includes(position));
}

export function defaultRole(position: Position): RoleDef {
  const id = DEFAULTS[position];
  const found = id ? BY_ID.get(id) : rolesFor(position)[0];
  if (!found) throw new Error(`No role for ${position}`);
  return found;
}

/** The chosen role if it is valid for the position, otherwise the default. */
export function resolveRole(id: RoleId | undefined, position: Position): RoleDef {
  const chosen = id ? BY_ID.get(id) : undefined;
  return chosen?.positions.includes(position) ? chosen : defaultRole(position);
}
