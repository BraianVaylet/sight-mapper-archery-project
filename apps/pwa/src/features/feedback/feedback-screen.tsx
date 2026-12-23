import { isApiError, newId, useHttp } from '@sight-mapper/client';
import { FEEDBACK, feedbackReceipt, type CreateFeedback } from '@sight-mapper/schemas';
import { Button, InfoAlert, TextArea } from '@sight-mapper/ui';
import { useMutation } from '@tanstack/react-query';
import { useRef, useState } from 'react';
import { describeError } from '../../app/errors.js';
import { useI18n } from '../../app/i18n.js';
import { NeedsSignal } from '../../app/offline/offline-notice.js';

type Attempt = { input: CreateFeedback; idempotencyKey: string };

/**
 * Send a comment (RF-ACC-08, HU-ACC-07): no account anywhere else, no email of the author in the
 * app. What the archer wrote leaves the field only once the server has it.
 */
export function FeedbackScreen({ version = __APP_VERSION__ }: { version?: string }) {
  const { t, translate } = useI18n();
  const http = useHttp();
  const [message, setMessage] = useState('');
  const [empty, setEmpty] = useState(false);
  /** The last try. The same text again is the same comment: a lost answer does not send it twice. */
  const last = useRef<Attempt | undefined>(undefined);

  const send = useMutation({
    mutationFn: async ({ input, idempotencyKey }: Attempt) => {
      try {
        await http.post('/feedback', { body: input, idempotencyKey, schema: feedbackReceipt });
      } catch (error) {
        // The id is new on every comment: finding it taken means this one had already arrived.
        if (!isApiError(error) || error.code !== 'SM-CORE-409-002') throw error;
      }
    },
    onSuccess: () => {
      last.current = undefined;
      setMessage('');
    },
  });

  const submit = () => {
    const text = message.trim();
    setEmpty(text === '');
    if (text === '') return send.reset();
    if (last.current?.input.message !== text) {
      last.current = {
        input: { id: newId(), message: text, appVersion: version },
        idempotencyKey: http.newIdempotencyKey(),
      };
    }
    send.mutate(last.current);
  };

  const failure = (error: unknown): string => {
    if (isApiError(error) && error.code === 'SM-CORE-429-001') {
      const seconds = Number(error.params['retryAfterS'] ?? 0);
      const hours = Math.max(1, Math.ceil(seconds / 3600));
      return t('feedback.limit', { max: FEEDBACK.perDay, hours });
    }
    return describeError(translate, error).text;
  };

  return (
    <section className="mx-auto flex w-full max-w-2xl flex-col gap-4 pb-8">
      <h1 className="font-display text-3xl font-bold">{t('screens.feedback')}</h1>
      <p className="font-ui text-base text-muted">{t('feedback.intro')}</p>
      <NeedsSignal />
      <form
        noValidate
        className="flex flex-col gap-3"
        onSubmit={(event) => {
          event.preventDefault();
          submit();
        }}
      >
        <TextArea
          label={t('feedback.label')}
          hint={t('feedback.left', { count: FEEDBACK.maxLength - message.length })}
          error={empty ? t('feedback.empty') : undefined}
          maxLength={FEEDBACK.maxLength}
          value={message}
          onChange={(event) => {
            setMessage(event.target.value);
            setEmpty(false);
            // The thanks and the error belong to the comment before this one.
            if (!send.isIdle && !send.isPending) send.reset();
          }}
        />
        <p className="font-ui text-sm text-muted">{t('feedback.kept', { version })}</p>
        {send.isError ? <InfoAlert variant="danger">{failure(send.error)}</InfoAlert> : null}
        <Button type="submit" className="self-start" disabled={send.isPending}>
          {t(send.isPending ? 'feedback.sending' : 'feedback.send')}
        </Button>
        <p role="status" className="font-ui text-base font-medium text-text">
          {send.isSuccess ? t('feedback.sent') : ''}
        </p>
      </form>
    </section>
  );
}
