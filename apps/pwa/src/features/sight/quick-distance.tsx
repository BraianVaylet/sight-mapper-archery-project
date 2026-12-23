import { formatNumber } from '@sight-mapper/i18n';
import type { UnitSystem } from '@sight-mapper/types';
import { Button, NumberField } from '@sight-mapper/ui';
import { MAX_DISTANCE_M } from '@sight-mapper/domain';
import { useEffect, useId, useRef, useState } from 'react';
import { useI18n } from '../../app/i18n.js';
import { askedDistance, distanceIn, formatDistance, stepDistance } from './sight.logic.js';

const STEPS_BACK = [5, 1] as const;
const STEPS_FORWARD = [1, 5] as const;

/** Long enough to type the second figure: on the way to 47 the reading does not stop at 4. */
const TYPING_MS = 600;

export type QuickDistanceProps = {
  /** The distance on screen, in metres. */
  distanceM: number;
  system: UnitSystem;
  /** `m` or `yd`, from the catalog. */
  unit: string;
  onChange: (distanceM: number) => void;
};

/**
 * Any distance from the sight screen (F3-01, HU-CAL-03): a few whole units closer or farther, or one
 * typed on the phone's own number keyboard. It only picks the distance; the big reading above does
 * the rest. What is typed applies by itself after a pause, on Enter, or on leaving the field.
 */
export function QuickDistance({ distanceM, system, unit, onChange }: QuickDistanceProps) {
  const { t, translate, locale } = useI18n();
  const errorId = useId();
  /** What is being typed; `null` shows the distance on screen. */
  const [draft, setDraft] = useState<string | null>(null);
  const [error, setError] = useState<string | undefined>(undefined);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  /** The last distance asked for: a tap right after another does not wait for the URL to change. */
  const target = useRef(distanceM);

  useEffect(() => {
    target.current = distanceM;
  }, [distanceM]);
  // Leaving the screen with something half typed must not bring the archer back to it.
  useEffect(() => () => clearTimeout(timer.current), []);

  const pick = (next: number) => {
    if (next === target.current) return;
    target.current = next;
    onChange(next);
  };

  /** Asks for what is typed. Something that is not a distance leaves the reading as it was. */
  const apply = (text: string) => {
    clearTimeout(timer.current);
    const asked = askedDistance(text, system);
    if (asked.ok) {
      setError(undefined);
      pick(asked.distanceM);
    } else if (asked.error !== 'required') {
      setError(
        asked.error === 'number'
          ? t('mark.errors.number')
          : translate('mark.errors.distanceRange', {
              max: `${formatNumber(distanceIn(MAX_DISTANCE_M, system), locale, 0)} ${unit}`,
            }),
      );
    }
  };

  const step = (delta: number) => {
    setDraft(null);
    setError(undefined);
    pick(stepDistance(target.current, delta, system));
  };

  const stepButton = (delta: number) => {
    const amount = `${Math.abs(delta)} ${unit}`;
    return (
      <Button
        key={delta}
        variant="secondary"
        className="shrink-0 font-mono tabular-nums"
        style={{ paddingInline: 0 }}
        aria-label={t(delta < 0 ? 'sight.quickLess' : 'sight.quickMore', { amount })}
        disabled={stepDistance(distanceM, delta, system) === distanceM}
        onClick={() => step(delta)}
      >
        {`${delta < 0 ? '−' : '+'}${Math.abs(delta)}`}
      </Button>
    );
  };

  return (
    <div role="group" aria-label={t('sight.quickTitle')} className="flex flex-col gap-1">
      <div className="flex items-end gap-2">
        {STEPS_BACK.map((by) => stepButton(-by))}
        <div className="min-w-0 flex-1">
          <NumberField
            label={t('sight.quickField', { unit })}
            className="text-center"
            enterKeyHint="go"
            value={draft ?? formatDistance(distanceM, system, locale, '').trim()}
            aria-invalid={error === undefined ? undefined : true}
            aria-describedby={error === undefined ? undefined : errorId}
            // Selected on arrival, so the next key replaces it: a tap, 4, 7.
            onFocus={(event) => event.currentTarget.select()}
            onChange={(event) => {
              const text = event.target.value;
              setDraft(text);
              setError(undefined);
              clearTimeout(timer.current);
              timer.current = setTimeout(() => apply(text), TYPING_MS);
            }}
            onKeyDown={(event) => {
              // Leaving the field applies it and puts the keyboard away.
              if (event.key === 'Enter') event.currentTarget.blur();
            }}
            onBlur={() => {
              if (draft === null) return;
              apply(draft);
              // What is not a distance stays, next to why; the rest goes back to what is on screen.
              if (draft.trim() === '' || askedDistance(draft, system).ok) setDraft(null);
            }}
          />
        </div>
        {STEPS_FORWARD.map((by) => stepButton(by))}
      </div>
      {error === undefined ? null : (
        <p id={errorId} role="alert" className="font-ui text-sm font-medium text-danger">
          {error}
        </p>
      )}
    </div>
  );
}
