import { Button } from '@sight-mapper/ui';
import { useEffect, useState } from 'react';
import { useI18n } from '../../app/i18n.js';
import { usePreferences } from '../../app/preferences.js';

/** Marker glyph: not a word, so it stays out of the catalogs. */
const CHECK = '✓ ';

/** An older browser has none, whatever the DOM types say. */
const canKeepAwake = () => typeof navigator !== 'undefined' && 'wakeLock' in navigator;

/**
 * Holds the screen on while `active` and mounted (Screen Wake Lock API). The browser drops the lock
 * by itself whenever the page is hidden (a locked phone, another app), so it is asked for again on
 * coming back. Returns whether the phone refused it: saving battery is the usual reason.
 */
export function useWakeLock(active: boolean): boolean {
  const [refused, setRefused] = useState(false);

  useEffect(() => {
    if (!active || !canKeepAwake()) return;
    let left = false;
    let asking = false;
    let held: WakeLockSentinel | undefined;

    const release = (lock: WakeLockSentinel | undefined) => {
      // Already released by the browser is as good as released here.
      void lock?.release().catch(() => undefined);
    };
    const ask = async () => {
      if (asking || document.visibilityState !== 'visible') return;
      if (held !== undefined && !held.released) return;
      asking = true;
      try {
        const lock = await navigator.wakeLock.request('screen');
        // The archer left, or switched it off, while the browser was answering.
        if (left) release(lock);
        else {
          held = lock;
          setRefused(false);
        }
      } catch {
        if (!left) setRefused(true);
      } finally {
        asking = false;
      }
    };
    const onVisible = () => void ask();

    void ask();
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      left = true;
      document.removeEventListener('visibilitychange', onVisible);
      release(held);
    };
  }, [active]);

  return active && refused;
}

/**
 * "Keep the screen on" (RF-X-11, F3-02): a preference of this phone that only acts on the sight
 * screen, because it lives in it. A toggle like the quick access: `aria-pressed` and a check.
 */
export function KeepAwakeToggle() {
  const { t } = useI18n();
  const keepAwake = usePreferences((state) => state.keepAwake);
  const setKeepAwake = usePreferences((state) => state.setKeepAwake);
  const refused = useWakeLock(keepAwake);

  if (!canKeepAwake()) return null;
  return (
    <div className="flex flex-col gap-1">
      <Button
        variant="secondary"
        aria-pressed={keepAwake}
        className="self-start"
        onClick={() => setKeepAwake(!keepAwake)}
      >
        {keepAwake ? CHECK : ''}
        {t(keepAwake ? 'keepAwake.on' : 'keepAwake.off')}
      </Button>
      <p className="font-ui text-sm text-muted">
        {t(keepAwake ? 'keepAwake.hintOn' : 'keepAwake.hintOff')}
      </p>
      <p role="status" className="font-ui text-sm text-warning empty:hidden">
        {refused ? t('keepAwake.refused') : ''}
      </p>
    </div>
  );
}
