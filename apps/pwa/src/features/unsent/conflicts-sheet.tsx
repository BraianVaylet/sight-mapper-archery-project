import { ApiError, distanceTakenBy, type OutboxOp, type Values } from '@sight-mapper/client';
import { decimalSeparator, formatDateTime, formatNumber } from '@sight-mapper/i18n';
import type { SetupView } from '@sight-mapper/schemas';
import type { ErrorCode } from '@sight-mapper/types';
import { BottomSheet, Button } from '@sight-mapper/ui';
import { useQueryClient } from '@tanstack/react-query';
import { describeError } from '../../app/errors.js';
import { useI18n } from '../../app/i18n.js';
import { usePhone } from '../../app/offline/provider.js';
import { useUnits } from '../account/profile.js';
import { useSetupName } from '../setups/home-screen.js';
import { cachedSetup } from '../setups/setups.js';
import { formatDistance, showReading, toScale, toWindageScale } from '../sight/sight.logic.js';

type Row = { label: string; mine: string; theirs: string };

/** How the values of an op read on the sight of its setup. */
function useValues(setup: SetupView | undefined) {
  const { t, locale } = useI18n();
  const system = useUnits().marks;
  const separator = decimalSeparator(locale);
  const unit = t(system === 'metric' ? 'sight.distanceUnitMetric' : 'sight.distanceUnitImperial');
  const scale = setup === undefined ? null : toScale(setup.sight);
  const windageScale = setup === undefined ? null : toWindageScale(setup.sight);

  const reading = (mm: number, on: typeof scale) =>
    on === null ? `${formatNumber(mm, locale, 1)} mm` : showReading(mm, on, separator);
  const distance = (metres: number) => formatDistance(metres, system, locale, unit);

  /** The fields this op changes, as both sides have them. */
  function rows(mine: Values, theirs: Values): Row[] {
    const show = (values: Values): Partial<Record<keyof Values, string>> => ({
      ...(values.distanceM === undefined ? {} : { distanceM: distance(values.distanceM) }),
      ...(values.scaleValueMm === undefined
        ? {}
        : { scaleValueMm: reading(values.scaleValueMm, scale) }),
      ...(values.windageMm === undefined
        ? {}
        : {
            windageMm:
              values.windageMm === null
                ? t('unsent.noValue')
                : reading(values.windageMm, windageScale),
          }),
      ...(values.note === undefined ? {} : { note: values.note ?? t('unsent.noNote') }),
      ...(values.measuredAt === undefined
        ? {}
        : { measuredAt: formatDateTime(values.measuredAt, locale) }),
    });
    const labels = [
      ['distanceM', t('mark.distance')],
      ['scaleValueMm', t('mark.reading')],
      ['windageMm', t('sight.windageField')],
      ['note', t('mark.note')],
      ['measuredAt', t('mark.date')],
    ] as const;
    const ours = show(mine);
    const others = show(theirs);
    return labels.flatMap(([key, label]) =>
      ours[key] === undefined || ours[key] === others[key]
        ? []
        : [{ label, mine: ours[key], theirs: others[key] ?? '—' }],
    );
  }

  return {
    rows,
    distance,
    units: { system, locale, ...(scale === null ? {} : { scale }) },
    windageScale,
  };
}

function Conflict({ op }: { op: OutboxOp }) {
  const { t, translate } = useI18n();
  const { outbox } = usePhone();
  const nameOf = useSetupName();
  const setup = cachedSetup(useQueryClient(), op.setupId);
  const { rows, distance, units, windageScale } = useValues(setup);

  const { distanceM } = { ...op.base, ...op.body };
  const isMark = op.arrowSetId !== null;
  const arrows = setup?.arrowSets.find((set) => set.id === op.arrowSetId)?.name;
  const changed = op.server === undefined ? [] : rows(op.body, op.server.values);

  /** What happened, and what each answer is called. */
  const [body, mine, theirs] = ((): [string, string, string] => {
    if (op.kind === 'mark.delete' && op.server !== undefined) {
      return [t('unsent.deleted'), t('unsent.deleteAnyway'), t('unsent.keepMark')];
    }
    if (op.server !== undefined) {
      return [t('unsent.changed'), t('unsent.keepPhone'), t('unsent.keepServer')];
    }
    if (distanceTakenBy(op) !== undefined) {
      return [t('unsent.taken'), t('unsent.replace'), t('unsent.discard')];
    }
    if (op.kind === 'mark.update' && op.error?.code === 'SM-CORE-404-002') {
      return [t('unsent.gone'), t('unsent.saveAgain'), t('unsent.discard')];
    }
    const error =
      op.error === undefined
        ? undefined
        : new ApiError({ ...op.error, code: op.error.code as ErrorCode });
    const on = op.kind === 'setup.windage' && windageScale !== null ? { scale: windageScale } : {};
    return [
      describeError(translate, error, { ...units, ...on }).text,
      t('common.retry'),
      t('unsent.discard'),
    ];
  })();

  return (
    <li className="flex flex-col gap-3 border-t-2 border-line pt-4 first:border-t-0 first:pt-0">
      <div>
        <h3 className="font-display text-xl font-semibold">
          {isMark && distanceM !== undefined
            ? t('unsent.markAt', { distance: distance(distanceM) })
            : t('sight.windageField')}
        </h3>
        <p className="font-mono text-sm text-muted">
          {[setup === undefined ? undefined : nameOf(setup), arrows].filter(Boolean).join(' · ')}
        </p>
      </div>
      <p className="font-ui text-base">{body}</p>
      {changed.map((row) => (
        <dl key={row.label} className="grid grid-cols-2 gap-x-4 font-ui text-base">
          <dt className="text-sm text-muted">{`${row.label} · ${t('unsent.onPhone')}`}</dt>
          <dt className="text-sm text-muted">{`${row.label} · ${t('unsent.onServer')}`}</dt>
          <dd className="font-mono text-lg font-medium">{row.mine}</dd>
          <dd className="font-mono text-lg font-medium">{row.theirs}</dd>
        </dl>
      ))}
      <div className="flex flex-wrap gap-3">
        <Button onClick={() => void outbox.resolve(op.opId, 'mine')}>{mine}</Button>
        <Button variant="secondary" onClick={() => void outbox.resolve(op.opId, 'theirs')}>
          {theirs}
        </Button>
      </div>
    </li>
  );
}

/** The changes the server refused, one by one: nothing is dropped unless the archer says so. */
export default function ConflictsSheet({
  ops,
  onClose,
}: {
  ops: readonly OutboxOp[];
  onClose: () => void;
}) {
  const { t } = useI18n();
  return (
    <BottomSheet open onClose={onClose} title={t('unsent.title')} closeLabel={t('common.close')}>
      <ul className="flex flex-col gap-4">
        {ops.map((op) => (
          <Conflict key={op.opId} op={op} />
        ))}
      </ul>
    </BottomSheet>
  );
}
