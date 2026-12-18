import type { PlayerTalkTopic } from '../../core/types';
import type { PlayerView } from '../../worker/views';
import { act, useGame } from '../app/game';
import { useText } from '../app/prefs';
import { Button, Card, Chip, Meter, Stat } from './ui';
import type { Tone } from './ui';

const TALK_TOPICS: readonly PlayerTalkTopic[] = [
  'praise',
  'criticise',
  'promisePlayingTime',
  'discussContract',
  'discussFuture',
];

function moraleTone(morale: number): Tone {
  if (morale < 38) return 'bad';
  if (morale < 55) return 'warn';
  return 'good';
}

export function MoodPanel({ player }: { player: PlayerView }) {
  const { t, num, date } = useText();
  const busy = useGame((s) => s.busy);
  const mood = player.mood;

  if (!mood) return null;

  const hasMinutes = mood.minutesShare !== undefined && mood.expectedShare !== undefined;
  const talkLocked = busy || mood.nextTalk !== null;

  return (
    <Card title={t('mood.title')}>
      <div className="flex flex-col gap-4">
        <div className={`grid gap-4 ${hasMinutes ? 'lg:grid-cols-2 lg:items-start' : ''}`}>
          <div className="min-w-0">
            <Meter
              label={t('player.morale')}
              value={player.morale}
              max={100}
              tone={moraleTone(player.morale)}
            />
            <p className="mt-1.5 text-sm text-muted tabular-nums">
              {t('mood.heading', { target: mood.target })}
            </p>
          </div>
          {mood.minutesShare !== undefined && mood.expectedShare !== undefined && (
            <Stat
              label={t('mood.playingTime')}
              value={t('mood.minutes', {
                share: mood.minutesShare,
                expected: mood.expectedShare,
              })}
            />
          )}
        </div>

        {(mood.transferRequest || mood.promise) && (
          <div className="flex flex-wrap items-center gap-2">
            {mood.transferRequest && <Chip tone="bad">{t('mood.transferRequest')}</Chip>}
            {mood.promise && (
              <Chip tone="info">
                {t('mood.promise', {
                  date: date(mood.promise.due),
                  expected: mood.promise.expected,
                })}
              </Chip>
            )}
          </div>
        )}

        <div className="grid gap-4 border-t border-line pt-4 lg:grid-cols-2 lg:items-start">
          <section className="min-w-0">
            <h3 className="text-sm font-semibold text-muted">{t('mood.reasons')}</h3>
            {mood.reasons.length === 0 ? (
              <p className="mt-2 text-sm text-muted">{t('mood.noReasons')}</p>
            ) : (
              <ul className="mt-1 divide-y divide-line">
                {mood.reasons.map((r, i) => (
                  <li
                    key={`${r.key}-${i}`}
                    className="flex items-baseline justify-between gap-3 py-2 last:pb-0"
                  >
                    <span className="min-w-0 break-words text-ink">
                      {t(`morale.reason.${r.key}`, r.params)}
                    </span>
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

          <section className="min-w-0 border-t border-line pt-4 lg:border-t-0 lg:pt-0">
            <h3 className="text-sm font-semibold text-muted">{t('mood.talkTitle')}</h3>
            <div className="mt-2 flex flex-wrap gap-2">
              {TALK_TOPICS.map((topic) => (
                <Button
                  key={topic}
                  kind="secondary"
                  disabled={talkLocked || (topic === 'promisePlayingTime' && mood.promise !== undefined)}
                  onClick={() => void act({ type: 'talkToPlayer', playerId: player.id, topic })}
                >
                  {t(`mood.talk.${topic}`)}
                </Button>
              ))}
            </div>
            {mood.nextTalk !== null && (
              <p className="mt-2 text-sm text-muted tabular-nums">
                {t('mood.nextTalk', { date: date(mood.nextTalk) })}
              </p>
            )}
          </section>
        </div>
      </div>
    </Card>
  );
}

