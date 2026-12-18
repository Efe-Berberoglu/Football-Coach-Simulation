import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import type { ContractOffer, OfferStatus, SquadRole } from '../../core/types';
import { act, api, notify, useGame, useQuery } from '../app/game';
import { useText } from '../app/prefs';
import { Button, Card, Chip, Meter, Pending, Select, Stat, TextField } from './ui';
import type { Tone } from './ui';

const SQUAD_ROLES: readonly SquadRole[] = ['star', 'important', 'rotation', 'backup', 'prospect'];
const CONTRACT_YEARS = ['1', '2', '3', '4', '5'] as const;
type YearOption = (typeof CONTRACT_YEARS)[number];
const INSTALLMENTS = ['1', '2', '3', '4'] as const;
type InstallmentOption = (typeof INSTALLMENTS)[number];

const STATUS_TONE: Record<OfferStatus, Tone> = {
  pending: 'info',
  countered: 'warn',
  accepted: 'good',
  rejected: 'bad',
  withdrawn: 'neutral',
  awaitingPlayer: 'warn',
  completed: 'good',
  collapsed: 'bad',
};

type PatienceTone = 'good' | 'warn' | 'bad';

const PATIENCE_FILL: Record<PatienceTone, string> = {
  good: 'bg-good',
  warn: 'bg-warn',
  bad: 'bg-bad',
};

const PATIENCE_TEXT: Record<PatienceTone, string> = {
  good: 'text-good',
  warn: 'text-warn',
  bad: 'text-bad',
};

function toYearOption(n: number): YearOption {
  const clamped = Math.min(5, Math.max(1, Math.round(n)));
  return CONTRACT_YEARS[clamped - 1] ?? '3';
}

function parseOptionalPositive(raw: string): number | undefined {
  const trimmed = raw.trim();
  if (trimmed === '') return undefined;
  const n = Number(trimmed);
  return Number.isFinite(n) && n > 0 ? Math.round(n) : undefined;
}

function isOptionalValid(raw: string): boolean {
  const trimmed = raw.trim();
  if (trimmed === '') return true;
  const n = Number(trimmed);
  return Number.isFinite(n) && n >= 0;
}

function parseOptionalPercent(raw: string, max: number): number | undefined {
  const trimmed = raw.trim();
  if (trimmed === '') return undefined;
  const n = Number(trimmed);
  return Number.isInteger(n) && n > 0 && n <= max ? n : undefined;
}

function isOptionalPercentValid(raw: string, max: number): boolean {
  const trimmed = raw.trim();
  if (trimmed === '') return true;
  const n = Number(trimmed);
  return Number.isInteger(n) && n >= 0 && n <= max;
}

function patienceTone(left: number, max: number): PatienceTone {
  if (left <= 1) return 'bad';
  if (left < max && left / max < 0.75) return 'warn';
  return 'good';
}

function PatienceMeter({ used, max }: { used: number; max: number }) {
  const { t } = useText();
  const safeMax = Math.max(0, Math.round(max));
  if (safeMax === 0) return null;

  const left = Math.max(0, safeMax - used);
  const tone = patienceTone(left, safeMax);
  const label = t('transfer.talksLeft', { left, max: safeMax });

  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-center justify-between gap-2 text-sm">
        <span className={`font-semibold tabular-nums ${PATIENCE_TEXT[tone]}`}>{label}</span>
      </div>
      <div
        role="meter"
        aria-label={label}
        aria-valuenow={left}
        aria-valuemin={0}
        aria-valuemax={safeMax}
        className="flex gap-1.5"
      >
        {Array.from({ length: safeMax }, (_, i) => (
          <span
            key={i}
            className={`h-2 flex-1 rounded-full ${i < left ? PATIENCE_FILL[tone] : 'bg-line'}`}
          />
        ))}
      </div>
      {left === 1 && (
        <p className="text-sm font-semibold text-warn">{t('transfer.lastOfferWarn')}</p>
      )}
    </div>
  );
}

function OwnTransferPanel({ playerId }: { playerId: string }) {
  const { t } = useText();
  const busy = useGame((s) => s.busy);
  const { data: hub, failed } = useQuery((g) => g.transferHub(), 'hub');
  const entry = hub?.listed.find((p) => p.id === playerId);
  const listedAsking = entry?.asking;
  const [price, setPrice] = useState('');

  useEffect(() => {
    setPrice(listedAsking !== undefined ? String(listedAsking) : '');
  }, [playerId, listedAsking]);

  if (!hub) return <Pending failed={failed} />;

  const trimmed = price.trim();
  const parsed = trimmed === '' ? undefined : Number(trimmed);
  const validPrice = parsed === undefined || (Number.isFinite(parsed) && parsed >= 0);

  const list = async (e?: FormEvent) => {
    e?.preventDefault();
    if (!validPrice) return;
    await act({
      type: 'listPlayer',
      playerId,
      kind: 'transfer',
      ...(parsed !== undefined ? { askingPrice: Math.round(parsed) } : {}),
    });
  };

  const unlist = async () => {
    await act({ type: 'listPlayer', playerId, kind: 'none' });
  };

  return (
    <Card
      title={t('transfer.sellTitle')}
      aside={entry ? <Chip tone="info">{t('transfer.listed')}</Chip> : undefined}
    >
      <form onSubmit={(e) => void list(e)} className="flex flex-col gap-3">
        <div className="flex flex-wrap items-end gap-3">
          <div className="min-w-0 flex-1 basis-44 sm:max-w-xs">
            <TextField
              label={t('transfer.askingPrice')}
              type="number"
              value={price}
              onChange={setPrice}
            />
          </div>
          {entry ? (
            <>
              <Button kind="primary" disabled={busy || !validPrice} onClick={() => void list()}>
                {t('transfer.updatePrice')}
              </Button>
              <Button kind="secondary" disabled={busy} onClick={() => void unlist()}>
                {t('transfer.unlist')}
              </Button>
            </>
          ) : (
            <Button kind="primary" disabled={busy || !validPrice} onClick={() => void list()}>
              {t('transfer.list')}
            </Button>
          )}
        </div>
        <p className="text-sm text-muted">{t('transfer.sellHint')}</p>
      </form>
    </Card>
  );
}

function OtherTransferPanel({ playerId }: { playerId: string }) {
  const { t, plural, money, num } = useText();
  const busy = useGame((s) => s.busy);
  const { data, failed } = useQuery((g) => g.transferTalk(playerId), 'talk:' + playerId);
  const hub = useQuery((g) => g.transferHub(), 'hub');

  const [scoutId, setScoutId] = useState('');
  const [fee, setFee] = useState('');
  const [installments, setInstallments] = useState<InstallmentOption>('1');
  const [sellOn, setSellOn] = useState('');
  const [role, setRole] = useState<SquadRole>('rotation');
  const [wage, setWage] = useState('');
  const [years, setYears] = useState<YearOption>('3');
  const [signingBonus, setSigningBonus] = useState('');
  const [releaseClause, setReleaseClause] = useState('');
  const [goalBonus, setGoalBonus] = useState('');
  const [offerRevision, setOfferRevision] = useState(0);

  const targetId = data?.target.id;
  const asking = data?.target.asking;
  const naturalRole = data?.naturalRole;
  const naturalDemand = data && naturalRole ? data.demands[naturalRole] : undefined;
  const awaiting = data?.offer?.status === 'awaitingPlayer' ? data.offer.contract : undefined;
  const awaitingRole = awaiting?.role;
  const awaitingWage = awaiting?.wage;
  const awaitingYears = awaiting?.years;
  const awaitingReason = data?.offer?.status === 'awaitingPlayer' ? data.offer.reason?.key : undefined;

  useEffect(() => {
    if (asking !== undefined) setFee(String(asking));
  }, [targetId, asking]);

  useEffect(() => {
    if (!targetId || !naturalRole || naturalDemand === undefined) return;
    setInstallments('1');
    setSellOn('');
    setRole(naturalRole);
    setWage(String(naturalDemand));
    setYears('3');
    setSigningBonus('');
    setReleaseClause('');
    setGoalBonus('');
  }, [targetId, naturalRole, naturalDemand]);

  useEffect(() => {
    if (awaitingRole === undefined || awaitingWage === undefined || awaitingYears === undefined) return;
    setRole(awaitingRole);
    setWage(String(awaitingWage));
    setYears(toYearOption(awaitingYears));
  }, [targetId, awaitingRole, awaitingWage, awaitingYears, awaitingReason, offerRevision]);

  if (data === undefined) return <Pending failed={failed} />;
  if (data === null) return null;

  const {
    target,
    interest,
    minInterest,
    demands,
    canBid,
    canTalk,
    isFree,
    offer,
    maxRounds,
    maxSellOn,
    expectedGoals,
  } = data;
  const freeScouts = (hub.data?.scouts ?? []).filter((s) => s.busyUntil === undefined);
  const selectedScout = freeScouts.some((s) => s.id === scoutId) ? scoutId : (freeScouts[0]?.id ?? '');
  const interestTone: Tone = interest.score < minInterest ? 'bad' : interest.score >= 60 ? 'good' : 'warn';

  const parsedFee = fee.trim() === '' ? NaN : Number(fee);
  const validFee = Number.isFinite(parsedFee) && parsedFee >= 0;
  const validSellOn = isOptionalPercentValid(sellOn, maxSellOn);
  const validBid = validFee && validSellOn;

  const parsedWage = wage.trim() === '' ? NaN : Number(wage);
  const validContract =
    Number.isFinite(parsedWage) &&
    parsedWage > 0 &&
    isOptionalValid(signingBonus) &&
    isOptionalValid(releaseClause) &&
    isOptionalValid(goalBonus);

  const parsedGoalBonus = parseOptionalPositive(goalBonus) ?? 0;
  const expectedGoalBonusCost = parsedGoalBonus * expectedGoals;

  const clubRoundsUsed = offer && !offer.contract ? offer.round : 0;
  const playerRoundsUsed = offer?.contract ? offer.round : 0;

  const changeRole = (nextRole: SquadRole) => {
    setRole(nextRole);
    setWage(String(demands[nextRole]));
  };

  const submitBid = async (e?: FormEvent) => {
    e?.preventDefault();
    if (!validBid) return;
    const sellOnPct = parseOptionalPercent(sellOn, maxSellOn);
    await act({
      type: 'makeOffer',
      playerId,
      fee: Math.round(parsedFee),
      installments: Number(installments),
      ...(sellOnPct !== undefined ? { sellOnPct } : {}),
    });
  };

  const submitCounter = async (counterFee: number) => {
    await act({ type: 'makeOffer', playerId, fee: counterFee, installments: 1 });
  };

  const submitContract = async (e?: FormEvent) => {
    e?.preventDefault();
    if (!validContract) return;
    const bonus = parseOptionalPositive(signingBonus);
    const clause = parseOptionalPositive(releaseClause);
    const goal = parseOptionalPositive(goalBonus);
    const terms: ContractOffer = {
      wage: Math.round(parsedWage),
      years: Number(years),
      role,
      ...(bonus !== undefined ? { signingBonus: bonus } : {}),
      ...(clause !== undefined ? { releaseClause: clause } : {}),
      ...(goal !== undefined ? { goalBonus: goal } : {}),
    };
    const ok = await act({ type: 'offerContract', playerId, terms });
    if (!ok) return;
    setOfferRevision((n) => n + 1);
    const after = await api().transferTalk(playerId);
    if (after === null) notify({ key: 'transfer.signedToast', params: { player: data.target.name } });
    else if (after.offer?.preContract && after.offer.status === 'accepted') {
      notify({ key: 'transfer.preContractToast', params: { player: data.target.name } });
    }
  };

  const counterFee = offer?.status === 'countered' ? offer.counterFee : undefined;
  const awaitingContractReason =
    canTalk && offer?.status === 'awaitingPlayer' && offer.contract ? offer.reason : undefined;
  const showWindowClosed = !canBid && !isFree && !canTalk;
  const showForms = canBid || showWindowClosed || canTalk;
  const twoColumns = canBid && canTalk;

  return (
    <Card
      title={t('transfer.title')}
      aside={target.preContract ? <Chip tone="info">{t('transfer.preContract')}</Chip> : undefined}
    >
      <div className="flex flex-col gap-4">
        <div className={`grid grid-cols-2 gap-3 ${isFree ? '' : 'sm:grid-cols-3'}`}>
          <Stat label={t('player.value')} value={money(target.value)} />
          <Stat
            label={t('transfer.askingPrice')}
            value={isFree ? t('transfer.freeAgent') : money(target.asking)}
          />
          {!isFree && <Stat label={t('transfer.budget')} value={money(data.budget)} />}
        </div>

        <div className="border-t border-line pt-4">
          <Meter
            label={t('transfer.interestLabel')}
            value={interest.score}
            max={100}
            tone={interestTone}
          />
          {interest.factors.length > 0 && (
            <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm">
              {interest.factors.map((f) => (
                <li key={f.key} className="tabular-nums">
                  <span className="text-muted">{t(`transfer.factor.${f.key}`)}: </span>
                  <span className={f.value > 0 ? 'font-semibold text-good' : 'font-semibold text-bad'}>
                    {f.value > 0 ? `+${num(f.value)}` : num(f.value)}
                  </span>
                </li>
              ))}
            </ul>
          )}
          {interest.score < minInterest && (
            <p className="mt-2 text-sm font-semibold text-warn">{t('transfer.wontTalk')}</p>
          )}
        </div>

        <div className="flex flex-wrap items-end gap-3 border-t border-line pt-4">
          <Button
            kind="secondary"
            pressed={target.shortlisted}
            disabled={busy}
            onClick={() => void act({ type: 'shortlist', playerId, on: !target.shortlisted })}
          >
            {t(target.shortlisted ? 'transfer.shortlisted' : 'transfer.shortlist')}
          </Button>
          {target.scouted === 'yes' ? (
            <span className="self-center">
              <Chip tone="good">{t('transfer.scouted')}</Chip>
            </span>
          ) : target.scouted === 'pending' ? (
            <span className="self-center">
              <Chip tone="info">{t('transfer.scouting')}</Chip>
            </span>
          ) : freeScouts.length > 0 ? (
            <>
              <div className="min-w-0 flex-1 basis-40 sm:max-w-xs">
                <Select
                  label={t('transfer.scout')}
                  value={selectedScout}
                  onChange={setScoutId}
                  options={freeScouts.map((s) => ({
                    value: s.id,
                    label: t('transfer.scoutOption', { name: s.name, ability: s.ability }),
                  }))}
                />
              </div>
              <Button
                kind="secondary"
                disabled={busy || !selectedScout}
                onClick={() =>
                  void act({
                    type: 'assignScout',
                    staffId: selectedScout,
                    assignment: { kind: 'player', targetId: playerId, until: 0 },
                  })
                }
              >
                {t('transfer.assignScout')}
              </Button>
            </>
          ) : hub.data !== undefined ? (
            <span className="self-center text-sm text-muted">{t('transfer.noFreeScouts')}</span>
          ) : null}
        </div>

        {offer && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-line bg-raised p-3">
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <Chip tone={STATUS_TONE[offer.status]}>{t(`transfer.status.${offer.status}`)}</Chip>
                {offer.fee > 0 && (
                  <span className="text-sm font-semibold tabular-nums">{money(offer.fee)}</span>
                )}
                {offer.installments > 1 && (
                  <span className="text-sm text-muted">
                    {t('transfer.installments', { n: offer.installments })}
                  </span>
                )}
                {offer.sellOnPct !== undefined && offer.sellOnPct > 0 && (
                  <span className="text-sm text-muted">
                    {t('transfer.sellOnBadge', { pct: offer.sellOnPct })}
                  </span>
                )}
                {offer.preContract && <Chip tone="info">{t('transfer.preContract')}</Chip>}
              </div>
              {offer.reason && !awaitingContractReason && (
                <p className="mt-1.5 text-sm">{t(offer.reason.key, offer.reason.params)}</p>
              )}
            </div>
            {counterFee !== undefined && (
              <Button kind="primary" disabled={busy} onClick={() => void submitCounter(counterFee)}>
                {t('transfer.offerCounter', { fee: money(counterFee) })}
              </Button>
            )}
          </div>
        )}

        {showForms && (
          <div
            className={`grid gap-4 border-t border-line pt-4 ${twoColumns ? 'lg:grid-cols-2' : ''}`}
          >
            {canBid && (
              <form onSubmit={(e) => void submitBid(e)} className="flex min-w-0 flex-col gap-3">
                <h3 className="text-base font-semibold">{t('transfer.bidTitle')}</h3>
                <PatienceMeter used={clubRoundsUsed} max={maxRounds} />
                <div className={`grid gap-3 sm:grid-cols-2 ${twoColumns ? '' : 'lg:grid-cols-3'}`}>
                  <TextField label={t('transfer.fee')} type="number" value={fee} onChange={setFee} />
                  <Select
                    label={t('transfer.installmentsLabel')}
                    value={installments}
                    onChange={setInstallments}
                    options={INSTALLMENTS.map((n) => ({
                      value: n,
                      label: t('transfer.installments', { n: Number(n) }),
                    }))}
                  />
                  <div className="min-w-0">
                    <TextField
                      label={t('transfer.sellOn', { max: maxSellOn })}
                      type="number"
                      value={sellOn}
                      onChange={setSellOn}
                    />
                    <p className={`mt-1 text-sm ${validSellOn ? 'text-muted' : 'text-bad'}`}>
                      {t('transfer.sellOnHint')}
                    </p>
                  </div>
                </div>
                <div>
                  <Button kind="primary" disabled={busy || !validBid} onClick={() => void submitBid()}>
                    {t('transfer.makeOffer')}
                  </Button>
                </div>
              </form>
            )}

            {showWindowClosed && (
              <p className="text-sm text-muted">{t('transfer.windowClosedHint')}</p>
            )}

            {canTalk && (
              <form
                onSubmit={(e) => void submitContract(e)}
                className="flex min-w-0 flex-col gap-3"
              >
                <h3 className="text-base font-semibold">{t('transfer.contractTitle')}</h3>
                <PatienceMeter used={playerRoundsUsed} max={maxRounds} />
                {awaitingContractReason && (
                  <p className="text-sm font-semibold text-warn">
                    {t(awaitingContractReason.key, awaitingContractReason.params)}
                  </p>
                )}
                <p className="flex flex-wrap gap-x-3 gap-y-1 text-sm text-muted">
                  <span>{t('transfer.demand', { wage: money(demands[role]) })}</span>
                  <span>
                    {t('transfer.naturalRole', { role: t(`squadRole.${data.naturalRole}`) })}
                  </span>
                  <span className={data.wageRoom < 0 ? 'text-bad' : undefined}>
                    {t('transfer.wageRoomLeft', { wage: money(data.wageRoom) })}
                  </span>
                </p>
                <div
                  className={`grid gap-3 sm:grid-cols-2 ${twoColumns ? '' : 'lg:grid-cols-3'}`}
                >
                  <Select
                    label={t('player.renewRole')}
                    value={role}
                    onChange={changeRole}
                    options={SQUAD_ROLES.map((r) => ({ value: r, label: t(`squadRole.${r}`) }))}
                  />
                  <TextField
                    label={t('player.renewWage')}
                    type="number"
                    value={wage}
                    onChange={setWage}
                  />
                  <Select
                    label={t('player.renewYears')}
                    value={years}
                    onChange={setYears}
                    options={CONTRACT_YEARS.map((y) => ({
                      value: y,
                      label: plural('unit.years', Number(y)),
                    }))}
                  />
                  <TextField
                    label={t('transfer.signingBonus')}
                    type="number"
                    value={signingBonus}
                    onChange={setSigningBonus}
                  />
                  <TextField
                    label={t('transfer.releaseClause')}
                    type="number"
                    value={releaseClause}
                    onChange={setReleaseClause}
                  />
                  <div className="min-w-0">
                    <TextField
                      label={t('transfer.goalBonus')}
                      type="number"
                      value={goalBonus}
                      onChange={setGoalBonus}
                    />
                    <p className="mt-1 text-sm text-muted tabular-nums">
                      {t('transfer.goalBonusHint', {
                        cost: money(expectedGoalBonusCost),
                        goals: expectedGoals,
                      })}
                    </p>
                  </div>
                </div>
                <div>
                  <Button
                    kind="primary"
                    disabled={busy || !validContract}
                    onClick={() => void submitContract()}
                  >
                    {t('transfer.offerContract')}
                  </Button>
                </div>
              </form>
            )}
          </div>
        )}
      </div>
    </Card>
  );
}

export function TransferPanel({ playerId, isOwn }: { playerId: string; isOwn: boolean }) {
  return isOwn ? (
    <OwnTransferPanel playerId={playerId} />
  ) : (
    <OtherTransferPanel playerId={playerId} />
  );
}
