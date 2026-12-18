import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import type { FormationId, Id, Lang, MatchEventType, Msg, Side, Tactics } from '../../core/types';
import { FORMATION_IDS } from '../../engine/formations';
import type { ClubRef, LiveEvent, LiveMatchView, LiveTeamView } from '../../worker/views';
import { api, errorText, notify, run, useGame, useQuery } from '../app/game';
import { useText } from '../app/prefs';
import { href } from '../app/router';
import { Crest } from '../components/Crest';
import { PitchCanvas } from '../components/PitchCanvas';
import {
  Button, Card, Chip, ClubName, Empty, Meter, Page, Pending, Rating, Select, Tabs, useRoundText,
} from '../components/ui';
import type { Tone } from '../components/ui';

type Speed = 1 | 2 | 4;
type ViewMode = 'keyMoments' | 'full';
type PanelTab = 'subs' | 'tactics' | 'stats';
type MatchStateKey = 'notStarted' | 'playing' | 'paused' | 'halftime' | 'fulltime';
type TacticKey = keyof Pick<Tactics, 'mentality' | 'pressing' | 'tempo' | 'width' | 'directness' | 'defensiveLine'>;

interface PlayState {
  match: LiveMatchView;
  log: LiveEvent[];
  queue: LiveEvent[];
  stats: LiveMatchView['stats'];
  current: LiveEvent | undefined;
  baseMs: number;
  beat: number;
}

const SPEEDS: readonly Speed[] = [1, 2, 4];
const TACTIC_KEYS: readonly TacticKey[] = ['mentality', 'pressing', 'tempo', 'width', 'directness', 'defensiveLine'];
const FORMATION_OPTIONS: { value: FormationId; label: string }[] = FORMATION_IDS.map((f) => ({ value: f, label: f }));

const KEY_TYPES: ReadonlySet<MatchEventType> = new Set([
  'goal', 'ownGoal', 'penalty', 'penaltyMiss', 'woodwork',
  'secondYellow', 'red', 'injury', 'halftime', 'extraTime', 'shootout', 'fulltime',
]);
const BIG_FULL_TYPES: ReadonlySet<MatchEventType> = new Set([
  'goal', 'ownGoal', 'penalty', 'penaltyMiss', 'red', 'secondYellow',
]);
const NEUTRAL_TYPES: ReadonlySet<MatchEventType> = new Set(['kickoff', 'halftime', 'extraTime', 'fulltime']);

const EVENT_CHIP: Partial<Record<MatchEventType, { key: string; tone: Tone }>> = {
  goal: { key: 'match.event.goal', tone: 'good' },
  ownGoal: { key: 'match.event.ownGoal', tone: 'warn' },
  penalty: { key: 'live.event.penalty', tone: 'warn' },
  penaltyMiss: { key: 'match.event.penaltyMiss', tone: 'bad' },
  woodwork: { key: 'live.event.woodwork', tone: 'info' },
  yellow: { key: 'match.event.yellow', tone: 'warn' },
  secondYellow: { key: 'match.event.secondYellow', tone: 'bad' },
  red: { key: 'match.event.red', tone: 'bad' },
  injury: { key: 'match.event.injury', tone: 'bad' },
  sub: { key: 'match.event.sub', tone: 'info' },
  halftime: { key: 'live.event.halftime', tone: 'neutral' },
  extraTime: { key: 'live.event.extraTime', tone: 'info' },
  shootout: { key: 'live.event.shootout', tone: 'good' },
  fulltime: { key: 'live.event.fulltime', tone: 'neutral' },
};

const STATE_TONE: Record<MatchStateKey, Tone> = {
  notStarted: 'neutral',
  playing: 'good',
  paused: 'info',
  halftime: 'warn',
  fulltime: 'neutral',
};

const fixed2Cache = new Map<Lang, Intl.NumberFormat>();
function fixed2(n: number, lang: Lang): string {
  let fmt = fixed2Cache.get(lang);
  if (!fmt) {
    fmt = new Intl.NumberFormat(lang === 'tr' ? 'tr-TR' : 'en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    fixed2Cache.set(lang, fmt);
  }
  return fmt.format(n);
}

/** Replaces the live page in the history, so "back" does not lead to a finished match. */
const showReport = (fixtureId: Id) => window.location.replace(href('match', fixtureId));

const clampSlider = (v: number): number => Math.min(5, Math.max(1, Math.round(v)));
const isKeyEvent = (e: LiveEvent): boolean => KEY_TYPES.has(e.type) || (e.type === 'save' && (e.xg ?? 0) >= 0.15);

function eventChip(e: LiveEvent): { key: string; tone: Tone } | undefined {
  if (e.type === 'save') return (e.xg ?? 0) >= 0.15 ? { key: 'live.event.save', tone: 'info' } : undefined;
  return EVENT_CHIP[e.type];
}

function fullDurationMs(e: LiveEvent): number {
  if (BIG_FULL_TYPES.has(e.type)) return 2600;
  if (e.type === 'possessionSwing') return 500;
  return 900;
}

function stopReasonFor(e: LiveEvent, userSide: Side): Msg | null {
  if (e.type === 'halftime') return { key: 'live.stop.halftime' };
  if (e.type === 'extraTime') return { key: 'live.stop.extraTime' };
  if (e.team === userSide && e.type === 'injury') {
    return e.player ? { key: 'live.stop.injury', params: { player: e.player } } : { key: 'live.stop.injuryGeneric' };
  }
  if (e.team === userSide && (e.type === 'red' || e.type === 'secondYellow')) {
    return e.player ? { key: 'live.stop.red', params: { player: e.player } } : { key: 'live.stop.redGeneric' };
  }
  return null;
}

function consumeNext(
  prev: PlayState,
  mode: ViewMode,
): { next: PlayState; stopMsg: Msg | null; announced: LiveEvent | null; isEnd: boolean } {
  if (mode === 'full') {
    const [head, ...rest] = prev.queue;
    if (!head) return { next: prev, stopMsg: null, announced: null, isEnd: prev.match.finished };
    const finishedMin = rest.length === 0;
    return {
      next: {
        match: prev.match,
        log: [...prev.log, head],
        queue: rest,
        stats: finishedMin ? prev.match.stats : prev.stats,
        current: head,
        baseMs: fullDurationMs(head),
        beat: prev.beat + 1,
      },
      stopMsg: stopReasonFor(head, prev.match.userSide),
      announced: isKeyEvent(head) && head.text ? head : null,
      isEnd: finishedMin && prev.match.finished,
    };
  }

  const keyIdx = prev.queue.findIndex(isKeyEvent);
  if (keyIdx >= 0) {
    const batch = prev.queue.slice(0, keyIdx + 1);
    const rest = prev.queue.slice(keyIdx + 1);
    const keyEv = prev.queue[keyIdx];
    if (!keyEv) return { next: prev, stopMsg: null, announced: null, isEnd: prev.match.finished };
    const finishedMin = rest.length === 0;
    return {
      next: {
        match: prev.match,
        log: [...prev.log, ...batch],
        queue: rest,
        stats: finishedMin ? prev.match.stats : prev.stats,
        current: keyEv,
        baseMs: 2200,
        beat: prev.beat + 1,
      },
      stopMsg: stopReasonFor(keyEv, prev.match.userSide),
      announced: keyEv.text ? keyEv : null,
      isEnd: finishedMin && prev.match.finished,
    };
  }

  const lastEv = prev.queue[prev.queue.length - 1];
  return {
    next: {
      match: prev.match,
      log: [...prev.log, ...prev.queue],
      queue: [],
      stats: prev.match.stats,
      current: lastEv ?? prev.current,
      baseMs: 110,
      beat: prev.beat + 1,
    },
    stopMsg: null,
    announced: null,
    isEnd: prev.match.finished,
  };
}

function PhoneClub({ club, strong }: { club: ClubRef; strong: boolean }) {
  return (
    <span className="flex w-full min-w-0 flex-col items-center gap-1 text-center text-sm leading-tight sm:hidden">
      <Crest club={club} size={32} />
      <span className={strong ? 'font-semibold' : ''}>{club.shortName}</span>
    </span>
  );
}

function ScoreBar({
  match,
  score,
  minute,
  stateKey,
  announcedEvent,
}: {
  match: LiveMatchView;
  score: readonly [number, number];
  minute: number;
  stateKey: MatchStateKey;
  announcedEvent: LiveEvent | null;
}) {
  const { t } = useText();
  const roundText = useRoundText();
  const { fixture, userSide } = match;
  const announcement = announcedEvent?.text
    ? `${t('live.minute', { n: announcedEvent.minute })} ${t(announcedEvent.text)}`
    : '';

  return (
    <Card>
      <p className="text-center text-sm text-muted">
        {fixture.competition}, {roundText(fixture)}
      </p>
      <div className="mt-2 grid grid-cols-[1fr_auto_1fr] items-center gap-2 sm:gap-4">
        <div className="flex min-w-0 justify-end">
          <PhoneClub club={fixture.home} strong={userSide === 'home'} />
          <span className="hidden min-w-0 sm:inline-flex"><ClubName club={fixture.home} size={28} strong={userSide === 'home'} /></span>
        </div>
        <div className="text-center">
          <div className="font-display text-3xl font-bold tabular-nums sm:text-4xl">
            {t('live.score', { home: score[0], away: score[1] })}
          </div>
          <div className="mt-1 flex flex-wrap items-center justify-center gap-1.5 text-sm">
            <span className="font-semibold tabular-nums text-muted">{t('live.minute', { n: minute })}</span>
            <Chip tone={STATE_TONE[stateKey]}>{t(`live.state.${stateKey}`)}</Chip>
          </div>
        </div>
        <div className="flex min-w-0 justify-start">
          <PhoneClub club={fixture.away} strong={userSide === 'away'} />
          <span className="hidden min-w-0 sm:inline-flex"><ClubName club={fixture.away} size={28} strong={userSide === 'away'} /></span>
        </div>
      </div>
      <div className="sr-only" aria-live="polite" aria-atomic="true">{announcement}</div>
    </Card>
  );
}

function Feed({
  log,
  mode,
  home,
  away,
}: {
  log: readonly LiveEvent[];
  mode: ViewMode;
  home: ClubRef;
  away: ClubRef;
}) {
  const { t } = useText();
  const items = useMemo(() => {
    const out: { event: LiveEvent; idx: number }[] = [];
    for (let i = log.length - 1; i >= 0; i--) {
      const e = log[i];
      if (!e?.text) continue;
      if (mode === 'keyMoments' && (e.type === 'foul' || e.type === 'corner')) continue;
      out.push({ event: e, idx: i });
    }
    return out;
  }, [log, mode]);

  return (
    <Card title={t('live.feedTitle')}>
      <div
        tabIndex={0}
        role="region"
        aria-label={t('live.feedLabel')}
        className="max-h-96 overflow-y-auto pr-1 focus-visible:outline-2 focus-visible:outline-accent"
      >
        {items.length === 0 ? (
          <Empty>{t('live.feedEmpty')}</Empty>
        ) : (
          <ol className="divide-y divide-line">
            {items.map(({ event, idx }) => {
              const key = isKeyEvent(event);
              const chip = eventChip(event);
              const abbr = NEUTRAL_TYPES.has(event.type) ? '' : (event.team === 'home' ? home.abbr : away.abbr);
              return (
                <li key={idx} className="flex items-start gap-2 py-2 first:pt-0 last:pb-0 text-sm">
                  <span className="w-9 shrink-0 font-semibold tabular-nums text-muted">
                    {t('live.minute', { n: event.minute })}
                  </span>
                  <span className="w-10 shrink-0 font-semibold text-muted">{abbr}</span>
                  <div className="flex min-w-0 flex-1 flex-wrap items-baseline gap-1.5">
                    {chip && <Chip tone={chip.tone}>{t(chip.key)}</Chip>}
                    <span className={key ? 'font-semibold text-ink' : 'text-ink'}>
                      {event.text ? t(event.text) : ''}
                    </span>
                  </div>
                </li>
              );
            })}
          </ol>
        )}
      </div>
    </Card>
  );
}

function SubsPanel({
  team,
  disabled,
  finished,
  onSubstitute,
  onAssistant,
}: {
  team: LiveTeamView;
  disabled: boolean;
  finished: boolean;
  onSubstitute: (outId: Id, inId: Id) => void;
  onAssistant: (on: boolean) => void;
}) {
  const { t } = useText();
  const [outId, setOutId] = useState<Id | null>(null);
  const [inId, setInId] = useState<Id | null>(null);

  const selectedOut = outId ? team.players.find((p) => p.id === outId) : undefined;
  const benchList = useMemo(() => {
    const base = selectedOut
      ? team.bench.filter((b) => (b.position === 'GK') === (selectedOut.position === 'GK'))
      : team.bench;
    return [...base].sort((a, b) => {
      if (selectedOut) {
        const diff = (a.position === selectedOut.position ? 0 : 1) - (b.position === selectedOut.position ? 0 : 1);
        if (diff !== 0) return diff;
      }
      return b.rating - a.rating;
    });
  }, [team.bench, selectedOut]);

  const selectedIn = selectedOut && inId ? benchList.find((b) => b.id === inId) : undefined;
  const locked = disabled || finished;

  const pickOut = (id: Id) => {
    if (locked) return;
    if (selectedOut?.id === id) {
      setOutId(null);
      setInId(null);
    } else {
      setOutId(id);
      setInId(null);
    }
  };

  const confirm = () => {
    if (locked || !selectedOut || !selectedIn) return;
    onSubstitute(selectedOut.id, selectedIn.id);
    setOutId(null);
    setInId(null);
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
        <div className="flex flex-wrap gap-x-4 gap-y-1 font-semibold">
          <span>{t('live.subsLeft', { n: team.subsLeft })}</span>
          <span>{t('live.windowsLeft', { n: team.windowsLeft })}</span>
        </div>
        <Button kind="secondary" pressed={team.assistant} disabled={locked} onClick={() => onAssistant(!team.assistant)}>
          {t(team.assistant ? 'live.assistantOn' : 'live.assistantOff')}
        </Button>
      </div>
      <p className="text-sm text-muted">{t('live.assistantHint')}</p>

      {finished ? (
        <p className="text-sm text-muted">{t('live.subsClosed')}</p>
      ) : selectedOut && selectedIn ? (
        <div className="flex flex-wrap items-center gap-2 rounded-md border border-accent bg-raised p-3">
          <Button kind="primary" disabled={locked} onClick={confirm}>
            {t('live.confirmSub', { out: selectedOut.name, in: selectedIn.name })}
          </Button>
          <Button kind="secondary" disabled={locked} onClick={() => { setOutId(null); setInId(null); }}>
            {t('ui.cancel')}
          </Button>
        </div>
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-muted">
          <span>{selectedOut ? t('live.pickInHint', { name: selectedOut.name }) : t('live.pickOutHint')}</span>
          {selectedOut && (
            <Button kind="secondary" disabled={locked} onClick={() => { setOutId(null); setInId(null); }}>
              {t('ui.cancel')}
            </Button>
          )}
        </div>
      )}

      <div>
        <h3 className="mb-2 text-sm font-semibold text-muted">{t('live.onPitch')}</h3>
        <ul className="flex flex-col gap-1.5">
          {team.players.map((p) => {
            const active = selectedOut?.id === p.id;
            return (
              <li
                key={p.id}
                className={`rounded-md border px-3 pb-2 ${active ? 'border-accent bg-raised' : 'border-line bg-panel'}`}
              >
                <button
                  type="button"
                  disabled={locked}
                  aria-pressed={active}
                  onClick={() => pickOut(p.id)}
                  className="flex min-h-11 w-full items-center justify-between gap-2 py-1 text-left disabled:opacity-50"
                >
                  <span className="flex min-w-0 flex-1 items-center gap-2">
                    <span className="w-9 shrink-0 text-sm font-semibold text-muted">{t(`pos.${p.position}`)}</span>
                    <span className="truncate font-semibold text-ink">{p.name}</span>
                    {p.booked && <Chip tone="warn">{t('match.card.yellow')}</Chip>}
                  </span>
                  <Rating value={p.rating} />
                </button>
                <Meter label={t('live.energy')} value={p.energy} max={100} />
              </li>
            );
          })}
        </ul>
      </div>

      <div>
        <h3 className="mb-2 text-sm font-semibold text-muted">{t('live.bench')}</h3>
        {benchList.length === 0 ? (
          <Empty>{t('live.noCompatibleSub')}</Empty>
        ) : (
          <ul className="flex flex-col gap-1.5">
            {benchList.map((b) => {
              const active = selectedIn?.id === b.id;
              return (
                <li
                  key={b.id}
                  className={`rounded-md border px-3 pb-2 ${active ? 'border-accent bg-raised' : 'border-line bg-panel'}`}
                >
                  <button
                    type="button"
                    disabled={locked || !selectedOut}
                    aria-pressed={active}
                    onClick={() => setInId(active ? null : b.id)}
                    className="flex min-h-11 w-full items-center justify-between gap-2 py-1 text-left disabled:opacity-50"
                  >
                    <span className="flex min-w-0 flex-1 items-center gap-2">
                      <span className="w-9 shrink-0 text-sm font-semibold text-muted">{t(`pos.${b.position}`)}</span>
                      <span className="truncate font-semibold text-ink">{b.name}</span>
                    </span>
                    <Rating value={b.rating} />
                  </button>
                  <Meter label={t('live.energy')} value={b.energy} max={100} />
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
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
  onChange: (setting: TacticKey, v: number) => void;
  onCommit: (setting: TacticKey) => void;
}) {
  const { t } = useText();
  const inputId = useId();
  const clamped = clampSlider(value);
  const word = t(`lineup.tactic.${setting}.${clamped}`);
  return (
    <div className="min-w-0">
      <div className="flex items-baseline justify-between gap-2 text-sm">
        <label htmlFor={inputId} className="font-semibold text-ink">{t(`lineup.tactic.${setting}`)}</label>
        <span className="font-semibold text-accent">{word}</span>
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
        onChange={(e) => onChange(setting, clampSlider(Number(e.target.value)))}
        onPointerUp={() => onCommit(setting)}
        onKeyUp={() => onCommit(setting)}
        onBlur={() => onCommit(setting)}
        className="min-h-11 w-full accent-accent disabled:opacity-50"
      />
    </div>
  );
}

function TacticsPanel({
  tactics,
  disabled,
  onChange,
}: {
  tactics: Tactics;
  disabled: boolean;
  onChange: (patch: Partial<Tactics>) => void;
}) {
  const { t } = useText();
  const [draft, setDraft] = useState<Partial<Record<TacticKey, number>>>({});
  const dirtyRef = useRef<Set<TacticKey>>(new Set());
  const latestRef = useRef<Partial<Record<TacticKey, number>>>({});

  useEffect(() => {
    setDraft((prev) => {
      let changed = false;
      const next: Partial<Record<TacticKey, number>> = {};
      for (const k of TACTIC_KEYS) {
        if (dirtyRef.current.has(k) && prev[k] !== undefined) next[k] = prev[k];
        else if (prev[k] !== undefined) changed = true;
      }
      return changed ? next : prev;
    });
  }, [tactics]);

  const handleSlider = (setting: TacticKey, val: number) => {
    dirtyRef.current.add(setting);
    latestRef.current[setting] = val;
    setDraft((prev) => ({ ...prev, [setting]: val }));
  };

  const handleCommit = (setting: TacticKey) => {
    if (!dirtyRef.current.has(setting)) return;
    dirtyRef.current.delete(setting);
    const nextVal = latestRef.current[setting];
    if (disabled || nextVal === undefined || nextVal === tactics[setting]) {
      setDraft((prev) => {
        if (!(setting in prev)) return prev;
        const copy = { ...prev };
        delete copy[setting];
        return copy;
      });
      return;
    }
    onChange({ [setting]: nextVal });
  };

  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm text-muted">{t('live.tacticsNote')}</p>
      <Select
        label={t('lineup.formation')}
        value={tactics.formation}
        options={FORMATION_OPTIONS}
        onChange={(f) => { if (!disabled && f !== tactics.formation) onChange({ formation: f }); }}
      />
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        {TACTIC_KEYS.map((setting) => (
          <TacticSlider
            key={setting}
            setting={setting}
            value={draft[setting] ?? tactics[setting]}
            disabled={disabled}
            onChange={handleSlider}
            onCommit={handleCommit}
          />
        ))}
      </div>
    </div>
  );
}

function StatsPanel({
  stats,
  home,
  away,
}: {
  stats: LiveMatchView['stats'];
  home: ClubRef;
  away: ClubRef;
}) {
  const { t, num, pct, lang } = useText();
  const rows = [
    { key: 'possession', h: stats.home.possession, a: stats.away.possession, ht: pct(stats.home.possession / 100), at: pct(stats.away.possession / 100) },
    { key: 'shots', h: stats.home.shots, a: stats.away.shots, ht: num(stats.home.shots), at: num(stats.away.shots) },
    { key: 'shotsOnTarget', h: stats.home.shotsOnTarget, a: stats.away.shotsOnTarget, ht: num(stats.home.shotsOnTarget), at: num(stats.away.shotsOnTarget) },
    { key: 'xg', h: stats.home.xg, a: stats.away.xg, ht: fixed2(stats.home.xg, lang), at: fixed2(stats.away.xg, lang) },
    { key: 'corners', h: stats.home.corners, a: stats.away.corners, ht: num(stats.home.corners), at: num(stats.away.corners) },
    { key: 'fouls', h: stats.home.fouls, a: stats.away.fouls, ht: num(stats.home.fouls), at: num(stats.away.fouls) },
    { key: 'yellow', h: stats.home.yellow, a: stats.away.yellow, ht: num(stats.home.yellow), at: num(stats.away.yellow) },
    { key: 'red', h: stats.home.red, a: stats.away.red, ht: num(stats.home.red), at: num(stats.away.red) },
    { key: 'offsides', h: stats.home.offsides, a: stats.away.offsides, ht: num(stats.home.offsides), at: num(stats.away.offsides) },
  ];

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center justify-between gap-2 text-sm font-semibold">
        <span className="truncate text-accent">{home.shortName}</span>
        <span className="truncate text-info">{away.shortName}</span>
      </div>
      <dl className="flex flex-col gap-3">
        {rows.map((r) => {
          const total = r.h + r.a;
          const share = total > 0 ? (r.h / total) * 100 : 50;
          return (
            <div key={r.key}>
              <div className="grid grid-cols-[1fr_auto_1fr] items-baseline gap-2 text-sm">
                <dd className="font-semibold tabular-nums">{r.ht}</dd>
                <dt className="text-center text-muted">{t(`match.stat.${r.key}`)}</dt>
                <dd className="text-right font-semibold tabular-nums">{r.at}</dd>
              </div>
              <div className="mt-1 flex h-2 overflow-hidden rounded-full bg-line" aria-hidden="true">
                <div className="h-full bg-accent" style={{ width: `${share}%` }} />
                <div className="h-full flex-1 bg-info" />
              </div>
            </div>
          );
        })}
      </dl>
    </div>
  );
}

export function Live({ fixtureId }: { fixtureId: string }) {
  const { t } = useText();
  const busy = useGame((s) => s.busy);
  const homeQuery = useQuery((g) => g.home(), 'home');

  const [state, setState] = useState<PlayState | null>(null);
  const [failed, setFailed] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState<Speed>(1);
  const [modeChoice, setModeChoice] = useState<ViewMode | null>(null);
  const [tab, setTab] = useState<PanelTab>('stats');
  const [notice, setNotice] = useState<Msg | null>(null);
  const [announcedEvent, setAnnouncedEvent] = useState<LiveEvent | null>(null);
  const [skipping, setSkipping] = useState(false);

  const defaultMode: ViewMode = homeQuery.data?.settings.matchView === 'full' ? 'full' : 'keyMoments';
  const mode: ViewMode = modeChoice ?? defaultMode;

  const chainRef = useRef<Promise<unknown>>(Promise.resolve());
  const aliveRef = useRef(false);
  const openedRef = useRef<string | null>(null);
  const timerRef = useRef<number | null>(null);
  const stateRef = useRef<PlayState | null>(null);
  const playingRef = useRef(false);
  const fetchingRef = useRef(false);
  const skippingRef = useRef(false);
  const modeRef = useRef<ViewMode>(mode);

  useEffect(() => {
    modeRef.current = mode;
  }, [mode]);

  const enqueue = useCallback(<T,>(work: () => Promise<T>): Promise<T | undefined> => {
    const next = chainRef.current.then(work);
    chainRef.current = next.catch(() => undefined);
    return next.catch((e: unknown) => {
      console.error(e);
      notify(errorText(e), true);
      return undefined;
    });
  }, []);

  const updateState = useCallback((fn: (prev: PlayState | null) => PlayState | null) => {
    const next = fn(stateRef.current);
    stateRef.current = next;
    setState(next);
  }, []);

  const setPlayingNow = useCallback((next: boolean) => {
    playingRef.current = next;
    setPlaying(next);
  }, []);

  useEffect(() => {
    aliveRef.current = true;
    if (openedRef.current !== fixtureId) {
      openedRef.current = fixtureId;
      stateRef.current = null;
      playingRef.current = false;
      fetchingRef.current = false;
      skippingRef.current = false;
      setState(null);
      setPlaying(false);
      setNotice(null);
      setFailed(false);
      setAnnouncedEvent(null);
      setSkipping(false);

      // It fails when the match is already over; the match page knows what to show then.
      const opening = chainRef.current.then(() => api().openLive(fixtureId));
      chainRef.current = opening.catch(() => undefined);
      opening.catch((e: unknown) => {
        console.warn(e);
        setFailed(true);
        showReport(fixtureId);
        return undefined;
      }).then((step) => {
        if (!step || !aliveRef.current || openedRef.current !== fixtureId) return;
        const initial: PlayState = {
          match: step.match,
          log: step.events,
          queue: [],
          stats: step.match.stats,
          current: step.events[step.events.length - 1],
          baseMs: 0,
          beat: 0,
        };
        stateRef.current = initial;
        setState(initial);
      });
    }
    return () => {
      aliveRef.current = false;
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
        timerRef.current = null;
      }
    };
  }, [fixtureId, enqueue]);

  const beat = state?.beat;
  const hasState = state !== null;

  useEffect(() => {
    if (!playing || !hasState) return;
    const initial = stateRef.current;
    if (!initial || (initial.match.finished && initial.queue.length === 0)) {
      setPlayingNow(false);
      return;
    }

    let cancelled = false;

    const advance = () => {
      if (cancelled || !aliveRef.current) return;
      const cur = stateRef.current;
      if (!cur) return;

      if (cur.queue.length > 0) {
        const res = consumeNext(cur, modeRef.current);
        stateRef.current = res.next;
        setState(res.next);
        if (res.announced) setAnnouncedEvent(res.announced);
        if (res.stopMsg) {
          setNotice(res.stopMsg);
          setPlayingNow(false);
        } else if (res.isEnd) {
          setPlayingNow(false);
        }
        return;
      }

      if (cur.match.finished) {
        setPlayingNow(false);
        return;
      }

      if (fetchingRef.current) return;
      fetchingRef.current = true;
      void enqueue(() => api().stepLive(1)).then((step) => {
        fetchingRef.current = false;
        if (!aliveRef.current || openedRef.current !== fixtureId) return;
        if (!step) {
          setPlayingNow(false);
          return;
        }
        if (!playingRef.current) {
          updateState((prev) =>
            prev
              ? {
                  ...prev,
                  match: step.match,
                  queue: step.events.length > 0 ? [...prev.queue, ...step.events] : prev.queue,
                  stats: prev.queue.length === 0 && step.events.length === 0 ? step.match.stats : prev.stats,
                }
              : prev,
          );
          return;
        }
        const prev = stateRef.current;
        if (!prev) return;
        const merged: PlayState = { ...prev, match: step.match, queue: [...prev.queue, ...step.events] };
        if (merged.queue.length === 0) {
          const emptyNext: PlayState = {
            ...merged,
            stats: step.match.stats,
            baseMs: modeRef.current === 'full' ? 900 : 110,
            beat: prev.beat + 1,
          };
          stateRef.current = emptyNext;
          setState(emptyNext);
          if (step.match.finished) setPlayingNow(false);
          return;
        }
        const res = consumeNext(merged, modeRef.current);
        stateRef.current = res.next;
        setState(res.next);
        if (res.announced) setAnnouncedEvent(res.announced);
        if (res.stopMsg) {
          setNotice(res.stopMsg);
          setPlayingNow(false);
        } else if (res.isEnd) {
          setPlayingNow(false);
        }
      });
    };

    const delay = initial.baseMs > 0 ? Math.round(initial.baseMs / speed) : 0;
    if (delay === 0) {
      advance();
    } else {
      timerRef.current = window.setTimeout(() => {
        timerRef.current = null;
        advance();
      }, delay);
    }

    return () => {
      cancelled = true;
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
        timerRef.current = null;
      }
    };
  }, [playing, speed, beat, hasState, fixtureId, enqueue, setPlayingNow, updateState]);

  const togglePlay = useCallback(() => {
    if (skippingRef.current || busy) return;
    const cur = stateRef.current;
    if (!cur || (cur.match.finished && cur.queue.length === 0)) return;
    if (playingRef.current) {
      setPlayingNow(false);
      return;
    }
    setNotice(null);
    updateState((prev) => (prev ? { ...prev, baseMs: 0 } : prev));
    setPlayingNow(true);
  }, [busy, setPlayingNow, updateState]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code !== 'Space' || e.repeat || e.altKey || e.ctrlKey || e.metaKey) return;
      const cur = stateRef.current;
      if (!cur || (cur.match.finished && cur.queue.length === 0)) return;
      const target = e.target instanceof Element ? e.target : document.activeElement;
      if (target?.closest('input, select, textarea, button, a[href]')) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      togglePlay();
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [togglePlay]);

  const handleSkip = useCallback(() => {
    if (skippingRef.current || busy) return;
    const cur = stateRef.current;
    if (!cur || (cur.match.finished && cur.queue.length === 0)) return;
    skippingRef.current = true;
    setSkipping(true);
    setPlayingNow(false);
    setNotice(null);
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    void enqueue(() => api().stepLive(200)).then((step) => {
      skippingRef.current = false;
      if (!aliveRef.current || openedRef.current !== fixtureId) return;
      setSkipping(false);
      if (!step) return;
      let lastKey: LiveEvent | undefined;
      updateState((prev) => {
        if (!prev) return prev;
        const added = [...prev.queue, ...step.events];
        for (let i = added.length - 1; i >= 0; i--) {
          const ev = added[i];
          if (ev && isKeyEvent(ev) && ev.text) { lastKey = ev; break; }
        }
        const allLog = [...prev.log, ...added];
        return {
          match: step.match,
          log: allLog,
          queue: [],
          stats: step.match.stats,
          current: allLog[allLog.length - 1],
          baseMs: 0,
          beat: prev.beat + 1,
        };
      });
      if (lastKey) setAnnouncedEvent(lastKey);
    });
  }, [busy, enqueue, fixtureId, setPlayingNow, updateState]);

  const applySideStep = useCallback((step: { match: LiveMatchView; events: LiveEvent[] }) => {
    updateState((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        match: step.match,
        // In the middle of a minute the change waits for the events before it.
        log: prev.queue.length === 0 ? [...prev.log, ...step.events] : prev.log,
        queue: prev.queue.length === 0 ? prev.queue : [...prev.queue, ...step.events],
        stats: prev.queue.length === 0 ? step.match.stats : prev.stats,
      };
    });
  }, [updateState]);

  const handleSubstitute = useCallback((outId: Id, inId: Id) => {
    void enqueue(() => api().substituteLive(outId, inId)).then((step) => {
      if (!aliveRef.current || openedRef.current !== fixtureId || step === undefined) return;
      if (step === null) {
        notify({ key: 'live.subRefused' }, true);
        return;
      }
      applySideStep(step);
    });
  }, [applySideStep, enqueue, fixtureId]);

  const handleTactics = useCallback((patch: Partial<Tactics>) => {
    void enqueue(() => api().setLiveTactics(patch)).then((step) => {
      if (!aliveRef.current || openedRef.current !== fixtureId || !step) return;
      applySideStep(step);
    });
  }, [applySideStep, enqueue, fixtureId]);

  const handleAssistant = useCallback((on: boolean) => {
    void enqueue(() => api().setLiveAssistant(on)).then((step) => {
      if (!aliveRef.current || openedRef.current !== fixtureId || !step) return;
      applySideStep(step);
    });
  }, [applySideStep, enqueue, fixtureId]);

  const shownScore = useMemo<readonly [number, number]>(() => {
    if (!state) return [0, 0];
    for (let i = state.log.length - 1; i >= 0; i--) {
      const e = state.log[i];
      if (e?.score) return e.score;
    }
    return [0, 0];
  }, [state]);

  if (!state) return <Pending failed={failed} />;

  const { match, log, queue, stats, current, baseMs } = state;
  const isMatchDone = match.finished && queue.length === 0;
  const lastShown = log[log.length - 1];
  const shownMinute = lastShown ? Math.min(lastShown.minute, match.minute) : match.minute;
  const isHalfTime = !playing && match.minute === 45 && queue.length === 0 && log.some((e) => e.type === 'halftime');
  const stateKey: MatchStateKey = isMatchDone
    ? 'fulltime'
    : playing
      ? 'playing'
      : log.length === 0 && match.minute === 0
        ? 'notStarted'
        : isHalfTime
          ? 'halftime'
          : 'paused';

  const eventDuration = baseMs > 0 ? Math.round((baseMs * 0.6) / speed) : 0;
  const controlsDisabled = isMatchDone || busy || skipping;
  const userTeam = match[match.userSide];
  const playLabel = playing
    ? t('live.pause')
    : log.length === 0 && match.minute === 0
      ? t('live.start')
      : t('live.resume');

  const finish = async () => {
    if (await run((g) => g.finishLive())) showReport(fixtureId);
  };

  const handleTabChange = (next: PanelTab) => {
    if (next === 'subs' && playingRef.current) setPlayingNow(false);
    setTab(next);
  };

  return (
    <Page title={t('nav.match')}>
      <ScoreBar
        match={match}
        score={shownScore}
        minute={shownMinute}
        stateKey={stateKey}
        announcedEvent={announcedEvent}
      />

      {isMatchDone && (
        <Card title={t('live.finalTitle')}>
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-3">
                <ClubName club={match.fixture.home} size={24} short strong={match.userSide === 'home'} />
                <span className="font-display text-2xl font-bold tabular-nums">
                  {t('live.score', { home: shownScore[0], away: shownScore[1] })}
                </span>
                <ClubName club={match.fixture.away} size={24} short strong={match.userSide === 'away'} />
              </div>
              {(match.shootout || match.minute > 90) && (
                <p className="mt-1 text-sm text-muted">
                  {match.shootout
                    ? t('fixture.shootout', { home: match.shootout.home, away: match.shootout.away })
                    : t('fixture.aet')}
                </p>
              )}
            </div>
            <Button kind="primary" disabled={busy} onClick={() => void finish()}>
              {t(busy ? 'ui.working' : 'live.matchReport')}
            </Button>
          </div>
        </Card>
      )}

      {!isMatchDone && notice && (
        <div role="status" className="flex flex-wrap items-center gap-2 rounded-md border border-warn bg-raised px-4 py-3 text-sm">
          <Chip tone="warn">{t('live.pausedNotice')}</Chip>
          <span>{t(notice)}</span>
        </div>
      )}

      {!isMatchDone && (
        <Card>
          <div className="flex flex-wrap items-center gap-2 sm:gap-3">
            <Button kind="primary" disabled={controlsDisabled} onClick={togglePlay}>
              {playLabel}
            </Button>
            <Button kind="secondary" disabled={controlsDisabled} onClick={handleSkip}>
              {t('live.skip')}
            </Button>
            <div
              role="radiogroup"
              aria-label={t('live.speed')}
              className="inline-flex gap-1 rounded-md border border-line bg-raised p-1"
            >
              {SPEEDS.map((s) => (
                <button
                  key={s}
                  type="button"
                  role="radio"
                  aria-checked={speed === s}
                  disabled={controlsDisabled}
                  onClick={() => setSpeed(s)}
                  className={`min-h-11 min-w-11 rounded px-3 font-semibold tabular-nums disabled:opacity-50 ${
                    speed === s ? 'bg-accent text-on-accent' : 'text-muted hover:text-ink'
                  }`}
                >
                  {t('live.speedOption', { n: s })}
                </button>
              ))}
            </div>
            <Tabs
              label={t('live.mode')}
              value={mode}
              options={[
                { value: 'keyMoments', label: t('live.mode.keyMoments') },
                { value: 'full', label: t('live.mode.full') },
              ]}
              onChange={(v) => { modeRef.current = v; setModeChoice(v); }}
            />
          </div>
        </Card>
      )}

      <Card>
        <PitchCanvas
          match={match}
          event={current}
          duration={eventDuration}
          label={t('live.pitchLabel', { home: match.fixture.home.shortName, away: match.fixture.away.shortName })}
        />
      </Card>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2 lg:items-start">
        <Feed log={log} mode={mode} home={match.fixture.home} away={match.fixture.away} />

        <Card>
          <div className="mb-4">
            <Tabs
              label={t('live.panelTabs')}
              value={tab}
              options={[
                { value: 'subs', label: t('live.tab.subs') },
                { value: 'tactics', label: t('live.tab.tactics') },
                { value: 'stats', label: t('live.tab.stats') },
              ]}
              onChange={handleTabChange}
            />
          </div>
          {tab === 'subs' && (
            <SubsPanel
              team={userTeam}
              disabled={busy || skipping}
              finished={isMatchDone}
              onSubstitute={handleSubstitute}
              onAssistant={handleAssistant}
            />
          )}
          {tab === 'tactics' && (
            <TacticsPanel tactics={userTeam.tactics} disabled={controlsDisabled} onChange={handleTactics} />
          )}
          {tab === 'stats' && (
            <StatsPanel stats={stats} home={match.fixture.home} away={match.fixture.away} />
          )}
        </Card>
      </div>
    </Page>
  );
}
