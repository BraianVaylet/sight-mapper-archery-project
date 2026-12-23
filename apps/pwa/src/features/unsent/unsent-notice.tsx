import { Button, InfoAlert } from '@sight-mapper/ui';
import { lazy, Suspense, useState } from 'react';
import { useOnline } from '../../app/offline/connection.js';
import { useOutdated, usePhone, useUnsent } from '../../app/offline/provider.js';
import { useI18n } from '../../app/i18n.js';

/** Loaded when there is something to decide: it brings the math of the sight with it. */
const ConflictsSheet = lazy(() => import('./conflicts-sheet.js'));

/**
 * What the server does not have yet (RF-X-10). Nothing while a save is on its way with good signal;
 * from there on the archer always knows what lives only on this phone, and what waits for them.
 */
export function UnsentNotice() {
  const { t } = useI18n();
  const { outbox, update } = usePhone();
  const online = useOnline();
  const { count, stuck, blocked, storageFailed } = useUnsent();
  const outdated = useOutdated();
  const [updating, setUpdating] = useState(false);
  const [open, setOpen] = useState(false);

  return (
    <>
      {storageFailed ? (
        <InfoAlert variant="danger">{t('errors.net.localStorageFailed')}</InfoAlert>
      ) : null}
      {outdated ? (
        <InfoAlert variant="warning">
          <span className="flex flex-wrap items-center gap-x-3">
            {count > 0 ? t('unsent.outdatedWaiting', { count }) : t('unsent.outdated')}
            {online ? (
              <Button
                variant="link"
                disabled={updating}
                onClick={() => {
                  setUpdating(true);
                  void update();
                }}
              >
                {t('app.update.action')}
              </Button>
            ) : null}
          </span>
        </InfoAlert>
      ) : null}
      {stuck && !outdated ? (
        <InfoAlert variant="info">
          <span className="flex flex-wrap items-center gap-x-3">
            {t('unsent.waiting', { count })}
            {online ? (
              <Button variant="link" onClick={() => void outbox.flush()}>
                {t('unsent.sendNow')}
              </Button>
            ) : null}
          </span>
        </InfoAlert>
      ) : null}
      {blocked.length > 0 ? (
        <InfoAlert variant="warning">
          <span className="flex flex-wrap items-center gap-x-3">
            {t('unsent.blocked', { count: blocked.length })}
            <Button variant="link" onClick={() => setOpen(true)}>
              {t('unsent.resolve')}
            </Button>
          </span>
        </InfoAlert>
      ) : null}
      {open && blocked.length > 0 ? (
        <Suspense fallback={null}>
          <ConflictsSheet ops={blocked} onClose={() => setOpen(false)} />
        </Suspense>
      ) : null}
    </>
  );
}
