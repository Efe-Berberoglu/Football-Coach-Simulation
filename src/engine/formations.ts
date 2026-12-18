/**
 * The 12 formations. Slot ids are the position plus an L/C/R side when a line
 * holds several players of the same kind ("LCB", "RST"). Coordinates are from
 * the team's own view: x 0 = own goal, 100 = opponent goal; y 0 = left, 100 = right.
 */

import type { FormationId, Position, SlotId } from '../core/types';

export interface FormationSlot {
  slot: SlotId;
  position: Position;
  x: number;
  y: number;
}

const SLOTS: Readonly<Record<FormationId, string>> = {
  '4-4-2': 'GK LB LCB RCB RB LM LCM RCM RM LST RST',
  '4-3-3': 'GK LB LCB RCB RB LCM CM RCM LW ST RW',
  '4-2-3-1': 'GK LB LCB RCB RB LDM RDM LW AM RW ST',
  '4-1-4-1': 'GK LB LCB RCB RB DM LM LCM RCM RM ST',
  '4-4-1-1': 'GK LB LCB RCB RB LM LCM RCM RM AM ST',
  '4-1-2-1-2': 'GK LB LCB RCB RB DM LCM RCM AM LST RST',
  '4-5-1': 'GK LB LCB RCB RB LM LCM CM RCM RM ST',
  '3-5-2': 'GK LCB CB RCB LWB LCM CM RCM RWB LST RST',
  '3-4-3': 'GK LCB CB RCB LM LCM RCM RM LW ST RW',
  '3-4-2-1': 'GK LCB CB RCB LWB LCM RCM RWB LAM RAM ST',
  '5-3-2': 'GK LWB LCB CB RCB RWB LCM CM RCM LST RST',
  '5-4-1': 'GK LWB LCB CB RCB RWB LM LCM RCM RM ST',
};

export const FORMATION_IDS = Object.keys(SLOTS) as FormationId[];

const DEPTH: Readonly<Record<Position, number>> = {
  GK: 4, CB: 20, LB: 26, RB: 26, LWB: 34, RWB: 34, DM: 38, CM: 50, LM: 54, RM: 54,
  AM: 66, LW: 74, RW: 74, ST: 84,
};

const isPosition = (s: string): s is Position => s in DEPTH;

function build(spec: string): FormationSlot[] {
  const names = spec.split(' ');
  return names.map((slot) => {
    // "LCB" -> CB on the left; "LB" and "CM" are positions themselves.
    const position = isPosition(slot) ? slot : slot.slice(1);
    if (!isPosition(position)) throw new Error(`Unknown slot ${slot}`);
    let y = 50;
    if (position !== slot) {
      const offset = names.includes(position) ? 24 : 14; // wider when someone stands between them
      y = slot.startsWith('L') ? 50 - offset : 50 + offset;
    } else if (slot.length > 1 && /^[LR]/.test(slot)) {
      y = slot.startsWith('L') ? 10 : 90;
    }
    return { slot, position, x: DEPTH[position], y };
  });
}

export const FORMATIONS = Object.fromEntries(
  FORMATION_IDS.map((id) => [id, build(SLOTS[id])]),
) as unknown as Readonly<Record<FormationId, readonly FormationSlot[]>>;
