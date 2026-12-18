import { useEffect, useMemo, useState } from 'react';
import type { FormEvent } from 'react';
import { MoodPanel } from '../components/MoodPanel';
import { TransferPanel } from '../components/TransferPanel';
import type { HeadlineKey } from '../../engine/ratings';
import type { AttributeKey, GameDate, Lang, Position, SquadRole } from '../../core/types';
import type { PlayerRow, PlayerView } from '../../worker/views';
import { act, notify, useGame, useQuery } from '../app/game';
import { useText } from '../app/prefs';
import { go } from '../app/router';
import {
  Button, Card, Chip, ClubName, DataTable, Empty, LinkTo, Meter, Page, Pending, Rating, Select, Stars, Stat, Tabs, TextField,
  toneOf,
} from '../components/ui';
import type { Column, Tone } from '../components/ui';
import { Portrait } from '../components/Crest';

type SquadTab = 'first' | 'academy';
type PosGroup = 'all' | 'gk' | 'def' | 'mid' | 'fwd';
type EffectKey = keyof PlayerView['conditionEffects'];

const TONE_TEXT: Record<Tone, string> = {
  good: 'text-good',
  warn: 'text-warn',
  bad: 'text-bad',
  info: 'text-info',
  neutral: 'text-muted',
};

const POS_GROUP: Record<Position, Exclude<PosGroup, 'all'>> = {
  GK: 'gk',
  CB: 'def', LB: 'def', RB: 'def', LWB: 'def', RWB: 'def',
  DM: 'mid', CM: 'mid', AM: 'mid', LM: 'mid', RM: 'mid',
  LW: 'fwd', RW: 'fwd', ST: 'fwd',
};

const POS_ORDER: Record<Position, number> = {
  GK: 0, CB: 1, LB: 2, RB: 3, LWB: 4, RWB: 5, DM: 6, CM: 7, AM: 8, LM: 9, RM: 10, LW: 11, RW: 12, ST: 13,
};

const SQUAD_ROLES: readonly SquadRole[] = ['star', 'important', 'rotation', 'backup', 'prospect'];

const ROLE_ORDER: Record<SquadRole, number> = {
  star: 5, important: 4, rotation: 3, backup: 2, prospect: 1,
};

const CONTRACT_YEARS = ['1', '2', '3', '4', '5'] as const;

const EFFECT_KEYS: readonly EffectKey[] = ['form', 'morale', 'energy', 'sharpness'];

/** The attributes behind each headline score. */
const ATTR_GROUPS: Partial<Record<HeadlineKey, readonly AttributeKey[]>> = {
  pace: ['acceleration', 'pace'],
  shooting: ['offTheBall', 'finishing', 'shotPower', 'longShots', 'volleys', 'penalties'],
  passing: ['vision', 'crossing', 'setPieces', 'passing', 'longPassing', 'curve'],
  dribbling: ['agility', 'balance', 'reactions', 'firstTouch', 'dribbling', 'composure'],
  defending: ['interceptions', 'heading', 'marking', 'tackling', 'slidingTackle'],
  physical: ['jumping', 'stamina', 'strength', 'aggression'],
};
const KEEPER_EXTRA: readonly AttributeKey[] = ['reactions', 'composure', 'agility', 'jumping', 'strength', 'passing'];
const EPOCH_MS = Date.UTC(2000, 0, 1);
const DAY_MS = 86_400_000;

const endYear = (d: GameDate): number => new Date(EPOCH_MS + d * DAY_MS).getUTCFullYear();

/** Neutral kit for portraits of players without a club. */
const DEFAULT_KIT = { primary: '#334155', secondary: '#E2E8F0' } as const;

function signedPct(ratio: number, lang: Lang, num: (n: number, maxDecimals?: number) => string): string {
  const value = Math.round(ratio * 1000) / 10;
  if (value === 0) return lang === 'tr' ? '%0' : '0%';
  const sign = value > 0 ? '+' : '-';
  const text = num(Math.abs(value), 1);
  return lang === 'tr' ? `${sign}%${text}` : `${sign}${text}%`;
}

function statusRank(p: PlayerRow, starters: ReadonlySet<string>, bench: ReadonlySet<string>): number {
  if (p.injury) return 0;
  if (p.suspendedMatches > 0) return 1;
  if (starters.has(p.id)) return 4;
  if (bench.has(p.id)) return 3;
  return 2;
}

export function Squad() {
  const { t, plural, money, num, lang } = useText();
  const squad = useQuery((g) => g.squad(), 'squad');
  const lineup = useQuery((g) => g.lineup(), 'lineup');
  const home = useQuery((g) => g.home(), 'home');
  const [tab, setTab] = useState<SquadTab>('first');
  const [group, setGroup] = useState<PosGroup>('all');
  const [search, setSearch] = useState('');

  const list = useMemo(
    () => (squad.data ? (tab === 'first' ? squad.data.players : squad.data.youth) : []),
    [squad.data, tab],
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLocaleLowerCase(lang);
    return list.filter((p) => {
      if (group !== 'all' && POS_GROUP[p.position] !== group) return false;
      if (q && !p.name.toLocaleLowerCase(lang).includes(q)) return false;
      return true;
    });
  }, [list, group, search, lang]);

  const starters = useMemo(
    () => new Set(lineup.data?.lineup.slots.map((s) => s.playerId) ?? []),
    [lineup.data],
  );
  const bench = useMemo(() => new Set(lineup.data?.lineup.bench ?? []), [lineup.data]);
  const today = home.data?.date ?? 0;
  const kit = home.data?.club.colors ?? DEFAULT_KIT;

  const columns = useMemo<Column<PlayerRow>[]>(() => [
    {
      id: 'name',
      label: t('squad.col.name'),
      sort: (p) => p.name,
      cell: (p) => (
        <LinkTo to="player" id={p.id} className="flex min-h-11 items-center gap-3 font-semibold text-ink">
          <Portrait seed={p.id} primary={kit.primary} secondary={kit.secondary} size={36} />
          <span className="flex flex-col justify-center">
            <span>{p.name}</span>
            <span className="text-xs font-normal text-muted sm:hidden">
              {t(`pos.${p.position}`)} · {num(p.age)}
            </span>
          </span>
        </LinkTo>
      ),
    },
    {
      id: 'position',
      label: t('squad.col.pos'),
      title: t('squad.col.pos.full'),
      from: 'sm',
      sort: (p) => POS_ORDER[p.position],
      cell: (p) => <span title={t(`pos.${p.position}.long`)}>{t(`pos.${p.position}`)}</span>,
    },
    {
      id: 'age',
      label: t('squad.col.age'),
      align: 'right',
      from: 'sm',
      sort: (p) => p.age,
      cell: (p) => num(p.age),
    },
    {
      id: 'overall',
      label: t('squad.col.ovr'),
      title: t('squad.col.ovr.full'),
      align: 'right',
      sort: (p) => p.overall,
      cell: (p) => <Rating value={p.overall} />,
    },
    {
      id: 'potential',
      label: t('squad.col.pot'),
      title: t('squad.col.pot.full'),
      align: 'right',
      from: 'md',
      sort: (p) => p.report.potential[0] + p.report.potential[1],
      cell: (p) => <Stars low={p.report.potential[0]} high={p.report.potential[1]} />,
    },
    {
      id: 'fitness',
      label: t('squad.col.fit'),
      title: t('squad.col.fit.full'),
      align: 'right',
      sort: (p) => p.fitness,
      cell: (p) => <span className={`font-semibold ${TONE_TEXT[toneOf(p.fitness)]}`}>{num(p.fitness)}</span>,
    },
    {
      id: 'morale',
      label: t('squad.col.morale'),
      align: 'right',
      from: 'md',
      sort: (p) => p.morale,
      cell: (p) => <span className={`font-semibold ${TONE_TEXT[toneOf(p.morale)]}`}>{num(p.morale)}</span>,
    },
    {
      id: 'form',
      label: t('squad.col.form'),
      align: 'right',
      from: 'md',
      sort: (p) => p.form,
      cell: (p) => (p.form > 0 ? num(p.form, 1) : '-'),
    },
    {
      id: 'value',
      label: t('squad.col.value'),
      align: 'right',
      from: 'lg',
      sort: (p) => p.value,
      cell: (p) => money(p.value),
    },
    {
      id: 'wage',
      label: t('squad.col.wage'),
      align: 'right',
      from: 'lg',
      sort: (p) => p.wage,
      cell: (p) => money(p.wage),
    },
    {
      id: 'contract',
      label: t('squad.col.contract'),
      title: t('squad.col.contract.full'),
      align: 'right',
      from: 'lg',
      sort: (p) => p.contractEnd ?? 0,
      cell: (p) => (p.contractEnd !== undefined ? String(endYear(p.contractEnd)) : '-'),
    },
    {
      id: 'role',
      label: t('squad.col.role'),
      from: 'lg',
      sort: (p) => (p.role ? ROLE_ORDER[p.role] : 0),
      cell: (p) => (p.role ? t(`squadRole.${p.role}`) : '-'),
    },
    {
      id: 'apps',
      label: t('squad.col.apps'),
      title: t('squad.col.apps.full'),
      align: 'right',
      from: 'lg',
      sort: (p) => p.season.apps,
      cell: (p) => num(p.season.apps),
    },
    {
      id: 'goals',
      label: t('squad.col.goals'),
      title: t('squad.col.goals.full'),
      align: 'right',
      from: 'lg',
      sort: (p) => p.season.goals,
      cell: (p) => num(p.season.goals),
    },
    {
      id: 'assists',
      label: t('squad.col.assists'),
      title: t('squad.col.assists.full'),
      align: 'right',
      from: 'lg',
      sort: (p) => p.season.assists,
      cell: (p) => num(p.season.assists),
    },
    {
      id: 'avgRating',
      label: t('squad.col.rating'),
      title: t('squad.col.rating.full'),
      align: 'right',
      from: 'lg',
      sort: (p) => (p.season.apps > 0 ? p.season.ratingSum / p.season.apps : 0),
      cell: (p) => (p.season.apps > 0 ? num(p.season.ratingSum / p.season.apps, 2) : '-'),
    },
    {
      id: 'status',
      label: t('squad.col.status'),
      sort: (p) => statusRank(p, starters, bench),
      cell: (p) => (
        <div className="flex flex-wrap gap-1">
          {p.injury && (
            <Chip tone="bad">
              {t('squad.status.injured', { time: plural('unit.days', Math.max(1, p.injury.returnDate - today)) })}
            </Chip>
          )}
          {p.suspendedMatches > 0 && (
            <Chip tone="warn">
              {t('squad.status.suspended', { time: plural('unit.matches', p.suspendedMatches) })}
            </Chip>
          )}
          {starters.has(p.id) && <Chip tone="good">{t('squad.status.xi')}</Chip>}
          {bench.has(p.id) && <Chip tone="info">{t('squad.status.bench')}</Chip>}
        </div>
      ),
    },
  ], [t, plural, money, num, starters, bench, today, kit]);

  if (!squad.data || !lineup.data || !home.data) {
    return <Pending failed={squad.failed || lineup.failed || home.failed} />;
  }

  const { wageTotal, wageBudget } = squad.data;
  const wageTone: Tone = wageTotal > wageBudget ? 'bad' : wageTotal > wageBudget * 0.9 ? 'warn' : 'good';
  const avgAge = list.length > 0 ? num(list.reduce((s, p) => s + p.age, 0) / list.length, 1) : '-';

  return (
    <Page
      title={t('nav.squad')}
      aside={
        <Tabs
          label={t('squad.tabs')}
          value={tab}
          onChange={setTab}
          options={[
            { value: 'first', label: t('squad.tab.first') },
            { value: 'academy', label: t('squad.tab.academy') },
          ]}
        />
      }
    >
      <Card>
        <div className="grid items-center gap-4 sm:grid-cols-2 lg:grid-cols-[2fr_1fr_1fr]">
          <Meter
            label={t('squad.wages')}
            value={wageTotal}
            max={Math.max(1, wageBudget)}
            tone={wageTone}
            text={`${money(wageTotal)} / ${money(wageBudget)}`}
          />
          <Stat label={t('squad.count')} value={num(list.length)} />
          <Stat label={t('squad.avgAge')} value={avgAge} />
        </div>
      </Card>

      <Card>
        <div className="mb-4 grid gap-3 sm:grid-cols-2">
          <Select
            label={t('squad.filter.position')}
            value={group}
            onChange={setGroup}
            options={[
              { value: 'all', label: t('ui.all') },
              { value: 'gk', label: t('squad.filter.gk') },
              { value: 'def', label: t('squad.filter.def') },
              { value: 'mid', label: t('squad.filter.mid') },
              { value: 'fwd', label: t('squad.filter.fwd') },
            ]}
          />
          <TextField label={t('squad.filter.search')} value={search} onChange={setSearch} />
        </div>

        {filtered.length === 0 ? (
          <Empty>{t(list.length === 0 ? 'squad.empty' : 'squad.noMatch')}</Empty>
        ) : (
          <DataTable
            caption={t('squad.tableCaption')}
            columns={columns}
            rows={filtered}
            rowKey={(p) => p.id}
            initialSort={{ id: 'overall', descending: true }}
          />
        )}
      </Card>
    </Page>
  );
}

/** The staff's opinion in words. */
function ReportCard({ player }: { player: PlayerView }) {
  const { t } = useText();
  const { ability, potential: [low, high], confidence } = player.report;
  const ceiling = (low + high) / 2;
  const verdict = ceiling - ability < 0.5 ? 'reached' : ceiling >= 4.5 ? 'star' : ceiling >= 3.5 ? 'important' : ceiling >= 2.5 ? 'regular' : 'limited';
  return (
    <Card title={t('report.title')}>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label={t('report.ability')} value={<Stars low={ability} />} />
        <Stat label={t('squad.col.pot.full')} value={<Stars low={low} high={high} />} />
        <Stat label={t('report.confidence')} value={t(`report.confidence.${confidence}`)} />
        {player.character && <Stat label={t('report.character')} value={t(`character.${player.character}`)} hint={t(`character.${player.character}.hint`)} />}
      </div>
      <p className="mt-3">{t(`report.verdict.${verdict}`)}</p>
      <p className="mt-1 text-sm text-muted">{t('report.note')}</p>
    </Card>
  );
}

function ContractCard({ player }: { player: PlayerView }) {
  const { t, plural, money, date } = useText();
  const busy = useGame((s) => s.busy);
  const [years, setYears] = useState<(typeof CONTRACT_YEARS)[number]>('3');
  const [role, setRole] = useState<SquadRole>(player.role ?? 'rotation');
  const [wage, setWage] = useState(String(player.wageDemand ?? player.wage));
  const [confirmRelease, setConfirmRelease] = useState(false);

  useEffect(() => {
    setRole(player.role ?? 'rotation');
    setWage(String(player.wageDemand ?? player.wage));
    setConfirmRelease(false);
  }, [player.id, player.role, player.wageDemand, player.wage]);

  const parsedWage = Number(wage);
  const validWage = Number.isFinite(parsedWage) && parsedWage > 0;

  const submitRenewal = async (e?: FormEvent) => {
    e?.preventDefault();
    if (!validWage) return;
    const ok = await act({
      type: 'offerContract',
      playerId: player.id,
      terms: { wage: Math.round(parsedWage), years: Number(years), role },
    });
    if (ok) notify({ key: 'player.renewed', params: { name: player.name } });
  };

  const promote = async () => {
    const ok = await act({ type: 'promoteYouth', playerId: player.id });
    if (ok) notify({ key: 'player.promoted', params: { name: player.name } });
  };

  const release = async () => {
    const ok = await act(
      player.youth ? { type: 'releaseYouth', playerId: player.id } : { type: 'releasePlayer', playerId: player.id },
    );
    if (ok) {
      notify({ key: 'player.released', params: { name: player.name } });
      go('squad');
    }
  };

  return (
    <Card title={t('player.contract')}>
      <div className="grid gap-3 sm:grid-cols-3">
        <Stat
          label={t('squad.col.wage')}
          value={player.wage > 0 ? t('player.wagePerWeek', { wage: money(player.wage) }) : '-'}
        />
        <Stat
          label={t('player.contractEnd')}
          value={player.contractEnd !== undefined ? date(player.contractEnd) : t('player.freeAgent')}
        />
        <Stat label={t('squad.col.role')} value={player.role ? t(`squadRole.${player.role}`) : '-'} />
      </div>

      {player.isOwn && !player.youth && (
        <div className="mt-4 flex flex-col gap-4 border-t border-line pt-4">
          <form onSubmit={(e) => void submitRenewal(e)} className="flex flex-col gap-3">
            <h3 className="text-base font-semibold">{t('player.renewTitle')}</h3>
            {player.wageDemand !== undefined && (
              <p className="text-sm text-muted">
                {t('player.wageDemandHint', { wage: money(player.wageDemand) })}
              </p>
            )}
            <div className="grid gap-3 sm:grid-cols-3">
              <Select
                label={t('player.renewYears')}
                value={years}
                onChange={setYears}
                options={CONTRACT_YEARS.map((y) => ({ value: y, label: plural('unit.years', Number(y)) }))}
              />
              <Select
                label={t('player.renewRole')}
                value={role}
                onChange={setRole}
                options={SQUAD_ROLES.map((r) => ({ value: r, label: t(`squadRole.${r}`) }))}
              />
              <TextField label={t('player.renewWage')} type="number" value={wage} onChange={setWage} />
            </div>
            <div>
              <Button kind="primary" disabled={busy || !validWage} onClick={() => void submitRenewal()}>
                {t('player.renewSubmit')}
              </Button>
            </div>
          </form>

          <div className="border-t border-line pt-4">
            {confirmRelease ? (
              <div className="flex flex-wrap items-center gap-2">
                <p className="w-full text-sm text-bad sm:w-auto sm:flex-1">
                  {t('player.releaseConfirm', { name: player.name })}
                </p>
                <Button kind="danger" disabled={busy} onClick={() => void release()}>
                  {t('player.confirmRelease')}
                </Button>
                <Button disabled={busy} onClick={() => setConfirmRelease(false)}>
                  {t('ui.cancel')}
                </Button>
              </div>
            ) : (
              <Button kind="danger" disabled={busy} onClick={() => setConfirmRelease(true)}>
                {t('player.release')}
              </Button>
            )}
          </div>
        </div>
      )}

      {player.isOwn && player.youth && (
        <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-line pt-4">
          <Button kind="primary" disabled={busy} onClick={() => void promote()}>
            {t('player.promote')}
          </Button>
          {confirmRelease ? (
            <>
              <p className="w-full text-sm text-bad">{t('player.releaseConfirm', { name: player.name })}</p>
              <Button kind="danger" disabled={busy} onClick={() => void release()}>
                {t('player.confirmRelease')}
              </Button>
              <Button disabled={busy} onClick={() => setConfirmRelease(false)}>
                {t('ui.cancel')}
              </Button>
            </>
          ) : (
            <Button kind="danger" disabled={busy} onClick={() => setConfirmRelease(true)}>
              {t('player.releaseYouth')}
            </Button>
          )}
        </div>
      )}
    </Card>
  );
}

type HistoryRow = PlayerView['history'][number];

export function PlayerScreen({ id }: { id: string }) {
  const { t, plural, money, num, date, season, lang } = useText();
  const { data: player, failed } = useQuery((g) => g.player(id), id);
  const home = useQuery((g) => g.home(), 'home');

  const historyColumns = useMemo<Column<HistoryRow>[]>(() => [
    {
      id: 'season',
      label: t('player.col.season'),
      sort: (h) => h.seasonId,
      cell: (h) => season(h.seasonId),
    },
    {
      id: 'club',
      label: t('player.col.club'),
      sort: (h) => h.club,
      cell: (h) => h.club,
    },
    {
      id: 'competition',
      label: t('player.col.competition'),
      from: 'sm',
      sort: (h) => h.competition,
      cell: (h) => h.competition,
    },
    {
      id: 'apps',
      label: t('squad.col.apps'),
      title: t('squad.col.apps.full'),
      align: 'right',
      sort: (h) => h.line.apps,
      cell: (h) => num(h.line.apps),
    },
    {
      id: 'goals',
      label: t('squad.col.goals'),
      title: t('squad.col.goals.full'),
      align: 'right',
      sort: (h) => h.line.goals,
      cell: (h) => num(h.line.goals),
    },
    {
      id: 'assists',
      label: t('squad.col.assists'),
      title: t('squad.col.assists.full'),
      align: 'right',
      from: 'sm',
      sort: (h) => h.line.assists,
      cell: (h) => num(h.line.assists),
    },
    {
      id: 'rating',
      label: t('squad.col.rating'),
      title: t('squad.col.rating.full'),
      align: 'right',
      from: 'md',
      sort: (h) => (h.line.apps > 0 ? h.line.ratingSum / h.line.apps : 0),
      cell: (h) => (h.line.apps > 0 ? num(h.line.ratingSum / h.line.apps, 2) : '-'),
    },
    {
      id: 'minutes',
      label: t('player.col.minutes'),
      title: t('player.minutes'),
      align: 'right',
      from: 'lg',
      sort: (h) => h.line.minutes,
      cell: (h) => num(h.line.minutes),
    },
  ], [t, season, num]);

  if (player === undefined) return <Pending failed={failed} />;

  if (player === null) {
    return (
      <Page title={t('player.notFound')} aside={<Button onClick={() => go('squad')}>{t('ui.back')}</Button>}>
        <Empty>{t('player.notFound')}</Empty>
      </Page>
    );
  }

  const isGk = player.position === 'GK';
  const totalEffect = EFFECT_KEYS.reduce((sum, key) => sum + player.conditionEffects[key], 0);
  const totalRounded = Math.round(totalEffect * 1000) / 10;
  const stats = player.season;
  const today = home.data?.date;

  return (
    <Page title={player.name} aside={<Button onClick={() => go('squad')}>{t('ui.back')}</Button>}>
      <Card>
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-line pb-4">
          <div className="flex flex-wrap items-center gap-3">
            <Portrait seed={player.id} primary={(player.club?.colors ?? DEFAULT_KIT).primary} secondary={(player.club?.colors ?? DEFAULT_KIT).secondary} size={96} title={player.name} />
            {player.club ? (
              <ClubName club={player.club} size={24} strong />
            ) : (
              <span className="font-semibold text-muted">{t('player.freeAgent')}</span>
            )}
            {player.youth && <Chip tone="info">{t('squad.tab.academy')}</Chip>}
          </div>
          <div className="flex items-center gap-6">
            <Stat label={t('squad.col.ovr.full')} value={<Rating value={player.overall} />} />
            <Stat label={t('squad.col.pot.full')} value={<Stars low={player.report.potential[0]} high={player.report.potential[1]} />} />
          </div>
        </div>
        <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
          <Stat
            label={t('player.position')}
            value={t(`pos.${player.position}.long`)}
            hint={
              player.otherPositions.length > 0
                ? player.otherPositions.map((pos) => t(`pos.${pos}.long`)).join(', ')
                : undefined
            }
          />
          <Stat label={t('player.age')} value={num(player.age)} hint={date(player.birthDate)} />
          <Stat label={t('player.nation')} value={player.nation} />
          <Stat label={t('player.foot')} value={t(`player.foot.${player.foot}`)} />
          <Stat label={t('player.weakFoot')} value={<Stars low={player.weakFoot} />} />
          <Stat label={t('player.skillMoves')} value={<Stars low={player.skillMoves} />} />
          <Stat label={t('player.height')} value={t('player.heightValue', { cm: player.heightCm })} />
          <Stat label={t('player.value')} value={money(player.value)} />
        </div>
      </Card>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card title={t('player.condition')}>
          <div className="flex flex-col gap-3">
            <Meter label={t('player.fitness')} value={player.fitness} />
            <Meter label={t('player.sharpness')} value={player.sharpness} />
            <Meter label={t('player.morale')} value={player.morale} />
            <Stat label={t('player.form')} value={player.form > 0 ? num(player.form, 1) : '-'} />
          </div>
          <div className="mt-4 flex flex-col gap-2 border-t border-line pt-3">
            {player.injury && (
              <div className="flex flex-wrap items-center gap-2 text-sm">
                <Chip tone="bad">{t(player.injury.type)}</Chip>
                <Chip tone="neutral">{t(`player.injurySeverity.${player.injury.severity}`)}</Chip>
                <span className="text-muted">
                  {today !== undefined
                    ? t('player.injuryReturn', {
                        date: date(player.injury.returnDate),
                        time: plural('unit.days', Math.max(1, player.injury.returnDate - today)),
                      })
                    : t('player.injuryReturnDate', { date: date(player.injury.returnDate) })}
                </span>
              </div>
            )}
            {player.suspendedMatches > 0 && (
              <div>
                <Chip tone="warn">
                  {t('player.suspendedInfo', { time: plural('unit.matches', player.suspendedMatches) })}
                </Chip>
              </div>
            )}
            {!player.injury && player.suspendedMatches === 0 && (
              <p className="text-sm text-good">{t('player.fitToPlay')}</p>
            )}
          </div>
        </Card>

        <Card title={t('player.effects')}>
          <dl className="flex flex-col gap-3">
            {EFFECT_KEYS.map((key) => {
              const val = player.conditionEffects[key];
              const rounded = Math.round(val * 1000) / 10;
              const tone: Tone = rounded > 0 ? 'good' : rounded < 0 ? 'bad' : 'neutral';
              return (
                <div key={key} className="border-b border-line pb-2 last:border-b-0 last:pb-0">
                  <div className="flex items-baseline justify-between gap-2">
                    <dt className="font-semibold">{t(`player.effect.${key}`)}</dt>
                    <dd className={`font-semibold tabular-nums ${TONE_TEXT[tone]}`}>
                      {signedPct(val, lang, num)}
                    </dd>
                  </div>
                  <p className="text-sm text-muted">{t(`player.effect.${key}.desc`)}</p>
                </div>
              );
            })}
            <div className="flex items-baseline justify-between gap-2 border-t border-line pt-2">
              <dt className="font-semibold">{t('player.effect.total')}</dt>
              <dd
                className={`font-semibold tabular-nums ${
                  TONE_TEXT[totalRounded > 0 ? 'good' : totalRounded < 0 ? 'bad' : 'neutral']
                }`}
              >
                {signedPct(totalEffect, lang, num)}
              </dd>
            </div>
          </dl>
        </Card>
      </div>

      <ReportCard player={player} />

      <MoodPanel player={player} />

      <TransferPanel playerId={player.id} isOwn={player.isOwn} />

      <Card title={t('player.attributes')}>
        {player.abilities.length > 0 && (
          <ul className="mb-5 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {player.abilities.map((id) => (
              <li key={id} className="rounded border border-line px-3 py-2">
                <strong className="text-accent">{t(`ability.${id}`)}</strong>
                <span className="block text-sm text-muted">{t(`ability.${id}.hint`)}</span>
              </li>
            ))}
          </ul>
        )}
        {isGk ? (
          <div className="grid gap-x-8 gap-y-3 sm:grid-cols-2">
            <div className="flex flex-col gap-2">
              {player.headline.map(({ key, value }) => <Meter key={key} label={t(`headline.${key}`)} value={value} max={99} />)}
            </div>
            <div className="flex flex-col gap-2">
              {KEEPER_EXTRA.map((key) => <Meter key={key} label={t(`attr.${key}`)} value={player.attributes[key]} max={99} />)}
            </div>
          </div>
        ) : (
          <div className="grid gap-x-8 gap-y-6 sm:grid-cols-2 lg:grid-cols-3">
            {player.headline.map(({ key, value }) => (
              <section key={key} className="flex flex-col gap-2">
                <h3 className="flex items-baseline justify-between border-b border-line pb-1 text-lg font-semibold">
                  {t(`headline.${key}`)}<Rating value={value} />
                </h3>
                {ATTR_GROUPS[key]?.map((attr) => <Meter key={attr} label={t(`attr.${attr}`)} value={player.attributes[attr]} max={99} />)}
              </section>
            ))}
          </div>
        )}
      </Card>
      <ContractCard player={player} />

      <Card title={t('player.seasonStats')}>
        {stats.apps === 0 ? (
          <Empty>{t('player.noSeasonApps')}</Empty>
        ) : (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-5">
            <Stat
              label={t('squad.col.apps.full')}
              value={num(stats.apps)}
              hint={t('player.starts', { n: num(stats.starts) })}
            />
            <Stat label={t('player.minutes')} value={num(stats.minutes)} />
            <Stat label={t('squad.col.goals.full')} value={num(stats.goals)} />
            <Stat label={t('squad.col.assists.full')} value={num(stats.assists)} />
            <Stat label={t('squad.col.rating.full')} value={num(stats.ratingSum / stats.apps, 2)} />
            <Stat label={t('player.cleanSheets')} value={num(stats.cleanSheets)} />
            <Stat label={t('player.cards')} value={`${num(stats.yellow)} / ${num(stats.red)}`} />
            <Stat label={t('player.xg')} value={num(stats.xg, 2)} />
            <Stat label={t('player.shots')} value={num(stats.shots)} />
          </div>
        )}
      </Card>

      <Card title={t('player.history')}>
        {player.history.length === 0 ? (
          <Empty>{t('player.noHistory')}</Empty>
        ) : (
          <DataTable
            caption={t('player.historyCaption')}
            columns={historyColumns}
            rows={player.history}
            rowKey={(h) => `${h.seasonId}-${h.clubId}-${h.competitionId}`}
          />
        )}
      </Card>
    </Page>
  );
}
