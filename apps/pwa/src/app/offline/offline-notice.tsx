import { formatAgo } from '@sight-mapper/i18n';
import { Button, InfoAlert } from '@sight-mapper/ui';
import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { nowMs } from '../device-time.js';
import { useI18n } from '../i18n.js';
import { useOnline, useStaleness } from './connection.js';

/** The time now, once a minute: enough for "2 h ago". */
function useMinute(): number {
  const [now, setNow] = useState(nowMs);
  useEffect(() => {
    const timer = setInterval(() => setNow(nowMs()), 60_000);
    return () => clearInterval(timer);
  }, []);
  return now;
}

/**
 * One notice for every screen: what is shown is a copy, and from when (RF-X-09). It never covers
 * the marks, which are the reason the archer opened the app.
 */
export function OfflineNotice() {
  const { t, locale } = useI18n();
  const client = useQueryClient();
  const staleness = useStaleness();
  const now = useMinute();
  if (staleness === null) return null;

  const { reason, since } = staleness;
  const text =
    since === null
      ? t('errors.net.offline')
      : t(reason === 'offline' ? 'app.offline.since' : 'app.offline.failedSince', {
          ago: formatAgo(since, now, locale),
        });
  return (
    <InfoAlert variant="warning">
      <span className="flex flex-wrap items-center gap-x-3">
        {text}
        <Button
          variant="link"
          onClick={() => void client.refetchQueries({ type: 'active', stale: true })}
        >
          {t('common.retry')}
        </Button>
      </span>
    </InfoAlert>
  );
}

/** On the forms that only save against the server: said before the archer types, not after. */
export function NeedsSignal() {
  const { t } = useI18n();
  return useOnline() ? null : (
    <InfoAlert variant="warning">{t('app.offline.needsSignal')}</InfoAlert>
  );
}
