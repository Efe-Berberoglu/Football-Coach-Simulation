import { useEffect, useId, useMemo, useRef, useState } from 'react';
import type { FormationId, Id, Lineup, Position, Tactics } from '../../core/types';
import { FORMATIONS, FORMATION_IDS } from '../../engine/formations';
import type { FormationSlot } from '../../engine/formations';
import type { LineupView, PlayerRow } from '../../worker/views';
import { act, useGame, useQuery } from '../app/game';
import { useText } from '../app/prefs';
import { Button, Card, Chip, Empty, Page, Pending, Rating, Select, Stat, toneOf } from '../components/ui';
import type { Tone } from '../components/ui';
import { TacticExtras } from '../components/TacticExtras';

const MAX_BENCH = 9;

type TacticKey = keyof Pick<
  Tactics,
  'mentality' | 'pressing' | 'tempo' | 'width' | 'directness' | 'defensiveLine'
>;

const TACTIC_KEYS: readonly TacticKey[] = [
  'mentality',
  'pressing',
  'tempo',
  'width',
  'directness',
  'defensiveLine',
];

const FORMATION_OPTIONS: { value: FormationId; label: string }[] = FORMATION_IDS.map((f) => ({
  value: f,
  label: f,
}));

const TONE_TEXT: Record<Tone, string> = {
  good: 'text-good',
  warn: 'text-warn',
  bad: 'text-bad',
  info: 'text-info',
  neutral: 'text-muted',
};

const clampSlider = (v: number): number => Math.min(5, Math.max(1, Math.round(v)));

function lastName(fullName: string): string {
  const parts = fullName.trim().split(/\s+/);
  return parts[parts.length - 1] ?? fullName;
}

function unavailableReason(
  player: PlayerRow | undefined,
  unavailable: LineupView['unavailable'],
): 'injured' | 'suspended' | undefined {
  if (!player) return undefined;
  const fromView = unavailable[player.id];
  if (fromView) return fromView;
  if (player.injury) return 'injured';
  if (player.suspendedMatches > 0) return 'suspended';
  return undefined;
}

function suitabilityRank(player: PlayerRow, target: Position): 0 | 1 | 2 {
  if (player.position === target) return 0;
  if (player.otherPositions.includes(target)) return 1;
  return 2;
}

function sortForSlot(
  players: readonly PlayerRow[],
  target: Position,
  unavailable: LineupView['unavailable'],
): PlayerRow[] {
  return [...players].sort((a, b) => {
    const aUnavail = unavailableReason(a, unavailable) ? 1 : 0;
    const bUnavail = unavailableReason(b, unavailable) ? 1 : 0;
    if (aUnavail !== bUnavail) return aUnavail - bUnavail;
    const rankDiff = suitabilityRank(a, target) - suitabilityRank(b, target);
    if (rankDiff !== 0) return rankDiff;
    return b.overall - a.overall;
  });
}

export function swapPlayers(lineup: Lineup, a: Id, b: Id): Lineup | null {
  if (!a || !b || a === b) return null;
  const aSlot = lineup.slots.findIndex((s) => s.playerId === a);
  const bSlot = lineup.slots.findIndex((s) => s.playerId === b);
  const aBench = lineup.bench.indexOf(a);
  const bBench = lineup.bench.indexOf(b);
  if (aSlot === -1 && bSlot === -1 && aBench === -1 && bBench === -1) return null;

  const slots = lineup.slots.map((s, i) =>
    i === aSlot ? { ...s, playerId: b } : i === bSlot ? { ...s, playerId: a } : { ...s },
  );
  const rawBench = lineup.bench.map((id, i) =>
    aSlot === -1 && i === aBench ? b : bSlot === -1 && i === bBench ? a : id,
  );

  const starterIds = new Set(slots.map((s) => s.playerId));
  const seen = new Set<Id>();
  const bench: Id[] = [];
  for (const id of rawBench) {
    if (!starterIds.has(id) && !seen.has(id) && bench.length < MAX_BENCH) {
      seen.add(id);
      bench.push(id);
    }
  }

  return {
    ...lineup,
    slots,
    bench,
    tactics: { ...lineup.tactics, formation: lineup.formation },
  };
}

function Pitch({
  formationSlots,
  lineup,
  playersById,
  slotRatings,
  unavailable,
  selectedId,
  busy,
  onSelect,
}: {
  formationSlots: readonly FormationSlot[];
  lineup: Lineup;
  playersById: ReadonlyMap<Id, PlayerRow>;
  slotRatings: Record<string, number>;
  unavailable: LineupView['unavailable'];
  selectedId: Id | null;
  busy: boolean;
  onSelect: (id: Id) => void;
}) {
  const { t } = useText();
  const bySlot = new Map(lineup.slots.map((s) => [s.slot, s]));

  return (
    <div
      role="group"
      aria-label={t('lineup.pitchLabel')}
      className="relative mx-auto h-[30rem] w-full max-w-[28rem] rounded-md border-2 border-line bg-bg sm:h-[34rem]"
    >
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
        <div className="absolute inset-x-0 top-1/2 border-t border-line" />
        <div className="absolute top-1/2 left-1/2 h-20 w-20 -translate-x-1/2 -translate-y-1/2 rounded-full border border-line" />
        <div className="absolute top-0 left-1/2 h-[15%] w-[56%] -translate-x-1/2 border-x border-b border-line" />
        <div className="absolute top-0 left-1/2 h-[6%] w-[26%] -translate-x-1/2 border-x border-b border-line" />
        <div className="absolute bottom-0 left-1/2 h-[15%] w-[56%] -translate-x-1/2 border-x border-t border-line" />
        <div className="absolute bottom-0 left-1/2 h-[6%] w-[26%] -translate-x-1/2 border-x border-t border-line" />
      </div>

      {formationSlots.map((fs) => {
        const entry = bySlot.get(fs.slot);
        if (!entry) return null;
        const player = playersById.get(entry.playerId);
        const rating = slotRatings[fs.slot] ?? 0;
        const reason = unavailableReason(player, unavailable);
        const selected = selectedId === entry.playerId;
        const posLabel = t(`pos.${fs.position}`);
        const nameText = player ? player.name : '-';
        const ariaLabel = reason
          ? t('lineup.slotAriaUnavailable', {
              pos: posLabel,
              name: nameText,
              rating,
              status: t(`lineup.${reason}`),
            })
          : t('lineup.slotAria', { pos: posLabel, name: nameText, rating });

        return (
          <button
            key={fs.slot}
            type="button"
            disabled={busy}
            aria-pressed={selected}
            aria-label={ariaLabel}
            onClick={() => onSelect(entry.playerId)}
            style={{ left: `${4 + fs.y * 0.92}%`, top: `${93 - fs.x * 0.92}%` }}
            className={`absolute flex min-h-11 w-[21%] -translate-x-1/2 -translate-y-1/2 flex-col items-center justify-center rounded-md border px-1 py-1 text-center leading-tight hover:z-20 focus-visible:z-20 disabled:opacity-50 ${
              selected
                ? 'z-30 border-accent bg-accent text-on-accent'
                : reason
                  ? 'z-10 border-bad bg-panel text-ink'
                  : 'z-10 border-line bg-panel text-ink hover:border-muted'
            }`}
          >
            <span className="flex w-full items-center justify-between gap-0.5 text-xs">
              <span className={selected ? 'font-semibold' : 'font-semibold text-muted'}>{posLabel}</span>
              <span className="font-display font-semibold tabular-nums">{rating}</span>
            </span>
            <span className="w-full truncate text-xs font-semibold">
              {player ? lastName(player.name) : '-'}
            </span>
            {reason ? (
              <span
                className={`w-full truncate text-[11px] font-semibold ${selected ? '' : 'text-bad'}`}
              >
                {t(`lineup.${reason}`)}
              </span>
            ) : selected ? (
              <span className="w-full truncate text-[11px] font-semibold">
                {t('lineup.selectedBadge')}
              </span>
            ) : null}
          </button>
        );
      })}
    </div>
  );
}

function PlayerList({
  players,
  unavailable,
  targetPos,
  selectedId,
  busy,
  emptyKey,
  onSelect,
}: {
  players: readonly PlayerRow[];
  unavailable: LineupView['unavailable'];
  targetPos?: Position;
  selectedId: Id | null;
  busy: boolean;
  emptyKey: string;
  onSelect: (id: Id) => void;
}) {
  const { t, pct } = useText();
  if (players.length === 0) return <Empty>{t(emptyKey)}</Empty>;

  return (
    <ul className="flex flex-col gap-1.5">
      {players.map((p) => {
        const reason = unavailableReason(p, unavailable);
        const selected = selectedId === p.id;
        const suit = targetPos ? suitabilityRank(p, targetPos) : 2;
        const fitText = pct(p.fitness / 100);

        return (
          <li key={p.id}>
            <button
              type="button"
              disabled={busy || Boolean(reason)}
              aria-pressed={selected}
              onClick={() => onSelect(p.id)}
              className={`flex min-h-11 w-full items-center justify-between gap-2 rounded-md border px-3 py-1.5 text-left disabled:opacity-50 ${
                selected
                  ? 'border-accent bg-raised'
                  : reason
                    ? 'border-line bg-panel'
                    : 'border-line bg-panel hover:border-muted hover:bg-raised'
              }`}
            >
              <span className="flex min-w-0 flex-1 items-center gap-2">
                <span className="w-9 shrink-0 text-sm font-semibold text-muted">
                  {t(`pos.${p.position}`)}
                </span>
                <span className="flex min-w-0 flex-1 flex-wrap items-center gap-x-2 gap-y-0.5">
                  <span className="truncate font-semibold text-ink">{p.name}</span>
                  {selected && <Chip tone="info">{t('lineup.selectedBadge')}</Chip>}
                  {reason ? (
                    <Chip tone="bad">{t(`lineup.${reason}`)}</Chip>
                  ) : suit === 0 ? (
                    <Chip tone="good">{t('lineup.natural')}</Chip>
                  ) : suit === 1 ? (
                    <Chip tone="info">{t('lineup.familiar')}</Chip>
                  ) : null}
                </span>
              </span>
              <span className="flex shrink-0 items-center gap-3">
                <span
                  title={t('lineup.fitness', { value: fitText })}
                  className={`text-sm font-semibold tabular-nums ${TONE_TEXT[toneOf(p.fitness)]}`}
                >
                  {fitText}
                </span>
                <Rating value={p.overall} />
              </span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}

function TacticSlider({
  setting,
  value,
  disabled,
  onChange,
  onCommit,
}: {
  setting: TacticKey;
  value: number;
  disabled: boolean;
  onChange: (setting: TacticKey, next: number) => void;
  onCommit: (setting: TacticKey) => void;
}) {
  const { t } = useText();
  const inputId = useId();
  const hintId = useId();
  const clamped = clampSlider(value);
  const word = t(`lineup.tactic.${setting}.${clamped}`);

  return (
    <div className="min-w-0">
      <div className="flex items-baseline justify-between gap-2">
        <label htmlFor={inputId} className="font-semibold text-ink">
          {t(`lineup.tactic.${setting}`)}
        </label>
        <span className="text-sm font-semibold text-accent">{word}</span>
      </div>
      <input
        id={inputId}
        type="range"
        min={1}
        max={5}
        step={1}
        value={clamped}
        disabled={disabled}
        aria-valuetext={word}
        aria-describedby={hintId}
        onChange={(e) => onChange(setting, clampSlider(Number(e.target.value)))}
        onPointerUp={() => onCommit(setting)}
        onKeyUp={() => onCommit(setting)}
        onBlur={() => onCommit(setting)}
        className="min-h-11 w-full accent-accent disabled:opacity-50"
      />
      <p id={hintId} className="text-sm text-muted">
        {t(`lineup.tactic.${setting}.hint`)}
      </p>
    </div>
  );
}

export function LineupScreen() {
  const { t, num } = useText();
  const busy = useGame((s) => s.busy);
  const lineupQuery = useQuery((g) => g.lineup(), 'lineup');
  const squadQuery = useQuery((g) => g.squad(), 'squad');

  const [selectedId, setSelectedId] = useState<Id | null>(null);
  const [draftTactics, setDraftTactics] = useState<Partial<Record<TacticKey, number>>>({});
  const dirtyRef = useRef<Set<TacticKey>>(new Set());
  const latestRef = useRef<Partial<Record<TacticKey, number>>>({});

  const lineupData = lineupQuery.data;
  const squadData = squadQuery.data;
  const lineup = lineupData?.lineup;

  useEffect(() => {
    if (!selectedId) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setSelectedId(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [selectedId]);

  useEffect(() => {
    if (!lineup) return;
    setDraftTactics((prev) => {
      let changed = false;
      const next: Partial<Record<TacticKey, number>> = {};
      for (const key of TACTIC_KEYS) {
        if (dirtyRef.current.has(key) && prev[key] !== undefined) {
          next[key] = prev[key];
        } else if (prev[key] !== undefined) {
          changed = true;
        }
      }
      return changed ? next : prev;
    });
  }, [lineup]);

  const playersById = useMemo(() => {
    const map = new Map<Id, PlayerRow>();
    if (!squadData) return map;
    for (const p of squadData.players) map.set(p.id, p);
    for (const p of squadData.youth) map.set(p.id, p);
    return map;
  }, [squadData]);

  const activeSelectedId = selectedId && playersById.has(selectedId) ? selectedId : null;
  const selectedSlot = useMemo(
    () => (lineup && activeSelectedId ? lineup.slots.find((s) => s.playerId === activeSelectedId) : undefined),
    [lineup, activeSelectedId],
  );

  const { benchPlayers, reservePlayers, unavailableStarters } = useMemo(() => {
    if (!lineupData || !squadData) {
      return { benchPlayers: [] as PlayerRow[], reservePlayers: [] as PlayerRow[], unavailableStarters: 0 };
    }
    const { lineup: current, unavailable } = lineupData;
    const starterSet = new Set(current.slots.map((s) => s.playerId));
    const benchSet = new Set(current.bench);

    const bench = current.bench
      .map((id) => playersById.get(id))
      .filter((p): p is PlayerRow => p !== undefined);
    const reserves = squadData.players.filter((p) => !starterSet.has(p.id) && !benchSet.has(p.id));
    const unavailCount = current.slots.filter((s) =>
      Boolean(unavailableReason(playersById.get(s.playerId), unavailable)),
    ).length;

    const targetPos = selectedSlot?.position;
    return {
      benchPlayers: targetPos ? sortForSlot(bench, targetPos, unavailable) : bench,
      reservePlayers: targetPos ? sortForSlot(reserves, targetPos, unavailable) : reserves,
      unavailableStarters: unavailCount,
    };
  }, [lineupData, squadData, playersById, selectedSlot]);

  if (!lineupData || !squadData || !lineup) {
    return <Pending failed={lineupQuery.failed || squadQuery.failed} />;
  }

  const formationSlots = FORMATIONS[lineup.formation];
  const selectedPlayer = activeSelectedId ? playersById.get(activeSelectedId) : undefined;
  const selectedReserve =
    selectedPlayer &&
    !lineup.slots.some((s) => s.playerId === selectedPlayer.id) &&
    !lineup.bench.includes(selectedPlayer.id) &&
    !unavailableReason(selectedPlayer, lineupData.unavailable)
      ? selectedPlayer
      : undefined;

  const handleSelect = (id: Id) => {
    if (busy) return;
    if (!activeSelectedId) {
      setSelectedId(id);
      return;
    }
    if (activeSelectedId === id) {
      setSelectedId(null);
      return;
    }
    const next = swapPlayers(lineup, activeSelectedId, id);
    if (!next) {
      setSelectedId(id);
      return;
    }
    setSelectedId(null);
    void act({ type: 'setLineup', lineup: next });
  };

  const handleFormationChange = (formation: FormationId) => {
    if (busy || formation === lineup.formation) return;
    setSelectedId(null);
    void act({ type: 'autoPickLineup', formation });
  };

  const handleAutoPick = () => {
    setSelectedId(null);
    void act({ type: 'autoPickLineup' });
  };

  const handleAddToBench = () => {
    if (busy || !selectedReserve || lineup.bench.length >= MAX_BENCH) return;
    setSelectedId(null);
    void act({
      type: 'setLineup',
      lineup: {
        ...lineup,
        bench: [...lineup.bench, selectedReserve.id],
        tactics: { ...lineup.tactics, formation: lineup.formation },
      },
    });
  };

  const handleTacticChange = (setting: TacticKey, value: number) => {
    dirtyRef.current.add(setting);
    latestRef.current[setting] = value;
    setDraftTactics((prev) => ({ ...prev, [setting]: value }));
  };

  const handleTacticCommit = (setting: TacticKey) => {
    if (!dirtyRef.current.has(setting)) return;
    dirtyRef.current.delete(setting);
    const nextValue = latestRef.current[setting];
    if (nextValue === undefined || nextValue === lineup.tactics[setting]) {
      setDraftTactics((prev) => {
        if (!(setting in prev)) return prev;
        const copy = { ...prev };
        delete copy[setting];
        return copy;
      });
      return;
    }
    void act({
      type: 'setLineup',
      lineup: {
        ...lineup,
        tactics: { ...lineup.tactics, formation: lineup.formation, [setting]: nextValue },
      },
    });
  };

  const sortedAside = selectedSlot ? (
    <Chip tone="info">{t('lineup.sortedFor', { pos: t(`pos.${selectedSlot.position}`) })}</Chip>
  ) : undefined;

  return (
    <Page title={t('nav.lineup')}>
      <Card>
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="min-w-40 flex-1 sm:max-w-56">
            <Select
              label={t('lineup.formation')}
              value={lineup.formation}
              options={FORMATION_OPTIONS}
              onChange={handleFormationChange}
            />
          </div>
          <div className="flex flex-wrap items-end gap-4">
            <Stat label={t('lineup.average')} value={num(lineupData.average, 1)} />
            {unavailableStarters > 0 && (
              <Chip tone="bad">{t('lineup.unavailableCount', { n: unavailableStarters })}</Chip>
            )}
            <Button kind="secondary" disabled={busy} onClick={handleAutoPick}>
              {t('lineup.autoPick')}
            </Button>
          </div>
        </div>
      </Card>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,30.5rem)_minmax(0,1fr)] lg:items-start">
        <Card
          title={t('lineup.startingEleven')}
          aside={
            activeSelectedId ? (
              <Button kind="secondary" disabled={busy} onClick={() => setSelectedId(null)}>
                {t('ui.cancel')}
              </Button>
            ) : undefined
          }
        >
          <p className="mb-3 text-sm text-muted">
            {selectedPlayer
              ? t('lineup.selected', {
                  name: selectedPlayer.name,
                  pos: t(`pos.${selectedSlot ? selectedSlot.position : selectedPlayer.position}`),
                })
              : t('lineup.tapHint')}
          </p>
          <Pitch
            formationSlots={formationSlots}
            lineup={lineup}
            playersById={playersById}
            slotRatings={lineupData.slotRatings}
            unavailable={lineupData.unavailable}
            selectedId={activeSelectedId}
            busy={busy}
            onSelect={handleSelect}
          />
        </Card>

        <div className="flex min-w-0 flex-col gap-4">
          <Card
            title={t('lineup.bench', { n: benchPlayers.length, max: MAX_BENCH })}
            aside={
              selectedReserve && lineup.bench.length < MAX_BENCH ? (
                <Button kind="primary" disabled={busy} onClick={handleAddToBench}>
                  {t('lineup.addToBench')}
                </Button>
              ) : (
                sortedAside
              )
            }
          >
            <PlayerList
              players={benchPlayers}
              unavailable={lineupData.unavailable}
              targetPos={selectedSlot?.position}
              selectedId={activeSelectedId}
              busy={busy}
              emptyKey="lineup.benchEmpty"
              onSelect={handleSelect}
            />
          </Card>

          <Card title={t('lineup.reserves', { n: reservePlayers.length })} aside={sortedAside}>
            <PlayerList
              players={reservePlayers}
              unavailable={lineupData.unavailable}
              targetPos={selectedSlot?.position}
              selectedId={activeSelectedId}
              busy={busy}
              emptyKey="lineup.reservesEmpty"
              onSelect={handleSelect}
            />
          </Card>
        </div>
      </div>

      <Card title={t('lineup.tactics')}>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
          {TACTIC_KEYS.map((setting) => (
            <TacticSlider
              key={setting}
              setting={setting}
              value={draftTactics[setting] ?? lineup.tactics[setting]}
              disabled={busy}
              onChange={handleTacticChange}
              onCommit={handleTacticCommit}
            />
          ))}
        </div>
      </Card>
      {lineupData && <TacticExtras view={lineupData} />}
    </Page>
  );
}
