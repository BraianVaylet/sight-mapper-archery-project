import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { I18nProvider } from '../../app/i18n.js';
import { usePreferences } from '../../app/preferences.js';
import { KeepAwakeToggle } from './keep-awake.js';

type Lock = { released: boolean; release: () => Promise<void> };
let locks: Lock[];
const newLock = (): Lock => {
  const lock: Lock = {
    released: false,
    release: () => {
      lock.released = true;
      return Promise.resolve();
    },
  };
  locks.push(lock);
  return lock;
};
const request = vi.fn<(type: string) => Promise<Lock>>();
const held = () => locks.filter((lock) => !lock.released).length;

const fakeWakeLock = () =>
  Object.defineProperty(navigator, 'wakeLock', { value: { request }, configurable: true });
const setVisible = async (visible: boolean) => {
  vi.spyOn(document, 'visibilityState', 'get').mockReturnValue(visible ? 'visible' : 'hidden');
  await act(async () => {
    document.dispatchEvent(new Event('visibilitychange'));
    await Promise.resolve();
  });
};
const show = async () => {
  const view = render(
    <I18nProvider>
      <KeepAwakeToggle />
    </I18nProvider>,
  );
  await act(() => Promise.resolve());
  return view;
};
const press = async () => {
  await act(async () => {
    fireEvent.click(screen.getByRole('button'));
    await Promise.resolve();
  });
};

beforeEach(() => {
  locks = [];
  request.mockReset().mockImplementation(() => Promise.resolve(newLock()));
  fakeWakeLock();
  usePreferences.setState({ locale: 'es', keepAwake: false });
});
afterEach(() => {
  vi.restoreAllMocks();
  Reflect.deleteProperty(navigator, 'wakeLock');
  localStorage.clear();
});

describe('KeepAwakeToggle (F3-02)', () => {
  it('asks for nothing until the archer turns it on, and lets go when they turn it off', async () => {
    await show();
    expect(request).not.toHaveBeenCalled();
    await press();
    expect(request).toHaveBeenCalledExactlyOnceWith('screen');
    expect(screen.getByRole('button')).toHaveAttribute('aria-pressed', 'true');
    expect(held()).toBe(1);
    await press();
    expect(held()).toBe(0);
  });

  it('is asked for again when the phone is unlocked', async () => {
    usePreferences.setState({ keepAwake: true });
    await show();
    // The browser lets go by itself when the page is hidden.
    for (const lock of locks) lock.released = true;
    await setVisible(false);
    expect(held()).toBe(0);
    await setVisible(true);
    expect(held()).toBe(1);
    // Still held: coming back once more does not ask for a second one.
    await setVisible(true);
    expect(request).toHaveBeenCalledTimes(2);
  });

  it('lets go on leaving the sight screen, and does not come back', async () => {
    usePreferences.setState({ keepAwake: true });
    const { unmount } = await show();
    unmount();
    expect(held()).toBe(0);
    await setVisible(true);
    expect(request).toHaveBeenCalledTimes(1);
  });

  it('lets go even when the archer left before the phone answered', async () => {
    let answer: (lock: Lock) => void = () => undefined;
    request.mockImplementation(() => new Promise((resolve) => (answer = resolve)));
    usePreferences.setState({ keepAwake: true });
    const { unmount } = await show();
    unmount();
    await act(async () => {
      answer(newLock());
      await Promise.resolve();
    });
    expect(held()).toBe(0);
  });

  it('says so when the phone refuses, and stops saying it when it works', async () => {
    request.mockRejectedValueOnce(new DOMException('no', 'NotAllowedError'));
    usePreferences.setState({ keepAwake: true });
    await show();
    expect(screen.getByRole('status')).toHaveTextContent('ahorro de batería');
    await setVisible(true);
    expect(screen.getByRole('status', { hidden: true })).toBeEmptyDOMElement();
    expect(held()).toBe(1);
  });

  it('is not there where the browser cannot do it', async () => {
    Reflect.deleteProperty(navigator, 'wakeLock');
    const { container } = await show();
    expect(container).toBeEmptyDOMElement();
  });
});
