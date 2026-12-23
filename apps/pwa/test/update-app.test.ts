import { afterEach, expect, it, vi } from 'vitest';
import { updateApp } from '../src/app/update-app.js';

class FakeWorker extends EventTarget {
  postMessage = vi.fn();
  constructor(public state: ServiceWorkerState) {
    super();
  }
  become(state: ServiceWorkerState) {
    this.state = state;
    this.dispatchEvent(new Event('statechange'));
  }
}

function setup(registration: { waiting?: FakeWorker; installing?: FakeWorker } | undefined) {
  const update = vi.fn(() => Promise.resolve());
  const container = Object.assign(new EventTarget(), {
    getRegistration: () =>
      Promise.resolve(registration && { waiting: null, installing: null, update, ...registration }),
  }) as unknown as ServiceWorkerContainer;
  return { container, update, reload: vi.fn() };
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

afterEach(() => vi.useRealTimers());

it('installs the new version, puts it in charge and only then loads the page again', async () => {
  const worker = new FakeWorker('installing');
  const { container, update, reload } = setup({ installing: worker });
  const done = updateApp(container, reload);
  await settle();
  expect(update).toHaveBeenCalledOnce();
  expect(worker.postMessage).not.toHaveBeenCalled();
  worker.become('installed');
  await settle();
  expect(worker.postMessage).toHaveBeenCalledWith({ type: 'SKIP_WAITING' });
  expect(reload).not.toHaveBeenCalled();
  container.dispatchEvent(new Event('controllerchange'));
  await done;
  expect(reload).toHaveBeenCalledOnce();
});

it('takes one that was already waiting', async () => {
  const worker = new FakeWorker('installed');
  const { container, reload } = setup({ waiting: worker });
  const done = updateApp(container, reload);
  await settle();
  container.dispatchEvent(new Event('controllerchange'));
  await done;
  expect(worker.postMessage).toHaveBeenCalledOnce();
  expect(reload).toHaveBeenCalledOnce();
});

it('just loads again when there is nothing newer, or no service worker', async () => {
  const none = setup({});
  await updateApp(none.container, none.reload);
  expect(none.reload).toHaveBeenCalledOnce();
  const unregistered = setup(undefined);
  await updateApp(unregistered.container, unregistered.reload);
  expect(unregistered.reload).toHaveBeenCalledOnce();
});

it('does not wait for ever', async () => {
  vi.useFakeTimers();
  const { container, reload } = setup({ installing: new FakeWorker('installing') });
  const done = updateApp(container, reload);
  await vi.advanceTimersByTimeAsync(20_000);
  await done;
  expect(reload).toHaveBeenCalledOnce();
});
