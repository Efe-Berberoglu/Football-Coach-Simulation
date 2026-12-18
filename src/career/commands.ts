/** User commands. Invalid input returns ok=false with a reason; it never throws. */

import type { Career, CommandResult } from '../core/api';
import { seasonEnd, seasonOf } from '../core/calendar';
import type { Club, Command, ContractOffer, GameState, Id, Lineup, Msg, Player, SquadRole, TransferOffer } from '../core/types';
import { FORMATIONS } from '../engine/formations';
import { pickLineup } from '../engine/lineup';
import { overall } from '../engine/ratings';
import { advance, recordUserMatch } from './advance';
import { pushInbox } from './inbox';
import { fieldableSquad, matchContext } from './match';
import { resign, setObjectives, takeJob } from './board';
import { balanceStartingWages, moveBudget } from './finance';
import { talk } from './morale';
import { GROUPS, groupOf, leaveClub, squadOf } from './squads';
import { askingPrice, makeBid, proposeContract, answerIncoming, scoutPlayer } from './transfers';
import type { Fail } from './transfers';
import { fairWage, marketValue, roundMoney } from './valuation';

const OK: CommandResult = { ok: true };
/** Turns a transfer result (an offer, nothing, or a failure) into a command result. */
const done = (r: Fail | TransferOffer | undefined): CommandResult => (r && 'key' in r ? fail(r.key.replace(/^error\./, ''), r.params) : OK);
const fail = (key: string, params?: Msg['params']): CommandResult => ({
  ok: false, error: { key: `error.${key}`, ...(params ? { params } : {}) },
});

/** Reason a line-up is not legal, or undefined when it is fine. */
export function lineupProblem(state: GameState, club: Club, lineup: Lineup): string | undefined {
  const expected = FORMATIONS[lineup.formation] as (typeof FORMATIONS)[keyof typeof FORMATIONS] | undefined;
  if (!expected || lineup.tactics.formation !== lineup.formation || lineup.slots.length !== 11) return 'lineupShape';
  if (!expected.every((e) => lineup.slots.some((s) => s.slot === e.slot && s.position === e.position))) return 'lineupShape';
  const ids = [...lineup.slots.map((s) => s.playerId), ...lineup.bench];
  if (new Set(ids).size !== ids.length) return 'lineupDuplicate';
  if (lineup.bench.length > 9) return 'lineupBench';
  if (!ids.every((id) => club.squadIds.includes(id) || club.youthIds.includes(id))) return 'lineupForeign';
  const { mentality, pressing, tempo, width, directness, defensiveLine } = lineup.tactics;
  const sliders = [mentality, pressing, tempo, width, directness, defensiveLine];
  if (!sliders.every((v) => Number.isInteger(v) && v >= 1 && v <= 5)) return 'lineupShape';
  return state.players[lineup.slots.find((s) => s.position === 'GK')?.playerId ?? ''] ? undefined : 'lineupShape';
}

const ROLE_PRICE: Readonly<Record<SquadRole, number>> = {
  star: 1, important: 1, rotation: 1.05, backup: 1.15, prospect: 0.95,
};

/** Weekly wage the player asks for; unhappy players ask for more. */
export function wageDemand(player: Player, club: Club, role: SquadRole): number {
  const mood = 1 + Math.max(0, 50 - player.condition.morale) / 200;
  return Math.round(fairWage(overall(player), club.reputation) * ROLE_PRICE[role] * mood);
}

function offerContract(state: GameState, club: Club, player: Player, terms: ContractOffer): CommandResult {
  if (player.contract?.clubId !== club.id) return fail('notYourPlayer');
  if (!Number.isInteger(terms.years) || terms.years < 1 || terms.years > 5) return fail('contractYears');
  const demand = wageDemand(player, club, terms.role);
  if (!(terms.wage >= demand * 0.95)) return fail('wageTooLow', { wage: demand });
  const others = squadOf(state, club).reduce((s, p) => s + (p === player ? 0 : (p.contract?.wage ?? 0)), 0);
  if (others + terms.wage > club.finances.wageBudget) return fail('wageBudget');
  player.contract = {
    ...player.contract, wage: Math.round(terms.wage), role: terms.role, startDate: state.date,
    endDate: seasonEnd(seasonOf(state.date) + terms.years),
    ...(terms.releaseClause ? { releaseClause: terms.releaseClause } : {}),
  };
  player.condition.morale = Math.min(100, player.condition.morale + 5);
  player.value = marketValue(player, state.date);
  return OK;
}

export function apply(state: GameState, cmd: Command): CommandResult {
  if (cmd.type === 'advance') {
    return { ok: true, newInboxIds: advance(state, cmd.until).newInboxIds };
  }
  if (cmd.type === 'markRead') {
    const item = state.inbox.find((m) => m.id === cmd.inboxId);
    if (!item) return fail('notFound');
    item.read = true;
    return OK;
  }
  if (cmd.type === 'shortlist') {
    if (!state.players[cmd.playerId]) return fail('notFound');
    const rest = state.transfers.shortlist.filter((id) => id !== cmd.playerId);
    state.transfers.shortlist = cmd.on ? [...rest, cmd.playerId] : rest;
    return OK;
  }

  if (cmd.type === 'acceptJob') {
    const e = takeJob(state, cmd.clubId);
    if (e) return fail(e);
    const hired = state.clubs[cmd.clubId]!;
    state.manager.lineup = pickLineup(fieldableSquad(state, hired), hired.tactics);
    pushInbox(state, 'board', 'welcome', { club: hired.name, manager: state.manager.name, league: state.competitions[hired.leagueId]?.name ?? '' }, [{ kind: 'club', id: hired.id }]);
    return OK;
  }
  const club = state.manager.clubId ? state.clubs[state.manager.clubId] : undefined;
  if (!club) return fail('noClub');
  switch (cmd.type) {
    case 'setLineup': {
      const problem = lineupProblem(state, club, cmd.lineup);
      if (problem) return fail(problem);
      state.manager.lineup = cmd.lineup;
      club.tactics = cmd.lineup.tactics;
      return OK;
    }
    case 'autoPickLineup': {
      const tactics = state.manager.lineup?.tactics ?? club.tactics;
      if (cmd.formation && !(cmd.formation in FORMATIONS)) return fail('lineupShape');
      state.manager.lineup = pickLineup(fieldableSquad(state, club), { ...tactics, formation: cmd.formation ?? tactics.formation });
      club.tactics = state.manager.lineup.tactics;
      return OK;
    }
    case 'offerContract': {
      const player = state.players[cmd.playerId];
      if (!player) return fail('notFound');
      if (player.contract?.clubId === club.id) return offerContract(state, club, player, cmd.terms);
      return done(proposeContract(state, player, cmd.terms));
    }
    case 'makeOffer': {
      const player = state.players[cmd.playerId];
      if (!player) return fail('notFound');
      if (cmd.loan) return fail('notAvailable');
      return done(makeBid(state, player, cmd.fee, cmd.installments ?? 1, cmd.sellOnPct ?? 0));
    }
    case 'respondToOffer': {
      const offer = state.transfers.offers.find((o) => o.id === cmd.offerId);
      if (!offer) return fail('notFound');
      return done(answerIncoming(state, offer, cmd.response, cmd.counterFee));
    }
    case 'listPlayer': {
      const player = state.players[cmd.playerId];
      if (!player || player.contract?.clubId !== club.id) return fail('notYourPlayer');
      const listed = (state.transfers.listed ??= {});
      if (cmd.kind === 'loan') return fail('notAvailable');
      if (cmd.kind === 'none') { delete listed[player.id]; return OK; }
      const price = cmd.askingPrice ?? askingPrice(state, player);
      if (!Number.isFinite(price) || price < 0) return fail('transfer.badOffer');
      listed[player.id] = roundMoney(price);
      return OK;
    }
    case 'assignScout':
      if (cmd.assignment.kind !== 'player') return fail('notAvailable');
      return done(scoutPlayer(state, cmd.staffId, cmd.assignment.targetId));
    case 'releasePlayer': {
      const player = state.players[cmd.playerId];
      if (!player || !club.squadIds.includes(cmd.playerId)) return fail('notYourPlayer');
      const group = groupOf(player);
      if (squadOf(state, club).filter((p) => groupOf(p) === group).length <= GROUPS[group].min) return fail('squadTooThin');
      leaveClub(state, player);
      return OK;
    }
    case 'promoteYouth': {
      const player = state.players[cmd.playerId];
      if (!player || !club.youthIds.includes(player.id)) return fail('notYourPlayer');
      club.youthIds = club.youthIds.filter((id) => id !== player.id);
      club.squadIds.push(player.id);
      delete player.youth;
      player.condition.morale = Math.min(100, player.condition.morale + 10);
      return OK;
    }
    case 'releaseYouth': {
      const player = state.players[cmd.playerId];
      if (!player || !club.youthIds.includes(player.id)) return fail('notYourPlayer');
      leaveClub(state, player);
      return OK;
    }
    case 'talkToPlayer': {
      const player = state.players[cmd.playerId];
      if (!player) return fail('notFound');
      const e = talk(state, player, cmd.topic);
      return e ? fail(e) : OK;
    }
    case 'resign': { const e = resign(state); return e ? fail(e) : OK; }
    case 'setBudgets': { const e = moveBudget(state, club, cmd.wageBudget); return e ? fail(e) : OK; }
    case 'setTicketPrice':
      if (!Number.isFinite(cmd.price) || cmd.price < 1 || cmd.price > 500) return fail('ticketPrice');
      club.finances.ticketPrice = Math.round(cmd.price);
      return OK;
    default:
      return fail('notAvailable');
  }
}

export function startCareer(state: GameState, clubId: Id, difficulty?: GameState['settings']['difficulty']): void {
  const club = state.clubs[clubId];
  const league = club && state.competitions[club.leagueId];
  if (!club || !league) throw new Error(`Unknown club ${clubId}`);
  if (difficulty) state.settings.difficulty = difficulty;
  balanceStartingWages(state);
  state.manager.clubId = clubId;
  club.managerName = state.manager.name;
  state.manager.boardConfidence = 60;
  state.manager.lineup = pickLineup(fieldableSquad(state, club), club.tactics);
  setObjectives(state);
  pushInbox(state, 'board', 'welcome', { club: club.name, manager: state.manager.name, league: league.name }, [{ kind: 'club', id: clubId }]);
}

export const career: Career = { startCareer, apply, advance, matchContext, recordUserMatch };
