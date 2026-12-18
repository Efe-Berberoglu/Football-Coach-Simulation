import { useMemo, useRef, useState } from 'react';
import type { BoardObjective, Id, InboxCategory, InboxItem } from '../../core/types';
import type { HomeView } from '../../worker/views';
import { act, run, useGame, useQuery } from '../app/game';
import { useText } from '../app/prefs';
import { go } from '../app/router';
import { Crest } from '../components/Crest';
import {
  Button, Card, Chip, ClubName, DataTable, Empty, FixtureLine, LinkTo, Meter, Page, Pending, Select, Stat,
  useRoundText,
} from '../components/ui';
import type { Column, Tone } from '../components/ui';

type ExcerptRow = HomeView['tableExcerpt'][number] & { rank: number };
type InboxFilter = 'all' | 'unread' | InboxCategory;
type InboxRef = NonNullable<InboxItem['refs']>[number];

const OBJECTIVE_TONE: Record<BoardObjective['status'], Tone> = {
  pending: 'neutral',
  met: 'good',
  failed: 'bad',
};

const INBOX_CATEGORIES: readonly InboxCategory[] = [
  'match', 'transfer', 'board', 'player', 'youth', 'scouting', 'finance', 'news', 'injury', 'staff',
];

function seasonSpan(seasonId: number): string {
  return `${seasonId}/${String((seasonId + 1) % 100).padStart(2, '0')}`;
}

function windowKey(window: HomeView['transferWindow']): string {
  if (window === 'summer') return 'home.window.summer';
  if (window === 'winter') return 'home.window.winter';
  return 'home.window.closed';
}

function refTarget(ref: InboxRef): { to: 'player' | 'match' | 'table'; id: Id; labelKey: string } | null {
  switch (ref.kind) {
    case 'player': return { to: 'player', id: ref.id, labelKey: 'inbox.ref.player' };
    case 'fixture': return { to: 'match', id: ref.id, labelKey: 'inbox.ref.fixture' };
    case 'competition': return { to: 'table', id: ref.id, labelKey: 'inbox.ref.competition' };
    default: return null;
  }
}

function NextMatchCard({ next, busy }: { next: HomeView['next']; busy: boolean }) {
  const { t, date } = useText();
  const roundText = useRoundText();

  if (!next) {
    return (
      <Card title={t('home.nextMatch')}>
        <Empty>{t('home.noNextMatch')}</Empty>
      </Card>
    );
  }

  return (
    <Card
      title={t('home.nextMatch')}
      className={next.isToday ? 'border-accent' : undefined}
      aside={(
        <div className="flex flex-wrap items-center gap-2">
          {next.userSide && (
            <Chip tone="neutral">{t(next.userSide === 'away' ? 'home.away' : 'home.home')}</Chip>
          )}
          {next.isToday && <Chip tone="info">{t('home.today')}</Chip>}
        </div>
      )}
    >
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-sm text-muted">
        <span>{next.competition}, {roundText(next)}</span>
        <span className="tabular-nums">{date(next.date)}</span>
      </div>
      <div className="mt-4 grid grid-cols-[1fr_auto_1fr] items-center gap-3 py-2 sm:gap-6 sm:py-3">
        <div className="flex min-w-0 flex-col items-center gap-2 text-center">
          <Crest club={next.home} size={56} />
          <span className={`max-w-full break-words font-display text-lg leading-tight sm:text-xl ${next.userSide === 'home' ? 'font-semibold text-ink' : 'text-ink'}`}>
            {next.home.name}
          </span>
        </div>
        <span className="font-display text-lg font-semibold text-muted sm:text-xl">{t('home.vs')}</span>
        <div className="flex min-w-0 flex-col items-center gap-2 text-center">
          <Crest club={next.away} size={56} />
          <span className={`max-w-full break-words font-display text-lg leading-tight sm:text-xl ${next.userSide === 'away' ? 'font-semibold text-ink' : 'text-ink'}`}>
            {next.away.name}
          </span>
        </div>
      </div>
      <div className="mt-4 flex flex-wrap gap-2">
        {next.isToday && (
          <Button kind="primary" disabled={busy} onClick={() => go('match', next.id)}>
            {t('ui.toMatch')}
          </Button>
        )}
        <Button kind="secondary" disabled={busy} onClick={() => go('lineup')}>
          {t('nav.lineup')}
        </Button>
      </div>
    </Card>
  );
}

function BoardCard({ confidence, objectives }: { confidence: number; objectives: readonly BoardObjective[] }) {
  const { t, pct } = useText();
  return (
    <Card title={t('home.board')}>
      <Meter
        label={t('home.boardConfidence')}
        value={confidence}
        max={100}
        text={t('home.confidenceValue', { value: Math.round(confidence) })}
      />
      <h3 className="mt-4 text-sm font-semibold text-muted">{t('home.objectives')}</h3>
      {objectives.length === 0 ? (
        <p className="mt-2 text-sm text-muted">{t('home.noObjectives')}</p>
      ) : (
        <ul className="mt-1 divide-y divide-line">
          {objectives.map((o) => (
            <li key={o.id} className="flex flex-wrap items-start justify-between gap-2 py-2.5 last:pb-0">
              <div className="min-w-0 flex-1">
                <div className="text-ink">{t(o.text)}</div>
                <div className="text-sm text-muted">{t('home.objectiveWeight', { weight: pct(o.weight) })}</div>
              </div>
              <Chip tone={OBJECTIVE_TONE[o.status]}>{t(`home.objective.${o.status}`)}</Chip>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

function TeamNewsCard({ alerts }: { alerts: HomeView['alerts'] }) {
  const { t, plural } = useText();
  const entries: { key: keyof HomeView['alerts']; count: number; tone: Tone }[] = [
    { key: 'injured', count: alerts.injured, tone: 'bad' },
    { key: 'suspended', count: alerts.suspended, tone: 'bad' },
    { key: 'tired', count: alerts.tired, tone: 'warn' },
    { key: 'expiring', count: alerts.expiring, tone: 'info' },
  ];
  const active = entries.filter((item) => item.count > 0);

  return (
    <Card
      title={t('home.teamNews')}
      aside={(
        <LinkTo to="squad" className="inline-flex min-h-11 items-center text-sm font-semibold text-accent">
          {t('nav.squad')}
        </LinkTo>
      )}
    >
      {active.length === 0 ? (
        <p className="text-sm text-muted">{t('home.teamNewsCalm')}</p>
      ) : (
        <ul className="divide-y divide-line">
          {active.map((item) => (
            <li key={item.key}>
              <LinkTo to="squad" className="flex min-h-11 items-center justify-between gap-3 py-2">
                <span className="min-w-0 truncate text-ink">{t(`home.alert.${item.key}`)}</span>
                <Chip tone={item.tone}>{plural('unit.players', item.count)}</Chip>
              </LinkTo>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

export function Home() {
  const { t, date } = useText();
  const busy = useGame((s) => s.busy);
  const { data, failed } = useQuery((g) => g.home(), 'home');

  const excerptRows = useMemo<ExcerptRow[]>(() => {
    if (!data) return [];
    const userOffset = data.tableExcerpt.findIndex((r) => r.isUser);
    const startRank = userOffset >= 0 && data.position > 0 ? data.position - userOffset : 1;
    return data.tableExcerpt.map((row, idx) => ({ ...row, rank: startRank + idx }));
  }, [data]);

  const tableColumns = useMemo<Column<ExcerptRow>[]>(() => [
    { id: 'pos', label: t('home.col.pos'), title: t('home.col.pos.long'), align: 'right', cell: (r) => r.rank },
    { id: 'club', label: t('home.col.club'), cell: (r) => <ClubName club={r.club} short strong={r.isUser} /> },
    { id: 'played', label: t('home.col.played'), title: t('home.col.played.long'), align: 'right', cell: (r) => r.played },
    {
      id: 'gd',
      label: t('home.col.gd'),
      title: t('home.col.gd.long'),
      align: 'right',
      cell: (r) => {
        const gd = r.gf - r.ga;
        return gd > 0 ? `+${gd}` : String(gd);
      },
    },
    { id: 'pts', label: t('home.col.pts'), title: t('home.col.pts.long'), align: 'right', cell: (r) => r.points },
  ], [t]);

  if (!data) return <Pending failed={failed} />;

  return (
    <Page
      title={t('nav.home')}
      aside={(
        <Chip tone={data.transferWindow ? 'info' : 'neutral'}>
          {t(windowKey(data.transferWindow))}
        </Chip>
      )}
    >
      <NextMatchCard next={data.next} busy={busy} />
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <div className="flex min-w-0 flex-col gap-4 lg:col-span-7">
          <Card
            title={data.league.name}
            aside={(
              <LinkTo to="table" className="inline-flex min-h-11 items-center text-sm font-semibold text-accent">
                {t('home.fullTable')}
              </LinkTo>
            )}
          >
            {excerptRows.length === 0 ? (
              <Empty>{t('home.noTable')}</Empty>
            ) : (
              <DataTable
                columns={tableColumns}
                rows={excerptRows}
                rowKey={(r) => r.clubId}
                caption={t('home.tableCaption')}
                highlight={(r) => r.isUser}
              />
            )}
          </Card>

          <Card
            title={t('home.recentResults')}
            aside={(
              <LinkTo to="fixtures" className="inline-flex min-h-11 items-center text-sm font-semibold text-accent">
                {t('nav.fixtures')}
              </LinkTo>
            )}
          >
            {data.recent.length === 0 ? (
              <Empty>{t('home.noRecentMatches')}</Empty>
            ) : (
              <div>
                {data.recent.map((fixture) => (
                  <FixtureLine key={fixture.id} fixture={fixture} />
                ))}
              </div>
            )}
          </Card>

          <Card
            title={t('nav.inbox')}
            aside={(
              <LinkTo to="inbox" className="inline-flex min-h-11 items-center text-sm font-semibold text-accent">
                {t('home.allMessages')}
              </LinkTo>
            )}
          >
            {data.inbox.length === 0 ? (
              <Empty>{t('inbox.empty')}</Empty>
            ) : (
              <ul className="divide-y divide-line">
                {data.inbox.map((item) => (
                  <li key={item.id}>
                    <LinkTo to="inbox" className="flex min-h-11 flex-wrap items-center justify-between gap-x-3 gap-y-1 py-2">
                      <span className="flex min-w-0 flex-wrap items-center gap-2">
                        <span className={item.read ? 'text-ink' : 'font-semibold text-ink'}>{t(item.title)}</span>
                        {!item.read && <Chip tone="info">{t('inbox.unreadTag')}</Chip>}
                        {item.requiresAction && <Chip tone="warn">{t('inbox.actionRequired')}</Chip>}
                      </span>
                      <span className="shrink-0 text-sm text-muted tabular-nums">{date(item.date)}</span>
                    </LinkTo>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>

        <div className="flex min-w-0 flex-col gap-4 lg:col-span-5">
          <BoardCard confidence={data.boardConfidence} objectives={data.objectives} />
          <TeamNewsCard alerts={data.alerts} />
        </div>
      </div>
    </Page>
  );
}

function InboxRow({ item, open, busy, onToggle }: {
  item: InboxItem;
  open: boolean;
  busy: boolean;
  onToggle: (item: InboxItem) => void;
}) {
  const { t, date } = useText();
  const bodyId = `inbox-body-${item.id}`;
  const links = (item.refs ?? [])
    .map((ref) => {
      const target = refTarget(ref);
      return target ? { key: `${ref.kind}:${ref.id}`, ...target } : null;
    })
    .filter((entry): entry is NonNullable<typeof entry> => entry !== null);

  return (
    <li className={open ? 'bg-raised/40' : undefined}>
      <button
        type="button"
        aria-expanded={open}
        aria-controls={bodyId}
        onClick={() => onToggle(item)}
        className="flex min-h-11 w-full flex-wrap items-center justify-between gap-x-3 gap-y-1 px-4 py-3 text-left hover:bg-raised"
      >
        <span className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
          <span aria-hidden="true" className="text-muted">{open ? '▾' : '▸'}</span>
          <span className={item.read ? 'text-ink' : 'font-semibold text-ink'}>{t(item.title)}</span>
          {!item.read && <Chip tone="info">{t('inbox.unreadTag')}</Chip>}
          {item.requiresAction && <Chip tone="warn">{t('inbox.actionRequired')}</Chip>}
        </span>
        <span className="flex shrink-0 items-center gap-3 text-sm text-muted">
          <span>{t(`inbox.cat.${item.category}`)}</span>
          <span className="tabular-nums">{date(item.date)}</span>
        </span>
      </button>
      {open && (
        <div id={bodyId} className="border-t border-line bg-raised px-4 py-3">
          <p className="whitespace-pre-line text-ink">{t(item.body)}</p>
          {links.length > 0 && (
            <div className="mt-3 flex flex-wrap gap-3">
              {links.map((link) => (
                <LinkTo
                  key={link.key}
                  to={link.to}
                  id={link.id}
                  className="inline-flex min-h-11 items-center text-sm font-semibold text-accent"
                >
                  {t(link.labelKey)}
                </LinkTo>
              ))}
            </div>
          )}
          {item.actions && item.actions.length > 0 && (
            <div className="mt-3 flex flex-wrap gap-2">
              {item.actions.map((action, idx) => (
                <Button
                  key={idx}
                  kind={item.requiresAction && idx === 0 ? 'primary' : 'secondary'}
                  disabled={busy}
                  onClick={() => void act(action.command)}
                >
                  {t(action.label)}
                </Button>
              ))}
            </div>
          )}
        </div>
      )}
    </li>
  );
}

export function Inbox() {
  const { t } = useText();
  const busy = useGame((s) => s.busy);
  const { data, failed } = useQuery((g) => g.inbox(), 'inbox');
  const [filter, setFilter] = useState<InboxFilter>('all');
  const [openId, setOpenId] = useState<Id | null>(null);
  const markedRef = useRef<Set<Id>>(new Set());

  const filterOptions = useMemo<{ value: InboxFilter; label: string }[]>(() => [
    { value: 'all', label: t('ui.all') },
    { value: 'unread', label: t('inbox.filter.unread') },
    ...INBOX_CATEGORIES.map((category) => ({ value: category, label: t(`inbox.cat.${category}`) })),
  ], [t]);

  const visible = useMemo(() => {
    if (!data) return [];
    // Messages waiting for an answer come first, then everything in its usual order.
    if (filter === 'all') return [...data.filter((m) => m.requiresAction && !m.read), ...data.filter((m) => !(m.requiresAction && !m.read))];
    if (filter === 'unread') return data.filter((m) => !m.read || m.id === openId);
    return data.filter((m) => m.category === filter);
  }, [data, filter, openId]);

  if (!data) return <Pending failed={failed} />;

  const hasMarkableUnread = data.some((m) => !m.read && !m.requiresAction);

  const toggleItem = (item: InboxItem) => {
    const nextOpen = openId === item.id ? null : item.id;
    setOpenId(nextOpen);
    if (nextOpen !== null && !item.read && !markedRef.current.has(item.id)) {
      markedRef.current.add(item.id);
      void act({ type: 'markRead', inboxId: item.id }).then((ok) => {
        if (!ok) markedRef.current.delete(item.id);
      });
    }
  };

  return (
    <Page
      title={t('nav.inbox')}
      aside={(
        <Button
          kind="secondary"
          disabled={busy || !hasMarkableUnread}
          onClick={() => void run((g) => g.markAllRead())}
        >
          {t('inbox.markAllRead')}
        </Button>
      )}
    >
      <div className="max-w-xs">
        <Select label={t('inbox.filter')} value={filter} options={filterOptions} onChange={setFilter} />
      </div>
      <Card>
        {visible.length === 0 ? (
          <Empty>{t(filter === 'all' ? 'inbox.empty' : 'inbox.emptyFiltered')}</Empty>
        ) : (
          <ul className="-mx-4 -my-4 divide-y divide-line">
            {visible.map((item) => (
              <InboxRow
                key={item.id}
                item={item}
                open={openId === item.id}
                busy={busy}
                onToggle={toggleItem}
              />
            ))}
          </ul>
        )}
      </Card>
    </Page>
  );
}

export function Season({ seasonId }: { seasonId: number }) {
  const { t, num } = useText();
  const busy = useGame((s) => s.busy);
  const { data, failed } = useQuery((g) => g.seasonSummary(seasonId), `season:${seasonId}`);

  if (data === undefined) return <Pending failed={failed} />;

  const nextSeasonButton = (
    <Button kind="primary" disabled={busy} onClick={() => go('home')}>
      {t('season.toNewSeason')}
    </Button>
  );

  if (data === null) {
    return (
      <Page title={t('nav.season')} aside={nextSeasonButton}>
        <Card>
          <Empty>{t('season.notFound')}</Empty>
        </Card>
      </Page>
    );
  }

  return (
    <Page title={t('season.title', { season: seasonSpan(data.seasonId) })} aside={nextSeasonButton}>
      <Card title={t('season.overview')}>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Stat label={t('season.league')} value={data.league} />
          <Stat label={t('season.finalPosition')} value={data.position > 0 ? num(data.position) : '-'} />
        </div>
      </Card>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Card title={t('season.champions')}>
          {data.champions.length === 0 ? (
            <Empty>{t('season.noChampions')}</Empty>
          ) : (
            <ul className="divide-y divide-line">
              {data.champions.map((entry) => (
                <li
                  key={`${entry.competition}:${entry.club.id}`}
                  className={`flex flex-wrap items-center justify-between gap-2 py-2.5 ${entry.isUser ? '-mx-4 bg-raised px-4' : ''}`}
                >
                  <span className="text-sm text-muted">{entry.competition}</span>
                  <span className="flex min-w-0 items-center gap-2">
                    <ClubName club={entry.club} strong={entry.isUser} />
                    {entry.isUser && <Chip tone="good">{t('season.yourClub')}</Chip>}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card title={t('season.awards')}>
          {data.awards.length === 0 ? (
            <Empty>{t('season.noAwards')}</Empty>
          ) : (
            <ul className="divide-y divide-line">
              {data.awards.map((award) => (
                <li
                  key={`${award.key}:${award.player}`}
                  className="flex flex-wrap items-center justify-between gap-2 py-2.5"
                >
                  <div className="min-w-0 flex-1">
                    <div className="text-sm text-muted">{t(award.key)}</div>
                    <div className="font-semibold text-ink">{award.player}</div>
                    <div className="text-sm text-muted">{award.club}</div>
                  </div>
                  {award.value !== undefined && (
                    <span className="font-display text-lg font-semibold tabular-nums">
                      {num(award.value, 2)}
                    </span>
                  )}
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </Page>
  );
}
