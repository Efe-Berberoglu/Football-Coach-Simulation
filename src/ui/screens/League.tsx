import { useMemo, useState } from 'react';
import type { Lang, MatchEventType, Side } from '../../core/types';
import type {
  ClubRef, CompetitionRef, FixtureView, LineupView, MatchPlayerLine, MatchView, TableView,
} from '../../worker/views';
import { run, useGame, useQuery } from '../app/game';
import { useText } from '../app/prefs';
import { go } from '../app/router';
import { Crest } from '../components/Crest';
import {
  Button, Card, Chip, ClubName, DataTable, Empty, FixtureLine, FormLetters, LinkTo, Page, Pending, Select, Stat,
  scoreText, useRoundText,
} from '../components/ui';
import type { Column, Tone } from '../components/ui';

type Zone = 'champion' | 'promotion' | 'relegation';
type RankedRow = TableView['rows'][number] & { pos: number; gd: number };
type ImportantEventType = 'goal' | 'ownGoal' | 'penaltyMiss' | 'yellow' | 'secondYellow' | 'red' | 'injury' | 'sub';
type MatchEventView = MatchView['events'][number];
type ImportantEvent = Omit<MatchEventView, 'type'> & { type: ImportantEventType };

const MINE = '__mine__';
const ZONE_ORDER: readonly Zone[] = ['champion', 'promotion', 'relegation'];
const ZONE_TONE: Record<Zone, Tone> = { champion: 'info', promotion: 'good', relegation: 'bad' };
const OUTCOME_TONE: Record<'W' | 'D' | 'L', Tone> = { W: 'good', D: 'neutral', L: 'bad' };
const EVENT_TONE: Record<ImportantEventType, Tone> = {
  goal: 'good',
  ownGoal: 'warn',
  penaltyMiss: 'bad',
  yellow: 'warn',
  secondYellow: 'bad',
  red: 'bad',
  injury: 'bad',
  sub: 'info',
};

const fixedCache = new Map<string, Intl.NumberFormat>();
function fixed(n: number, digits: number, lang: Lang): string {
  const key = `${lang}:${digits}`;
  let fmt = fixedCache.get(key);
  if (!fmt) {
    fmt = new Intl.NumberFormat(lang === 'tr' ? 'tr-TR' : 'en-GB', {
      minimumFractionDigits: digits,
      maximumFractionDigits: digits,
    });
    fixedCache.set(key, fmt);
  }
  return fmt.format(n);
}

const compLabel = (c: CompetitionRef): string => (c.nation && c.nation !== '?' ? `${c.name} (${c.nation})` : c.name);
const signed = (n: number, fmt: (v: number) => string): string => (n > 0 ? `+${fmt(n)}` : fmt(n));
const isImportantEvent = (type: MatchEventType): type is ImportantEventType => Object.hasOwn(EVENT_TONE, type);

export function Table() {
  const { t, num } = useText();
  const [selectedId, setSelectedId] = useState('');
  const { data: comps, failed: compsFailed } = useQuery((g) => g.competitions(), 'competitions');

  const leagues = useMemo(
    () => (comps ?? []).filter((c) => c.type === 'league').sort((a, b) => Number(b.isUser) - Number(a.isUser)),
    [comps],
  );
  const activeId = leagues.some((l) => l.id === selectedId) ? selectedId : (leagues[0]?.id ?? '');

  const { data: table, failed: tableFailed } = useQuery(
    (g) => (activeId ? g.table(activeId) : Promise.resolve(null)),
    `table:${activeId}`,
  );

  const rows = useMemo<RankedRow[]>(
    () => (table?.rows ?? []).map((r, i) => ({ ...r, pos: i + 1, gd: r.gf - r.ga })),
    [table],
  );

  const columns = useMemo<Column<RankedRow>[]>(
    () => [
      {
        id: 'pos',
        label: t('table.col.pos'),
        title: t('table.col.pos.long'),
        cell: (r) => (
          <span className="inline-flex items-center gap-1.5 tabular-nums">
            <span>{r.pos}</span>
            {r.zone && <Chip tone={ZONE_TONE[r.zone]}>{t(`table.zone.${r.zone}.short`)}</Chip>}
          </span>
        ),
      },
      {
        id: 'club',
        label: t('table.col.club'),
        cell: (r) => (
          <div className="max-w-36 sm:max-w-none">
            <span className="sm:hidden"><ClubName club={r.club} short strong={r.isUser} /></span>
            <span className="hidden sm:inline"><ClubName club={r.club} strong={r.isUser} /></span>
          </div>
        ),
      },
      { id: 'played', label: t('table.col.played'), title: t('table.col.played.long'), align: 'right', cell: (r) => num(r.played) },
      { id: 'won', label: t('table.col.won'), title: t('table.col.won.long'), align: 'right', from: 'md', cell: (r) => num(r.won) },
      { id: 'drawn', label: t('table.col.drawn'), title: t('table.col.drawn.long'), align: 'right', from: 'md', cell: (r) => num(r.drawn) },
      { id: 'lost', label: t('table.col.lost'), title: t('table.col.lost.long'), align: 'right', from: 'md', cell: (r) => num(r.lost) },
      { id: 'gf', label: t('table.col.gf'), title: t('table.col.gf.long'), align: 'right', from: 'lg', cell: (r) => num(r.gf) },
      { id: 'ga', label: t('table.col.ga'), title: t('table.col.ga.long'), align: 'right', from: 'lg', cell: (r) => num(r.ga) },
      { id: 'gd', label: t('table.col.gd'), title: t('table.col.gd.long'), align: 'right', cell: (r) => signed(r.gd, num) },
      {
        id: 'points',
        label: t('table.col.pts'),
        title: t('table.col.pts.long'),
        align: 'right',
        cell: (r) => <span className="font-semibold">{num(r.points)}</span>,
      },
      {
        id: 'form',
        label: t('table.col.form'),
        align: 'center',
        from: 'lg',
        cell: (r) => (r.form.length > 0 ? <FormLetters form={r.form} /> : <span className="text-muted">-</span>),
      },
    ],
    [t, num],
  );

  if (!comps) return <Pending failed={compsFailed} />;
  if (leagues.length === 0) {
    return (
      <Page title={t('nav.table')}>
        <Card><Empty>{t('table.empty')}</Empty></Card>
      </Page>
    );
  }
  if (table === undefined) return <Pending failed={tableFailed} />;
  if (!table) {
    return (
      <Page title={t('nav.table')}>
        <Card><Empty>{t('table.empty')}</Empty></Card>
      </Page>
    );
  }

  const zones = ZONE_ORDER.filter((z) => table.rows.some((r) => r.zone === z));

  return (
    <Page
      title={t('nav.table')}
      aside={
        <div className="w-full sm:w-72">
          <Select
            label={t('table.competition')}
            value={activeId}
            options={leagues.map((l) => ({ value: l.id, label: compLabel(l) }))}
            onChange={setSelectedId}
          />
        </div>
      }
    >
      <Card title={table.name}>
        {rows.length === 0 ? (
          <Empty>{t('table.empty')}</Empty>
        ) : (
          <>
            <DataTable
              columns={columns}
              rows={rows}
              rowKey={(r) => r.clubId}
              caption={table.name}
              highlight={(r) => r.isUser}
            />
            {zones.length > 0 && (
              <div className="mt-3 flex flex-wrap gap-x-5 gap-y-2 border-t border-line pt-3 text-sm text-muted">
                {zones.map((z) => (
                  <span key={z} className="inline-flex items-center gap-1.5">
                    <Chip tone={ZONE_TONE[z]}>{t(`table.zone.${z}.short`)}</Chip>
                    <span>{t(`table.zone.${z}`)}</span>
                  </span>
                ))}
              </div>
            )}
          </>
        )}
      </Card>
    </Page>
  );
}

interface RoundGroup {
  round: number;
  sample: FixtureView;
  fixtures: FixtureView[];
  hasUnplayed: boolean;
}

export function Fixtures() {
  const { t } = useText();
  const roundText = useRoundText();
  const [scope, setScope] = useState(MINE);
  const [chosenRound, setChosenRound] = useState<{ scope: string; round: number } | undefined>(undefined);
  const { data: comps, failed: compsFailed } = useQuery((g) => g.competitions(), 'competitions');

  const activeScope = scope === MINE || !comps || comps.some((c) => c.id === scope) ? scope : MINE;
  const { data: fixtures, failed: fixturesFailed } = useQuery(
    (g) => g.fixtures(activeScope === MINE ? undefined : activeScope),
    `fixtures:${activeScope}`,
  );

  const rounds = useMemo<RoundGroup[]>(() => {
    if (!fixtures || activeScope === MINE) return [];
    const byRound = new Map<number, { sample: FixtureView; fixtures: FixtureView[] }>();
    for (const f of fixtures) {
      const entry = byRound.get(f.round);
      if (entry) entry.fixtures.push(f);
      else byRound.set(f.round, { sample: f, fixtures: [f] });
    }
    return [...byRound.entries()]
      .sort((a, b) => a[0] - b[0])
      .map(([round, entry]) => ({
        round,
        sample: entry.sample,
        fixtures: entry.fixtures,
        hasUnplayed: entry.fixtures.some((f) => !f.score),
      }));
  }, [fixtures, activeScope]);

  const defaultRound = useMemo(() => {
    const firstUnplayed = rounds.find((r) => r.hasUnplayed);
    return firstUnplayed?.round ?? rounds[rounds.length - 1]?.round;
  }, [rounds]);

  const ownGroups = useMemo(() => {
    if (!fixtures || activeScope !== MINE) return { upcoming: [] as FixtureView[], results: [] as FixtureView[] };
    const upcoming = fixtures.filter((f) => !f.score);
    const results = fixtures
      .filter((f) => f.score !== undefined)
      .sort((a, b) => b.date - a.date || (a.id < b.id ? 1 : -1));
    return { upcoming, results };
  }, [fixtures, activeScope]);

  if (!comps) return <Pending failed={compsFailed} />;
  if (!fixtures) return <Pending failed={fixturesFailed} />;

  const filterOptions = [
    { value: MINE, label: t('fixtures.mine') },
    ...comps.map((c) => ({ value: c.id, label: compLabel(c) })),
  ];

  const activeRound =
    chosenRound && chosenRound.scope === activeScope && rounds.some((r) => r.round === chosenRound.round)
      ? chosenRound.round
      : defaultRound;
  const roundIndex = rounds.findIndex((r) => r.round === activeRound);
  const currentRound = roundIndex >= 0 ? rounds[roundIndex] : undefined;

  return (
    <Page
      title={t('nav.fixtures')}
      aside={
        <div className="w-full sm:w-72">
          <Select label={t('fixtures.filter')} value={activeScope} options={filterOptions} onChange={setScope} />
        </div>
      }
    >
      {activeScope === MINE ? (
        fixtures.length === 0 ? (
          <Card><Empty>{t('fixtures.empty')}</Empty></Card>
        ) : (
          <div className="grid gap-4 lg:grid-cols-2">
            <Card title={t('fixtures.upcoming')}>
              {ownGroups.upcoming.length === 0 ? (
                <Empty>{t('fixtures.noUpcoming')}</Empty>
              ) : (
                ownGroups.upcoming.map((f) => <FixtureLine key={f.id} fixture={f} />)
              )}
            </Card>
            <Card title={t('fixtures.results')}>
              {ownGroups.results.length === 0 ? (
                <Empty>{t('fixtures.noResults')}</Empty>
              ) : (
                ownGroups.results.map((f) => <FixtureLine key={f.id} fixture={f} />)
              )}
            </Card>
          </div>
        )
      ) : rounds.length === 0 || !currentRound ? (
        <Card><Empty>{t('fixtures.empty')}</Empty></Card>
      ) : (
        <Card>
          <div className="mb-4 grid grid-cols-[auto_1fr_auto] items-end gap-2">
            <Button
              disabled={roundIndex <= 0}
              onClick={() => {
                const prev = rounds[roundIndex - 1];
                if (prev) setChosenRound({ scope: activeScope, round: prev.round });
              }}
            >
              {t('fixtures.prevRound')}
            </Button>
            <Select
              label={t('fixtures.round')}
              value={String(currentRound.round)}
              options={rounds.map((r) => ({ value: String(r.round), label: roundText(r.sample) }))}
              onChange={(v) => setChosenRound({ scope: activeScope, round: Number(v) })}
            />
            <Button
              disabled={roundIndex < 0 || roundIndex >= rounds.length - 1}
              onClick={() => {
                const next = rounds[roundIndex + 1];
                if (next) setChosenRound({ scope: activeScope, round: next.round });
              }}
            >
              {t('fixtures.nextRound')}
            </Button>
          </div>
          {currentRound.fixtures.length === 0 ? (
            <Empty>{t('fixtures.empty')}</Empty>
          ) : (
            currentRound.fixtures.map((f) => <FixtureLine key={f.id} fixture={f} />)
          )}
        </Card>
      )}
    </Page>
  );
}

interface MatchBundle {
  report: MatchView | null;
  fixture: FixtureView | null;
  isPreMatch: boolean;
  lineup: LineupView | null;
  table: TableView | null;
}

export function Match({ id }: { id: string }) {
  const { t, date } = useText();
  const roundText = useRoundText();
  const busy = useGame((s) => s.busy);

  const { data, failed } = useQuery<MatchBundle>(async (g) => {
    const [report, home] = await Promise.all([g.match(id), g.home()]);
    if (report) {
      return { report, fixture: report.fixture, isPreMatch: false, lineup: null, table: null };
    }
    const own = await g.fixtures();
    let fixture = own.find((f) => f.id === id);
    if (!fixture) {
      const comps = await g.competitions();
      for (const c of comps) {
        const list = await g.fixtures(c.id);
        fixture = list.find((f) => f.id === id);
        if (fixture) break;
      }
    }
    if (!fixture) {
      return { report: null, fixture: null, isPreMatch: false, lineup: null, table: null };
    }
    const isPreMatch = !fixture.score && home.next?.id === id && home.next.isToday;
    if (!isPreMatch) {
      return { report: null, fixture, isPreMatch: false, lineup: null, table: null };
    }
    const [lineup, table] = await Promise.all([
      g.lineup(),
      fixture.type === 'league' ? g.table(fixture.competitionId) : Promise.resolve(null),
    ]);
    return { report: null, fixture, isPreMatch: true, lineup, table };
  }, `match:${id}`);

  if (!data) return <Pending failed={failed} />;
  if (!data.fixture) {
    return (
      <Page title={t('nav.match')} aside={<LinkTo to="fixtures" className="inline-flex min-h-11 items-center px-2">{t('ui.back')}</LinkTo>}>
        <Card><Empty>{t('error.notFound')}</Empty></Card>
      </Page>
    );
  }
  if (data.report) return <MatchReportView report={data.report} busy={busy} />;
  if (data.isPreMatch && data.lineup) {
    return <PreMatchView fixture={data.fixture} lineup={data.lineup} table={data.table} busy={busy} />;
  }

  const f = data.fixture;
  return (
    <Page title={t('nav.match')} aside={<LinkTo to="fixtures" className="inline-flex min-h-11 items-center px-2">{t('ui.back')}</LinkTo>}>
      <Card>
        <p className="text-center text-sm text-muted">
          {f.competition}, {roundText(f)} · {date(f.date)}
        </p>
        <div className="mt-4 grid grid-cols-[1fr_auto_1fr] items-center gap-2 sm:gap-4">
          <ClubHero club={f.home} />
          <div className="text-center">
            <div className="font-display text-3xl font-bold tabular-nums sm:text-5xl">
              {f.score ? scoreText(f) : t('match.vs')}
            </div>
            {(f.aet || f.shootout) && (
              <div className="mt-1 text-sm text-muted">
                {f.shootout ? t('fixture.shootout', { home: f.shootout.home, away: f.shootout.away }) : t('fixture.aet')}
              </div>
            )}
          </div>
          <ClubHero club={f.away} />
        </div>
        <div className="mt-4 border-t border-line pt-3">
          <Empty>{f.score ? t('match.reportNotKept') : t('match.upcomingNote')}</Empty>
        </div>
      </Card>
    </Page>
  );
}

interface ClubStanding {
  pos: number;
  form: readonly ('W' | 'D' | 'L')[];
}

function findStanding(table: TableView | null, clubId: string): ClubStanding | undefined {
  if (!table) return undefined;
  const idx = table.rows.findIndex((r) => r.clubId === clubId);
  const row = idx >= 0 ? table.rows[idx] : undefined;
  return row ? { pos: idx + 1, form: row.form } : undefined;
}

function ClubHero({ club, subtitle, standing }: { club: ClubRef; subtitle?: string; standing?: ClubStanding }) {
  const { t } = useText();
  return (
    <div className="flex min-w-0 flex-col items-center text-center">
      <Crest club={club} size={52} />
      <div className="mt-2 font-display text-base leading-tight font-semibold sm:text-2xl">{club.name}</div>
      {subtitle && <div className="mt-0.5 text-sm text-muted">{subtitle}</div>}
      {standing && (
        <div className="mt-1.5 flex flex-col items-center gap-1">
          <span className="text-sm text-muted">{t('match.leaguePos', { n: standing.pos })}</span>
          {standing.form.length > 0 && <FormLetters form={standing.form} />}
        </div>
      )}
    </div>
  );
}

function PreMatchView({
  fixture, lineup, table, busy,
}: { fixture: FixtureView; lineup: LineupView; table: TableView | null; busy: boolean }) {
  const { t, date, lang } = useText();
  const roundText = useRoundText();
  const homeStanding = findStanding(table, fixture.home.id);
  const awayStanding = findStanding(table, fixture.away.id);
  const unavailableCount = lineup.lineup.slots.filter((s) => lineup.unavailable[s.playerId] !== undefined).length;

  return (
    <Page title={t('nav.match')}>
      <Card>
        <p className="text-center text-sm text-muted">
          {fixture.competition}, {roundText(fixture)} · {date(fixture.date)}
        </p>
        <div className="mt-4 grid grid-cols-[1fr_auto_1fr] items-start gap-2 sm:gap-4">
          <ClubHero club={fixture.home} subtitle={t('match.homeSide')} standing={homeStanding} />
          <div className="self-center font-display text-2xl font-semibold text-muted sm:text-3xl">{t('match.vs')}</div>
          <ClubHero club={fixture.away} subtitle={t('match.awaySide')} standing={awayStanding} />
        </div>
      </Card>

      <Card title={t('match.lineupCheck')}>
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3">
          <Stat label={t('match.formation')} value={lineup.lineup.formation} />
          <Stat label={t('match.avgRating')} value={fixed(lineup.average, 1, lang)} />
        </div>
        {unavailableCount > 0 ? (
          <div role="alert" className="mt-4 flex flex-wrap items-start gap-2 rounded-md border border-warn bg-raised p-3 text-sm">
            <Chip tone="warn">{t('match.warning')}</Chip>
            <span>{t('match.unavailableStarters', { n: unavailableCount })}</span>
          </div>
        ) : (
          <div className="mt-4">
            <Chip tone="good">{t('match.lineupReady')}</Chip>
          </div>
        )}
        <div className="mt-4 flex flex-wrap gap-3">
          <Button kind="primary" disabled={busy} onClick={() => go('live', fixture.id)}>
            {t('match.watch')}
          </Button>
          <Button kind="secondary" disabled={busy} onClick={() => void run((g) => g.playMatch(fixture.id))}>
            {t(busy ? 'ui.working' : 'match.resultOnly')}
          </Button>
          <Button kind="secondary" disabled={busy} onClick={() => go('lineup')}>
            {t('match.changeLineup')}
          </Button>
        </div>
      </Card>
    </Page>
  );
}

function MatchReportView({ report, busy }: { report: MatchView; busy: boolean }) {
  const { t, date, num, lang } = useText();
  const roundText = useRoundText();
  const { fixture } = report;

  const events = useMemo<ImportantEvent[]>(
    () => report.events.filter((e): e is ImportantEvent => isImportantEvent(e.type)),
    [report.events],
  );
  const reasons = useMemo(
    () => [...report.explanation].sort((a, b) => b.weight - a.weight),
    [report.explanation],
  );
  const motmPlayer = useMemo(() => {
    if (!report.manOfTheMatch) return undefined;
    return [...report.home, ...report.away].find((p) => p.id === report.manOfTheMatch);
  }, [report.home, report.away, report.manOfTheMatch]);

  return (
    <Page
      title={t('nav.match')}
      aside={
        <LinkTo to="home" className="inline-flex min-h-11 items-center px-2 font-semibold text-accent">
          {t('nav.home')}
        </LinkTo>
      }
    >
      <Card>
        <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-center text-sm text-muted">
          <span>{fixture.competition}, {roundText(fixture)}</span>
          <span>·</span>
          <span>{date(fixture.date)}</span>
          {fixture.outcome && <Chip tone={OUTCOME_TONE[fixture.outcome]}>{t(`outcome.${fixture.outcome}.long`)}</Chip>}
        </div>

        <div className="mt-4 grid grid-cols-[1fr_auto_1fr] items-center gap-2 sm:gap-4">
          <ClubHero club={fixture.home} />
          <div className="text-center">
            <div className="font-display text-4xl font-bold tabular-nums sm:text-5xl">{scoreText(fixture)}</div>
            {(fixture.aet || fixture.shootout) && (
              <div className="mt-1 text-sm text-muted">
                {fixture.shootout
                  ? t('fixture.shootout', { home: fixture.shootout.home, away: fixture.shootout.away })
                  : t('fixture.aet')}
              </div>
            )}
          </div>
          <ClubHero club={fixture.away} />
        </div>

        <div className="mt-4 flex flex-wrap items-center justify-center gap-x-5 gap-y-1 border-t border-line pt-3 text-sm text-muted">
          {report.stadium && <span>{report.stadium}</span>}
          <span>{t('match.attendance', { n: num(report.attendance) })}</span>
          {motmPlayer && (
            <span className="inline-flex items-center gap-1.5">
              <span>{t('match.motm')}:</span>
              <LinkTo to="player" id={motmPlayer.id} className="font-semibold text-ink">{motmPlayer.name}</LinkTo>
              <span className="font-semibold tabular-nums text-good">({fixed(motmPlayer.rating, 1, lang)})</span>
            </span>
          )}
        </div>
      </Card>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card title={t('match.timeline')}>
          <Timeline events={events} home={fixture.home} away={fixture.away} />
        </Card>
        <div className="flex min-w-0 flex-col gap-4">
          <Card title={t('match.stats')}>
            <StatsComparison stats={report.stats} home={fixture.home} away={fixture.away} />
          </Card>
          <Card title={t('match.why')}>
            <WhyResult reasons={reasons} home={fixture.home} away={fixture.away} />
          </Card>
        </div>
      </div>

      <div className="grid gap-4 xl:grid-cols-2">
        <TeamRatings club={fixture.home} players={report.home} motmId={report.manOfTheMatch} />
        <TeamRatings club={fixture.away} players={report.away} motmId={report.manOfTheMatch} />
      </div>
    </Page>
  );
}

function EventBody({ event, align }: { event: ImportantEvent; align: 'left' | 'right' }) {
  const { t } = useText();
  const rowCls = align === 'right' ? 'flex flex-wrap items-center justify-end gap-1.5 text-right' : 'flex flex-wrap items-center gap-1.5';
  const detailCls = align === 'right' ? 'mt-0.5 text-right text-sm text-muted' : 'mt-0.5 text-sm text-muted';

  if (event.type === 'sub') {
    return (
      <div>
        <div className={rowCls}>
          <Chip tone={EVENT_TONE.sub}>{t('match.event.sub')}</Chip>
          {event.otherPlayer && (
            event.otherPlayerId ? (
              <LinkTo to="player" id={event.otherPlayerId} className="font-semibold">
                {t('match.subIn', { name: event.otherPlayer })}
              </LinkTo>
            ) : (
              <span className="font-semibold">{t('match.subIn', { name: event.otherPlayer })}</span>
            )
          )}
        </div>
        {event.player && <div className={detailCls}>{t('match.subOut', { name: event.player })}</div>}
      </div>
    );
  }

  return (
    <div>
      <div className={rowCls}>
        <Chip tone={EVENT_TONE[event.type]}>{t(`match.event.${event.type}`)}</Chip>
        {event.player && (
          event.playerId ? (
            <LinkTo to="player" id={event.playerId} className="font-semibold">{event.player}</LinkTo>
          ) : (
            <span className="font-semibold">{event.player}</span>
          )
        )}
        {(event.type === 'goal' || event.type === 'ownGoal') && event.score && (
          <span className="font-semibold tabular-nums">({event.score[0]} - {event.score[1]})</span>
        )}
      </div>
      {event.type === 'goal' && event.otherPlayer && (
        <div className={detailCls}>{t('match.assistBy', { name: event.otherPlayer })}</div>
      )}
    </div>
  );
}

function Timeline({ events, home, away }: { events: readonly ImportantEvent[]; home: ClubRef; away: ClubRef }) {
  const { t } = useText();
  if (events.length === 0) return <Empty>{t('match.noEvents')}</Empty>;

  return (
    <ol className="divide-y divide-line">
      {events.map((e, i) => {
        const club = e.team === 'home' ? home : away;
        const minute = t('match.minute', { n: e.minute });
        return (
          <li key={`${e.minute}-${e.type}-${i}`} className="py-2.5 first:pt-0 last:pb-0">
            <div className="flex items-start gap-2 sm:hidden">
              <span className="w-12 shrink-0 text-sm font-semibold tabular-nums text-muted">{minute}</span>
              <span className="w-10 shrink-0 text-sm font-semibold text-muted">{club.abbr}</span>
              <div className="min-w-0 flex-1"><EventBody event={e} align="left" /></div>
            </div>
            <div className="hidden sm:grid sm:grid-cols-[1fr_auto_1fr] sm:items-start sm:gap-3">
              <div className="min-w-0">{e.team === 'home' && <EventBody event={e} align="right" />}</div>
              <div className="w-14 text-center text-sm font-semibold tabular-nums text-muted">{minute}</div>
              <div className="min-w-0">{e.team === 'away' && <EventBody event={e} align="left" />}</div>
            </div>
          </li>
        );
      })}
    </ol>
  );
}

function StatsComparison({ stats, home, away }: { stats: MatchView['stats']; home: ClubRef; away: ClubRef }) {
  const { t, num, pct, lang } = useText();
  const items: { key: string; h: number; a: number; hText: string; aText: string }[] = [
    {
      key: 'possession',
      h: stats.home.possession,
      a: stats.away.possession,
      hText: pct(stats.home.possession / 100),
      aText: pct(stats.away.possession / 100),
    },
    { key: 'shots', h: stats.home.shots, a: stats.away.shots, hText: num(stats.home.shots), aText: num(stats.away.shots) },
    {
      key: 'shotsOnTarget',
      h: stats.home.shotsOnTarget,
      a: stats.away.shotsOnTarget,
      hText: num(stats.home.shotsOnTarget),
      aText: num(stats.away.shotsOnTarget),
    },
    {
      key: 'xg',
      h: stats.home.xg,
      a: stats.away.xg,
      hText: fixed(stats.home.xg, 2, lang),
      aText: fixed(stats.away.xg, 2, lang),
    },
    { key: 'corners', h: stats.home.corners, a: stats.away.corners, hText: num(stats.home.corners), aText: num(stats.away.corners) },
    { key: 'fouls', h: stats.home.fouls, a: stats.away.fouls, hText: num(stats.home.fouls), aText: num(stats.away.fouls) },
    { key: 'offsides', h: stats.home.offsides, a: stats.away.offsides, hText: num(stats.home.offsides), aText: num(stats.away.offsides) },
    { key: 'passes', h: stats.home.passes, a: stats.away.passes, hText: num(stats.home.passes), aText: num(stats.away.passes) },
    {
      key: 'passAccuracy',
      h: stats.home.passAccuracy,
      a: stats.away.passAccuracy,
      hText: pct(stats.home.passAccuracy / 100),
      aText: pct(stats.away.passAccuracy / 100),
    },
  ];

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center justify-between gap-2 text-sm font-semibold">
        <span className="truncate text-accent">{home.shortName}</span>
        <span className="truncate text-info">{away.shortName}</span>
      </div>
      <dl className="flex flex-col gap-3">
        {items.map((item) => {
          const total = item.h + item.a;
          const homeShare = total > 0 ? (item.h / total) * 100 : 50;
          return (
            <div key={item.key}>
              <div className="grid grid-cols-[1fr_auto_1fr] items-baseline gap-2 text-sm">
                <dd className="font-semibold tabular-nums">{item.hText}</dd>
                <dt className="text-center text-muted">{t(`match.stat.${item.key}`)}</dt>
                <dd className="text-right font-semibold tabular-nums">{item.aText}</dd>
              </div>
              <div className="mt-1 flex h-2 overflow-hidden rounded-full bg-line" aria-hidden="true">
                <div className="h-full bg-accent" style={{ width: `${homeShare}%` }} />
                <div className="h-full flex-1 bg-info" />
              </div>
            </div>
          );
        })}
      </dl>
    </div>
  );
}

function WhyResult({
  reasons, home, away,
}: { reasons: MatchView['explanation']; home: ClubRef; away: ClubRef }) {
  const { t } = useText();
  if (reasons.length === 0) return <Empty>{t('match.whyEven')}</Empty>;

  const clubOf = (side: Side) => (side === 'home' ? home : away);

  return (
    <ul className="divide-y divide-line">
      {reasons.map((item, idx) => {
        const club = clubOf(item.side);
        const pctWidth = Math.min(100, Math.max(8, Math.round(item.weight * 100)));
        return (
          <li key={`${item.factor}-${idx}`} className="py-3 first:pt-0 last:pb-0">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <ClubName club={club} size={18} strong />
              <Chip tone={item.side === 'home' ? 'info' : 'neutral'}>
                {t(item.side === 'home' ? 'match.homeSide' : 'match.awaySide')}
              </Chip>
            </div>
            <p className="mt-1 text-sm">{t(item.text)}</p>
            <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-line" aria-hidden="true">
              <div className="h-full rounded-full bg-accent" style={{ width: `${pctWidth}%` }} />
            </div>
          </li>
        );
      })}
    </ul>
  );
}

function cardChip(p: MatchPlayerLine, t: (k: string) => string) {
  if (p.yellow && p.red) return <Chip tone="bad">{t('match.card.yellowRed')}</Chip>;
  if (p.red) return <Chip tone="bad">{t('match.card.red')}</Chip>;
  if (p.yellow) return <Chip tone="warn">{t('match.card.yellow')}</Chip>;
  return null;
}

function TeamRatings({
  club, players, motmId,
}: { club: ClubRef; players: readonly MatchPlayerLine[]; motmId?: string }) {
  const { t, num, lang } = useText();

  const columns = useMemo<Column<MatchPlayerLine>[]>(
    () => [
      {
        id: 'name',
        label: t('match.col.player'),
        cell: (p) => {
          const isMotm = p.id === motmId;
          const card = cardChip(p, t);
          return (
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-1.5">
                <LinkTo to="player" id={p.id} className="inline-flex min-h-8 items-center font-semibold">{p.name}</LinkTo>
                {!p.starter && <span className="text-sm text-muted">({t('match.subShort')})</span>}
                {isMotm && (
                  <span title={t('match.motm')}>
                    <Chip tone="good">{t('match.motm.short')}</Chip>
                  </span>
                )}
              </div>
              {(p.goals > 0 || p.assists > 0 || card) && (
                <div className="mt-0.5 flex flex-wrap items-center gap-2 text-sm text-muted sm:hidden">
                  {p.goals > 0 && <span>{t('match.playerGoals', { n: num(p.goals) })}</span>}
                  {p.assists > 0 && <span>{t('match.playerAssists', { n: num(p.assists) })}</span>}
                  {card}
                </div>
              )}
            </div>
          );
        },
      },
      {
        id: 'pos',
        label: t('match.col.pos'),
        title: t('match.col.pos.long'),
        cell: (p) => <span title={t(`pos.${p.position}.long`)}>{t(`pos.${p.position}`)}</span>,
      },
      {
        id: 'min',
        label: t('match.col.min'),
        title: t('match.col.min.long'),
        align: 'right',
        sort: (p) => p.minutes,
        cell: (p) => num(p.minutes),
      },
      {
        id: 'goals',
        label: t('match.col.goals'),
        title: t('match.col.goals.long'),
        align: 'right',
        from: 'sm',
        sort: (p) => p.goals,
        cell: (p) => (p.goals > 0 ? num(p.goals) : <span className="text-muted">-</span>),
      },
      {
        id: 'assists',
        label: t('match.col.assists'),
        title: t('match.col.assists.long'),
        align: 'right',
        from: 'sm',
        sort: (p) => p.assists,
        cell: (p) => (p.assists > 0 ? num(p.assists) : <span className="text-muted">-</span>),
      },
      {
        id: 'cards',
        label: t('match.col.cards'),
        align: 'center',
        from: 'sm',
        cell: (p) => cardChip(p, t) ?? <span className="text-muted">-</span>,
      },
      {
        id: 'rating',
        label: t('match.col.rating'),
        align: 'right',
        sort: (p) => p.rating,
        cell: (p) => {
          const tone = p.rating >= 7.5 ? 'text-good' : p.rating < 6 ? 'text-bad' : 'text-ink';
          return <span className={`font-semibold tabular-nums ${tone}`}>{fixed(p.rating, 1, lang)}</span>;
        },
      },
    ],
    [t, num, lang, motmId],
  );

  return (
    <Card title={<ClubName club={club} strong />} aside={<span className="text-sm text-muted">{t('match.ratings')}</span>}>
      {players.length === 0 ? (
        <Empty>{t('match.noRatings')}</Empty>
      ) : (
        <DataTable
          columns={columns}
          rows={players}
          rowKey={(p) => p.id}
          caption={`${club.name} — ${t('match.ratings')}`}
          highlight={(p) => p.id === motmId}
        />
      )}
    </Card>
  );
}
