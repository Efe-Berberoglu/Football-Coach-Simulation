import { useMemo, useState } from 'react';
import type { FormEvent } from 'react';
import type { BoardObjective, Id } from '../../core/types';
import type { ClubOfficeView } from '../../worker/views';
import { act, useGame, useQuery } from '../app/game';
import { useText } from '../app/prefs';
import {
  Button, Card, Chip, DataTable, Empty, Meter, Page, Pending, Stat, TextField,
} from '../components/ui';
import type { Column, Tone } from '../components/ui';

type Finances = NonNullable<ClubOfficeView['finances']>;
type Board = NonNullable<ClubOfficeView['board']>;
type JobOffer = ClubOfficeView['jobOffers'][number];
type LedgerRow = Finances['season'][number];
type ForecastRow = Finances['forecast'][number];

const REVENUE_SOURCES = ['gate', 'tv', 'prize', 'sponsor', 'merch'] as const;

const OBJECTIVE_TONE: Record<BoardObjective['status'], Tone> = {
  pending: 'neutral',
  met: 'good',
  failed: 'bad',
};

function confidenceTone(confidence: number): Tone {
  if (confidence < 20) return 'bad';
  if (confidence < 45) return 'warn';
  return 'good';
}

function BoardCard({ board }: { board: Board }) {
  const { t, num, pct } = useText();

  return (
    <Card
      title={t('home.board')}
      aside={board.warned ? <Chip tone="bad">{t('club.warned')}</Chip> : undefined}
    >
      <div className="flex flex-col gap-4">
        <Meter
          label={t('home.boardConfidence')}
          value={board.confidence}
          max={100}
          tone={confidenceTone(board.confidence)}
          text={t('home.confidenceValue', { value: num(board.confidence) })}
        />

        <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
          <span className="text-muted">{t('club.patience')}</span>
          <Chip tone={board.patience === 'strict' ? 'warn' : board.patience === 'patient' ? 'good' : 'neutral'}>
            {t(`club.patience.${board.patience}`)}
          </Chip>
        </div>

        <section className="border-t border-line pt-3">
          <h3 className="text-sm font-semibold text-muted">{t('club.reasons')}</h3>
          {board.reasons.length === 0 ? (
            <p className="mt-2 text-sm text-muted">{t('club.noReasons')}</p>
          ) : (
            <ul className="mt-1 divide-y divide-line">
              {board.reasons.map((r) => (
                <li key={r.reason} className="flex items-center justify-between gap-3 py-2 last:pb-0">
                  <span className="min-w-0 truncate text-ink">{t(`board.reason.${r.reason}`)}</span>
                  <span
                    className={`shrink-0 font-semibold tabular-nums ${
                      r.delta > 0 ? 'text-good' : r.delta < 0 ? 'text-bad' : 'text-muted'
                    }`}
                  >
                    {r.delta > 0 ? `+${num(r.delta)}` : num(r.delta)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="border-t border-line pt-3">
          <h3 className="text-sm font-semibold text-muted">{t('home.objectives')}</h3>
          {board.objectives.length === 0 ? (
            <p className="mt-2 text-sm text-muted">{t('home.noObjectives')}</p>
          ) : (
            <ul className="mt-1 divide-y divide-line">
              {board.objectives.map((o) => (
                <li key={o.id} className="flex flex-wrap items-start justify-between gap-2 py-2.5 last:pb-0">
                  <div className="min-w-0 flex-1">
                    <div className="text-ink">{t(o.text)}</div>
                    <div className="text-sm text-muted">{t('home.objectiveWeight', { weight: pct(o.weight) })}</div>
                  </div>
                  <Chip tone={OBJECTIVE_TONE[o.status]}>{t(`club.objective.${o.status}`)}</Chip>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </Card>
  );
}

function BudgetForm({ finances, busy }: { finances: Finances; busy: boolean }) {
  const { t, money } = useText();
  const [wageInput, setWageInput] = useState(() => String(finances.wageBudget));

  const trimmed = wageInput.trim();
  const parsed = trimmed === '' ? Number.NaN : Number(trimmed);
  const rounded = Math.round(parsed);
  const isNumber = Number.isFinite(parsed);
  const previewTransfer = isNumber
    ? finances.transferBudget - (rounded - finances.wageBudget) * 52
    : finances.transferBudget;
  const inRange = isNumber
    && rounded >= finances.wageMin
    && rounded <= finances.wageCap
    && previewTransfer >= 0;
  const changed = isNumber && rounded !== finances.wageBudget;
  const canSubmit = !busy && inRange && changed;

  const submit = (e?: FormEvent) => {
    e?.preventDefault();
    if (!canSubmit) return;
    void act({ type: 'setBudgets', wageBudget: rounded });
  };

  return (
    <form onSubmit={submit} className="flex flex-col gap-2 border-t border-line pt-4">
      <h3 className="text-sm font-semibold text-muted">{t('club.budgetTitle')}</h3>
      <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
        <div className="min-w-0 flex-1">
          <TextField
            label={t('club.budgetField')}
            type="number"
            value={wageInput}
            onChange={setWageInput}
          />
        </div>
        <Button kind="primary" disabled={!canSubmit} onClick={() => submit()}>
          {t('club.budgetSave')}
        </Button>
      </div>
      <p className="text-sm text-muted">
        {t('club.budgetHint', { min: money(finances.wageMin), max: money(finances.wageCap) })}
      </p>
      <p className={`text-sm font-semibold tabular-nums ${previewTransfer < 0 ? 'text-bad' : 'text-ink'}`}>
        {t('club.budgetPreview', { amount: money(previewTransfer) })}
      </p>
    </form>
  );
}

function TicketPriceForm({ finances, busy }: { finances: Finances; busy: boolean }) {
  const { t, money } = useText();
  const [priceInput, setPriceInput] = useState(() => String(finances.ticketPrice));

  const trimmed = priceInput.trim();
  const parsed = trimmed === '' ? Number.NaN : Number(trimmed);
  const rounded = Math.round(parsed);
  const valid = Number.isFinite(parsed) && rounded >= 1 && rounded <= 500;
  const changed = valid && rounded !== finances.ticketPrice;
  const canSubmit = !busy && changed;

  const submit = (e?: FormEvent) => {
    e?.preventDefault();
    if (!canSubmit) return;
    void act({ type: 'setTicketPrice', price: rounded });
  };

  return (
    <form onSubmit={submit} className="flex flex-col gap-2 border-t border-line pt-4">
      <h3 className="text-sm font-semibold text-muted">{t('club.ticketTitle')}</h3>
      <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
        <div className="min-w-0 flex-1">
          <TextField
            label={t('club.ticketField')}
            type="number"
            value={priceInput}
            onChange={setPriceInput}
          />
        </div>
        <Button disabled={!canSubmit} onClick={() => submit()}>
          {t('club.ticketSave')}
        </Button>
      </div>
      <p className="text-sm text-muted">
        {t('club.fairPrice', { price: money(finances.fairTicketPrice) })}
      </p>
    </form>
  );
}

function MoneyCard({ clubId, finances, busy }: { clubId: Id; finances: Finances; busy: boolean }) {
  const { t, money } = useText();

  return (
    <Card title={t('club.finances')}>
      <div className="flex flex-col gap-4">
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3">
          <Stat
            label={t('club.balance')}
            value={<span className={finances.balance < 0 ? 'text-bad' : undefined}>{money(finances.balance)}</span>}
          />
          <Stat label={t('transfer.budget')} value={money(finances.transferBudget)} />
          <Stat label={t('new.colWageFull')} value={money(finances.wageBudget)} />
          <Stat
            label={t('club.wageBill')}
            value={
              <span className={finances.wageBill > finances.wageBudget ? 'text-bad' : undefined}>
                {money(finances.wageBill)}
              </span>
            }
          />
          <Stat label={t('club.wageCap')} value={money(finances.wageCap)} />
        </div>

        <BudgetForm
          key={`${clubId}:${finances.wageBudget}:${finances.transferBudget}`}
          finances={finances}
          busy={busy}
        />
        <TicketPriceForm
          key={`${clubId}:${finances.ticketPrice}`}
          finances={finances}
          busy={busy}
        />
      </div>
    </Card>
  );
}

function SeasonMoneyCard({ finances }: { finances: Finances }) {
  const { t, money } = useText();

  const columns = useMemo<Column<LedgerRow>[]>(() => [
    {
      id: 'kind',
      label: t('club.col.kind'),
      sort: (r) => t(`ledger.${r.kind}`),
      cell: (r) => t(`ledger.${r.kind}`),
    },
    {
      id: 'amount',
      label: t('club.col.amount'),
      align: 'right',
      sort: (r) => r.amount,
      cell: (r) => (
        <span
          className={`font-semibold tabular-nums ${
            r.amount > 0 ? 'text-good' : r.amount < 0 ? 'text-bad' : 'text-muted'
          }`}
        >
          {r.amount > 0 ? `+${money(r.amount)}` : money(r.amount)}
        </span>
      ),
    },
  ], [t, money]);

  const total = finances.revenue.total;
  const barWidth = (amount: number) => (total > 0 ? Math.min(100, Math.max(0, (amount / total) * 100)) : 0);

  return (
    <Card title={t('club.seasonMoney')}>
      <div className="flex flex-col gap-5">
        {finances.season.length === 0 ? (
          <Empty>{t('club.noLedger')}</Empty>
        ) : (
          <DataTable
            caption={t('club.seasonMoneyCaption')}
            columns={columns}
            rows={finances.season}
            rowKey={(r) => r.kind}
            initialSort={{ id: 'amount', descending: true }}
          />
        )}

        <section className="border-t border-line pt-4">
          <h3 className="mb-3 text-sm font-semibold text-muted">{t('club.expectedRevenue')}</h3>
          <div className="flex flex-col gap-3">
            {REVENUE_SOURCES.map((source) => {
              const amount = finances.revenue[source];
              return (
                <div key={source} className="min-w-0">
                  <div className="flex items-baseline justify-between gap-2 text-sm">
                    <span className="truncate text-muted">{t(`ledger.${source}`)}</span>
                    <span className="shrink-0 font-semibold tabular-nums text-ink">{money(amount)}</span>
                  </div>
                  <div className="mt-1 h-2 overflow-hidden rounded-full bg-line">
                    <div className="h-full rounded-full bg-accent" style={{ width: `${barWidth(amount)}%` }} />
                  </div>
                </div>
              );
            })}

            <div className="min-w-0 border-t border-line pt-2">
              <div className="flex items-baseline justify-between gap-2 text-sm">
                <span className="truncate font-semibold text-ink">{t('club.revenueTotal')}</span>
                <span className="shrink-0 font-semibold tabular-nums text-ink">{money(total)}</span>
              </div>
              <div className="mt-1 h-2 overflow-hidden rounded-full bg-line">
                <div className="h-full rounded-full bg-info" style={{ width: `${total > 0 ? 100 : 0}%` }} />
              </div>
            </div>
          </div>
        </section>
      </div>
    </Card>
  );
}

function ForecastCard({ rows }: { rows: readonly ForecastRow[] }) {
  const { t, money, season } = useText();

  const columns = useMemo<Column<ForecastRow>[]>(() => [
    {
      id: 'season',
      label: t('player.col.season'),
      cell: (r) => <span className="tabular-nums">{season(r.seasonId)}</span>,
    },
    {
      id: 'revenue',
      label: t('club.col.revenue'),
      align: 'right',
      cell: (r) => <span className="tabular-nums">{money(r.revenue)}</span>,
    },
    {
      id: 'costs',
      label: t('club.col.costs'),
      align: 'right',
      cell: (r) => <span className="tabular-nums">{money(r.costs)}</span>,
    },
    {
      id: 'balance',
      label: t('club.col.balance'),
      align: 'right',
      cell: (r) => (
        <span className={`font-semibold tabular-nums ${r.balance < 0 ? 'text-bad' : 'text-ink'}`}>
          {money(r.balance)}
        </span>
      ),
    },
  ], [t, money, season]);

  return (
    <Card title={t('club.forecast')}>
      <DataTable
        caption={t('club.forecastCaption')}
        columns={columns}
        rows={rows}
        rowKey={(r) => String(r.seasonId)}
      />
    </Card>
  );
}

function JobOffersCard({ offers, busy }: { offers: readonly JobOffer[]; busy: boolean }) {
  const { t, num, date } = useText();

  return (
    <Card title={t('club.jobOffers')}>
      <ul className="flex flex-col gap-3">
        {offers.map((offer) => (
          <li
            key={offer.clubId}
            className="flex flex-col gap-3 rounded-md border border-line bg-raised p-3 sm:flex-row sm:items-center sm:justify-between"
          >
            <div className="min-w-0">
              <div className="break-words font-semibold text-ink">{offer.name}</div>
              <div className="text-sm text-muted">
                {offer.league} · {t('club.reputation', { n: num(offer.reputation) })}
              </div>
              <div className="text-sm text-muted tabular-nums">
                {t('club.offerUntil', { date: date(offer.until) })}
              </div>
            </div>
            <Button
              kind="primary"
              disabled={busy}
              onClick={() => void act({ type: 'acceptJob', clubId: offer.clubId })}
            >
              {t('club.acceptJob')}
            </Button>
          </li>
        ))}
      </ul>
    </Card>
  );
}

export function ClubScreen() {
  const { t, num } = useText();
  const busy = useGame((s) => s.busy);
  const { data, failed } = useQuery((g) => g.clubOffice(), 'clubOffice');
  const [resignClubId, setResignClubId] = useState<Id | null>(null);

  if (data === undefined) return <Pending failed={failed} />;

  const { club, identity, finances, board, jobOffers } = data;

  if (!club || !finances || !board) {
    return (
      <Page title={t('nav.club')}>
        {jobOffers.length > 0 ? (
          <JobOffersCard offers={jobOffers} busy={busy} />
        ) : (
          <Card>
            <Empty>{t('club.noClub')}</Empty>
          </Card>
        )}
      </Page>
    );
  }

  const confirmingResign = resignClubId === club.id;

  const onResignClick = () => {
    if (!confirmingResign) {
      setResignClubId(club.id);
      return;
    }
    setResignClubId(null);
    void act({ type: 'resign' });
  };

  return (
    <Page title={t('nav.club')}>
      <Card>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="min-w-0">
            <h2 className="break-words font-display text-xl font-semibold text-ink">{club.name}</h2>
            <p className="text-sm text-muted">{t('club.reputation', { n: num(club.reputation) })}</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {identity && <Chip tone="info">{t(`board.identity.${identity}`)}</Chip>}
            <a href="#/youth" className="rounded-md border border-line px-3 py-1.5 text-sm font-semibold text-ink hover:bg-panel2">{t('nav.youth')}</a>
          </div>
        </div>
      </Card>

      <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-2">
        <BoardCard board={board} />
        <MoneyCard clubId={club.id} finances={finances} busy={busy} />
        <SeasonMoneyCard finances={finances} />
        <ForecastCard rows={finances.forecast} />
      </div>

      {jobOffers.length > 0 && <JobOffersCard offers={jobOffers} busy={busy} />}

      <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4">
        <p className="min-w-0 text-sm text-muted">{t('club.resignHint')}</p>
        <div className="flex flex-wrap items-center gap-2">
          {confirmingResign && (
            <Button disabled={busy} onClick={() => setResignClubId(null)}>
              {t('ui.cancel')}
            </Button>
          )}
          <Button kind="danger" disabled={busy} onClick={onResignClick}>
            {t(confirmingResign ? 'club.resignConfirm' : 'club.resign')}
          </Button>
        </div>
      </footer>
    </Page>
  );
}

