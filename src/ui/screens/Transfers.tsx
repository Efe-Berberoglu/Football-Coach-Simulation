import { useMemo, useState } from 'react';
import type { OfferStatus, Position } from '../../core/types';
import type { OfferView, TransferFilter, TransferHubView, TransferTarget } from '../../worker/views';
import { act, useGame, useQuery } from '../app/game';
import { useText } from '../app/prefs';
import {
  Button, Card, Chip, ClubName, DataTable, Empty, LinkTo, Page, Pending, Rating, Select, Stars, Stat, Tabs, TextField,
} from '../components/ui';
import type { Column, Tone } from '../components/ui';

type TransferTab = 'search' | 'shortlist' | 'offers' | 'listed' | 'recent';
type GroupId = NonNullable<TransferFilter['group']>;
type GroupChoice = 'all' | GroupId;
type InterestLevel = 'low' | 'medium' | 'high';
type RecentDeal = TransferHubView['recent'][number];

const GROUPS: readonly GroupId[] = ['GK', 'CB', 'LB', 'RB', 'MID', 'AM', 'ST'];

const POS_ORDER: Record<Position, number> = {
  GK: 0, CB: 1, LB: 2, RB: 3, LWB: 4, RWB: 5, DM: 6, CM: 7, AM: 8, LM: 9, RM: 10, LW: 11, RW: 12, ST: 13,
};

const TONE_TEXT: Record<Tone, string> = {
  good: 'text-good',
  warn: 'text-warn',
  bad: 'text-bad',
  info: 'text-info',
  neutral: 'text-muted',
};

const STATUS_TONE: Record<OfferStatus, Tone> = {
  accepted: 'good',
  completed: 'good',
  pending: 'warn',
  countered: 'warn',
  awaitingPlayer: 'warn',
  rejected: 'bad',
  collapsed: 'bad',
  withdrawn: 'bad',
};

function interestMeta(score: number): { level: InterestLevel; tone: Tone } {
  if (score < 30) return { level: 'low', tone: 'bad' };
  if (score < 60) return { level: 'medium', tone: 'warn' };
  return { level: 'high', tone: 'good' };
}

function parseOptionalInt(raw: string): number | undefined {
  const trimmed = raw.trim();
  if (trimmed === '') return undefined;
  const n = Number(trimmed);
  return Number.isFinite(n) && n >= 0 ? Math.trunc(n) : undefined;
}

function updateFilter<K extends keyof TransferFilter>(
  prev: TransferFilter,
  key: K,
  value: TransferFilter[K] | undefined,
): TransferFilter {
  const next: TransferFilter = { ...prev };
  if (value === undefined) delete next[key];
  else next[key] = value;
  return next;
}

function TargetTable({ rows, caption, busy }: { rows: readonly TransferTarget[]; caption: string; busy: boolean }) {
  const { t, money, num } = useText();

  const columns = useMemo<Column<TransferTarget>[]>(() => [
    {
      id: 'name',
      label: t('squad.col.name'),
      sort: (p) => p.name,
      cell: (p) => (
        <div className="flex flex-col gap-1">
          <LinkTo to="player" id={p.id} className="flex min-h-11 flex-col justify-center font-semibold text-ink">
            <span>{p.name}</span>
            <span className="text-xs font-normal text-muted sm:hidden">
              {t(`pos.${p.position}`)} · {num(p.age)} · {p.club ? p.club.shortName : t('transfer.freeAgent')}
            </span>
          </LinkTo>
          {p.preContract && (
            <div>
              <Chip tone="info">{t('transfer.preContract')}</Chip>
            </div>
          )}
        </div>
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
      id: 'club',
      label: t('player.col.club'),
      from: 'sm',
      sort: (p) => p.club?.name ?? '',
      cell: (p) => (
        p.club ? <ClubName club={p.club} size={18} short /> : <span className="text-muted">{t('transfer.freeAgent')}</span>
      ),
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
      id: 'asking',
      label: t('transfer.col.asking'),
      title: t('transfer.col.asking.full'),
      align: 'right',
      sort: (p) => p.asking,
      cell: (p) => money(p.asking),
    },
    {
      id: 'interest',
      label: t('transfer.col.interest'),
      align: 'right',
      from: 'md',
      sort: (p) => p.interest,
      cell: (p) => {
        const { level, tone } = interestMeta(p.interest);
        return (
          <span className={`font-semibold tabular-nums ${TONE_TEXT[tone]}`}>
            {t('transfer.interestValue', { score: num(p.interest), label: t(`transfer.interest.${level}`) })}
          </span>
        );
      },
    },
    {
      id: 'shortlist',
      label: t('transfer.col.shortlist'),
      align: 'right',
      cell: (p) => (
        <Button
          kind={p.shortlisted ? 'primary' : 'secondary'}
          pressed={p.shortlisted}
          disabled={busy}
          onClick={() => void act({ type: 'shortlist', playerId: p.id, on: !p.shortlisted })}
        >
          {t(p.shortlisted ? 'transfer.shortlisted' : 'transfer.shortlistAdd')}
        </Button>
      ),
    },
  ], [t, money, num, busy]);

  return (
    <DataTable
      caption={caption}
      columns={columns}
      rows={rows}
      rowKey={(p) => p.id}
      initialSort={{ id: 'overall', descending: true }}
    />
  );
}

function SearchCard({
  filter,
  onChange,
  scouts,
  busy,
}: {
  filter: TransferFilter;
  onChange: (updater: (prev: TransferFilter) => TransferFilter) => void;
  scouts: TransferHubView['scouts'];
  busy: boolean;
}) {
  const { t, num, date } = useText();
  const search = useQuery((g) => g.transferSearch(filter), JSON.stringify(filter));

  const groupOptions = useMemo<{ value: GroupChoice; label: string }[]>(() => [
    { value: 'all', label: t('ui.all') },
    ...GROUPS.map((g) => ({ value: g, label: t(`transfer.group.${g}`) })),
  ], [t]);

  return (
    <Card title={t('transfer.tab.search')}>
      <div className="mb-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="sm:col-span-2">
          <TextField
            label={t('transfer.filter.name')}
            value={filter.text ?? ''}
            onChange={(v) => onChange((f) => updateFilter(f, 'text', v.trim() === '' ? undefined : v))}
          />
        </div>
        <Select
          label={t('transfer.filter.group')}
          value={filter.group ?? 'all'}
          onChange={(v) => onChange((f) => updateFilter(f, 'group', v === 'all' ? undefined : v))}
          options={groupOptions}
        />
        <label className="flex min-h-11 cursor-pointer items-center gap-2 self-end rounded-md border border-line bg-raised px-3 text-ink">
          <input
            type="checkbox"
            checked={Boolean(filter.freeOnly)}
            onChange={(e) => onChange((f) => updateFilter(f, 'freeOnly', e.target.checked ? true : undefined))}
            className="h-5 w-5 accent-accent"
          />
          <span className="text-sm">{t('transfer.filter.freeOnly')}</span>
        </label>
        <TextField
          label={t('transfer.filter.minAge')}
          type="number"
          value={filter.minAge !== undefined ? String(filter.minAge) : ''}
          onChange={(v) => onChange((f) => updateFilter(f, 'minAge', parseOptionalInt(v)))}
        />
        <TextField
          label={t('transfer.filter.maxAge')}
          type="number"
          value={filter.maxAge !== undefined ? String(filter.maxAge) : ''}
          onChange={(v) => onChange((f) => updateFilter(f, 'maxAge', parseOptionalInt(v)))}
        />
        <TextField
          label={t('transfer.filter.minOverall')}
          type="number"
          value={filter.minOverall !== undefined ? String(filter.minOverall) : ''}
          onChange={(v) => onChange((f) => updateFilter(f, 'minOverall', parseOptionalInt(v)))}
        />
        <TextField
          label={t('transfer.filter.maxValue')}
          type="number"
          value={filter.maxValue !== undefined ? String(filter.maxValue) : ''}
          onChange={(v) => onChange((f) => updateFilter(f, 'maxValue', parseOptionalInt(v)))}
        />
      </div>

      {search.data === undefined ? (
        <Pending failed={search.failed} />
      ) : search.data.length === 0 ? (
        <Empty>{t('transfer.searchEmpty')}</Empty>
      ) : (
        <>
          <TargetTable rows={search.data} caption={t('transfer.searchCaption')} busy={busy} />
          <p className="mt-3 text-sm text-muted">{t('transfer.searchLimit')}</p>
        </>
      )}

      <footer className="mt-4 border-t border-line pt-4">
        <h3 className="mb-2 text-base font-semibold">{t('transfer.scoutsTitle')}</h3>
        {scouts.length === 0 ? (
          <p className="text-sm text-muted">{t('transfer.noScouts')}</p>
        ) : (
          <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {scouts.map((s) => (
              <li
                key={s.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-line bg-raised px-3 py-2"
              >
                <div className="min-w-0">
                  <div className="truncate font-semibold">{s.name}</div>
                  <div className="text-sm text-muted">{t('transfer.scoutAbility', { n: num(s.ability) })}</div>
                </div>
                <Chip tone={s.busyUntil !== undefined ? 'warn' : 'good'}>
                  {s.busyUntil !== undefined ? t('transfer.scoutBusy', { date: date(s.busyUntil) }) : t('transfer.scoutFree')}
                </Chip>
              </li>
            ))}
          </ul>
        )}
      </footer>
    </Card>
  );
}

function IncomingOfferItem({ offer, busy }: { offer: OfferView; busy: boolean }) {
  const { t, money, num, date } = useText();
  const [counterInput, setCounterInput] = useState(() => String(Math.max(offer.fee + 1, Math.round(offer.fee * 1.15))));

  const parsedCounter = Number(counterInput);
  const validCounter = Number.isFinite(parsedCounter) && parsedCounter > offer.fee;

  return (
    <li className="rounded-md border border-line bg-raised p-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <LinkTo to="player" id={offer.playerId} className="inline-flex min-h-11 items-center font-semibold text-ink">
            {offer.player.name}
          </LinkTo>
          <div className="text-sm text-muted">
            {t(`pos.${offer.player.position}`)} · {num(offer.player.overall)}
          </div>
        </div>
        <Chip tone={STATUS_TONE[offer.status]}>{t(`transfer.status.${offer.status}`)}</Chip>
      </div>

      <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-sm">
        <div>
          {offer.club ? <ClubName club={offer.club} size={18} short /> : <span className="text-muted">{t('transfer.freeAgent')}</span>}
        </div>
        <div className="font-semibold tabular-nums">{money(offer.fee)}</div>
      </div>

      <p className="mt-1 text-sm text-muted">{t('transfer.expires', { date: date(offer.expires) })}</p>
      {offer.reason && <p className="mt-1 text-sm text-muted">{t(offer.reason.key, offer.reason.params)}</p>}

      {offer.status === 'pending' && (
        <div className="mt-3 flex flex-col gap-3 border-t border-line pt-3">
          <div className="flex flex-wrap gap-2">
            <Button
              kind="primary"
              disabled={busy}
              onClick={() => void act({ type: 'respondToOffer', offerId: offer.id, response: 'accept' })}
            >
              {t('transfer.accept')}
            </Button>
            <Button
              kind="danger"
              disabled={busy}
              onClick={() => void act({ type: 'respondToOffer', offerId: offer.id, response: 'reject' })}
            >
              {t('transfer.reject')}
            </Button>
          </div>
          <div className="flex flex-wrap items-end gap-2">
            <div className="min-w-0 flex-1">
              <TextField label={t('transfer.counterFee')} type="number" value={counterInput} onChange={setCounterInput} />
            </div>
            <Button
              disabled={busy || !validCounter}
              onClick={() =>
                void act({
                  type: 'respondToOffer',
                  offerId: offer.id,
                  response: 'counter',
                  counterFee: Math.round(parsedCounter),
                })
              }
            >
              {t('transfer.counter')}
            </Button>
          </div>
        </div>
      )}
    </li>
  );
}

function OutgoingOfferItem({ offer }: { offer: OfferView }) {
  const { t, plural, money, num } = useText();
  const paymentTerms = offer.installments > 1
    ? t('transfer.installments', { n: offer.installments })
    : t('transfer.upfront');

  return (
    <li className="rounded-md border border-line bg-raised p-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <LinkTo to="player" id={offer.playerId} className="inline-flex min-h-11 items-center font-semibold text-ink">
            {offer.player.name}
          </LinkTo>
          <div className="text-sm text-muted">
            {t(`pos.${offer.player.position}`)} · {num(offer.player.overall)}
          </div>
        </div>
        <div className="flex flex-wrap gap-1">
          {offer.preContract && <Chip tone="info">{t('transfer.preContract')}</Chip>}
          <Chip tone={STATUS_TONE[offer.status]}>{t(`transfer.status.${offer.status}`)}</Chip>
        </div>
      </div>

      <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-sm">
        <div>
          {offer.club ? <ClubName club={offer.club} size={18} short /> : <span className="text-muted">{t('transfer.freeAgent')}</span>}
        </div>
        <div className="tabular-nums">
          <span className="font-semibold">{money(offer.fee)}</span>
          {offer.fee > 0 && <span className="text-muted"> · {paymentTerms}</span>}
        </div>
      </div>

      {offer.counterFee !== undefined && (
        <p className="mt-1 text-sm font-semibold text-warn">
          {t('transfer.counterValue', { fee: money(offer.counterFee) })}
        </p>
      )}
      {offer.contract && (
        <p className="mt-1 text-sm text-muted">
          {t('transfer.contractTerms', {
            wage: money(offer.contract.wage),
            years: plural('unit.years', offer.contract.years),
          })}
        </p>
      )}
      {offer.reason && <p className="mt-1 text-sm text-muted">{t(offer.reason.key, offer.reason.params)}</p>}
    </li>
  );
}

function OffersCard({ incoming, outgoing, busy }: { incoming: readonly OfferView[]; outgoing: readonly OfferView[]; busy: boolean }) {
  const { t } = useText();
  return (
    <Card title={t('transfer.tab.offers')}>
      <div className="grid gap-6 lg:grid-cols-2">
        <section>
          <h3 className="mb-3 text-base font-semibold">{t('transfer.offersIncoming')}</h3>
          {incoming.length === 0 ? (
            <Empty>{t('transfer.incomingEmpty')}</Empty>
          ) : (
            <ul className="flex flex-col gap-3">
              {incoming.map((o) => <IncomingOfferItem key={o.id} offer={o} busy={busy} />)}
            </ul>
          )}
        </section>

        <section>
          <h3 className="mb-3 text-base font-semibold">{t('transfer.offersOutgoing')}</h3>
          {outgoing.length === 0 ? (
            <Empty>{t('transfer.outgoingEmpty')}</Empty>
          ) : (
            <ul className="flex flex-col gap-3">
              {outgoing.map((o) => <OutgoingOfferItem key={o.id} offer={o} />)}
            </ul>
          )}
        </section>
      </div>
    </Card>
  );
}

function ListedCard({ rows, busy }: { rows: readonly TransferTarget[]; busy: boolean }) {
  const { t, money } = useText();

  const columns = useMemo<Column<TransferTarget>[]>(() => [
    {
      id: 'name',
      label: t('squad.col.name'),
      sort: (p) => p.name,
      cell: (p) => (
        <LinkTo to="player" id={p.id} className="flex min-h-11 flex-col justify-center font-semibold text-ink">
          <span>{p.name}</span>
          <span className="text-xs font-normal text-muted">{t(`pos.${p.position}`)}</span>
        </LinkTo>
      ),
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
      id: 'asking',
      label: t('transfer.col.asking'),
      title: t('transfer.col.asking.full'),
      align: 'right',
      sort: (p) => p.asking,
      cell: (p) => money(p.asking),
    },
    {
      id: 'action',
      label: t('transfer.col.action'),
      align: 'right',
      cell: (p) => (
        <Button
          disabled={busy}
          onClick={() => void act({ type: 'listPlayer', playerId: p.id, kind: 'none' })}
        >
          {t('transfer.unlist')}
        </Button>
      ),
    },
  ], [t, money, busy]);

  return (
    <Card title={t('transfer.tab.listed')}>
      <p className="mb-4 text-sm text-muted">{t('transfer.listHint')}</p>
      {rows.length === 0 ? (
        <Empty>{t('transfer.listedEmpty')}</Empty>
      ) : (
        <DataTable
          caption={t('transfer.listedCaption')}
          columns={columns}
          rows={rows}
          rowKey={(p) => p.id}
          initialSort={{ id: 'overall', descending: true }}
        />
      )}
    </Card>
  );
}

function RecentCard({ rows }: { rows: readonly RecentDeal[] }) {
  const { t, money, date } = useText();

  const columns = useMemo<Column<RecentDeal>[]>(() => [
    {
      id: 'date',
      label: t('transfer.col.date'),
      from: 'sm',
      sort: (r) => r.date,
      cell: (r) => date(r.date),
    },
    {
      id: 'player',
      label: t('squad.col.name'),
      sort: (r) => r.player,
      cell: (r) => (
        <LinkTo to="player" id={r.playerId} className="flex min-h-11 flex-col justify-center font-semibold text-ink">
          <span>{r.player}</span>
          <span className="text-xs font-normal text-muted sm:hidden">{date(r.date)}</span>
        </LinkTo>
      ),
    },
    {
      id: 'clubs',
      label: t('transfer.col.clubs'),
      cell: (r) => (
        <div className="flex flex-wrap items-center gap-1.5">
          {r.from ? <ClubName club={r.from} size={18} short /> : <span className="text-muted">{t('transfer.freeAgent')}</span>}
          <span aria-hidden="true" className="text-muted">→</span>
          <ClubName club={r.to} size={18} short />
        </div>
      ),
    },
    {
      id: 'fee',
      label: t('transfer.col.fee'),
      align: 'right',
      sort: (r) => r.fee,
      cell: (r) => money(r.fee),
    },
  ], [t, money, date]);

  return (
    <Card title={t('transfer.tab.recent')}>
      {rows.length === 0 ? (
        <Empty>{t('transfer.recentEmpty')}</Empty>
      ) : (
        <DataTable
          caption={t('transfer.recentCaption')}
          columns={columns}
          rows={rows}
          rowKey={(r) => `${r.date}-${r.playerId}-${r.to.id}`}
        />
      )}
    </Card>
  );
}

export function Transfers() {
  const { t, money, num } = useText();
  const busy = useGame((s) => s.busy);
  const [tab, setTab] = useState<TransferTab>('search');
  const [filter, setFilter] = useState<TransferFilter>({});
  const hub = useQuery((g) => g.transferHub(), 'hub');

  if (!hub.data) return <Pending failed={hub.failed} />;

  const { window: win, budget, wageRoom, shortlist, incoming, outgoing, listed, recent, scouts } = hub.data;
  const windowKey = win === 'summer' ? 'transfer.window.summer' : win === 'winter' ? 'transfer.window.winter' : 'transfer.window.closed';
  const pendingIncoming = incoming.filter((o) => o.status === 'pending').length;

  return (
    <Page title={t('nav.transfers')}>
      <Card>
        <div className="grid gap-4 sm:grid-cols-3">
          <Stat
            label={t('transfer.window')}
            value={<Chip tone={win ? 'good' : 'neutral'}>{t(windowKey)}</Chip>}
          />
          <Stat label={t('transfer.budget')} value={money(budget)} />
          <Stat
            label={t('transfer.wageRoom')}
            value={<span className={wageRoom < 0 ? 'text-bad' : undefined}>{money(wageRoom)}</span>}
          />
        </div>
      </Card>

      <Tabs
        label={t('transfer.tabs')}
        value={tab}
        onChange={setTab}
        options={[
          { value: 'search', label: t('transfer.tab.search') },
          {
            value: 'shortlist',
            label: `${t('transfer.tab.shortlist')}${shortlist.length > 0 ? ` (${num(shortlist.length)})` : ''}`,
          },
          {
            value: 'offers',
            label: `${t('transfer.tab.offers')}${pendingIncoming > 0 ? ` (${num(pendingIncoming)})` : ''}`,
          },
          {
            value: 'listed',
            label: `${t('transfer.tab.listed')}${listed.length > 0 ? ` (${num(listed.length)})` : ''}`,
          },
          { value: 'recent', label: t('transfer.tab.recent') },
        ]}
      />

      {tab === 'search' && (
        <SearchCard filter={filter} onChange={setFilter} scouts={scouts} busy={busy} />
      )}

      {tab === 'shortlist' && (
        <Card title={t('transfer.tab.shortlist')}>
          {shortlist.length === 0 ? (
            <Empty>{t('transfer.shortlistEmpty')}</Empty>
          ) : (
            <TargetTable rows={shortlist} caption={t('transfer.shortlistCaption')} busy={busy} />
          )}
        </Card>
      )}

      {tab === 'offers' && <OffersCard incoming={incoming} outgoing={outgoing} busy={busy} />}

      {tab === 'listed' && <ListedCard rows={listed} busy={busy} />}

      {tab === 'recent' && <RecentCard rows={recent} />}
    </Page>
  );
}

