/**
 * Risk warnings for a line-up and its tactics (GDD "Tactics": sliders with risk warnings). Each
 * warning names the setting, the players it worries about and why, so the user can judge it.
 * Sliders run 1..5 with 3 as neutral.
 */

import type { GameState, Lineup, Player } from '../core/types';

export interface TacticWarning {
  /** Key under tactic.warn.* */
  key: string;
  params?: Record<string, string | number>;
}

const mean = (xs: readonly number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);

export function tacticWarnings(state: GameState, lineup: Lineup): TacticWarning[] {
  const t = lineup.tactics;
  const xi = lineup.slots.map((s) => ({ slot: s, p: state.players[s.playerId] })).filter((x): x is { slot: typeof x.slot; p: Player } => x.p !== undefined);
  const out: TacticWarning[] = [];
  const centreBacks = xi.filter((x) => x.slot.position === 'CB').map((x) => x.p);
  const pace = mean(centreBacks.map((p) => (p.attributes.pace + p.attributes.acceleration) / 2));
  if (t.defensiveLine >= 4 && centreBacks.length && pace < 62) out.push({ key: 'slowHighLine', params: { pace: Math.round(pace) } });
  const outfield = xi.filter((x) => x.slot.position !== 'GK').map((x) => x.p);
  const stamina = mean(outfield.map((p) => p.attributes.stamina));
  if (t.pressing >= 4 && stamina < 66) out.push({ key: 'pressTired', params: { stamina: Math.round(stamina) } });
  const tired = outfield.filter((p) => p.condition.fitness < 75).length;
  if (t.pressing >= 4 && tired >= 3) out.push({ key: 'pressUnfit', params: { count: tired } });
  const passing = mean(outfield.map((p) => p.attributes.passing));
  if (t.tempo >= 4 && passing < 60) out.push({ key: 'tempoPassing', params: { passing: Math.round(passing) } });
  const wide = xi.filter((x) => /^(L|R)(W|M|WB|B)$/.test(x.slot.position) && x.p.attributes.crossing >= 60).length;
  if (t.width >= 4 && wide < 2) out.push({ key: 'noWidth' });
  if (t.mentality >= 4 && t.defensiveLine <= 2) out.push({ key: 'stretched' });
  if (t.directness >= 4 && !xi.some((x) => x.slot.position === 'ST' && x.p.attributes.heading + x.p.attributes.strength >= 130)) out.push({ key: 'noTarget' });
  const inXi = new Set(xi.map((x) => x.p.id));
  for (const [kind, id] of Object.entries(t.setPieceTakers ?? {})) {
    if (id && !inXi.has(id)) out.push({ key: 'takerBenched', params: { kind: `@lineup.taker.${kind}` } });
  }
  if (t.captainId && !inXi.has(t.captainId)) out.push({ key: 'captainBenched' });
  return out;
}
