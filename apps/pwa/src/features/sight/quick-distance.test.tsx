import { act, fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { I18nProvider } from '../../app/i18n.js';
import { usePreferences } from '../../app/preferences.js';
import { QuickDistance } from './quick-distance.js';
import { readDistance } from './sight.logic.js';

/** The screen around it: the distance asked for comes back as the one shown. */
function Host({
  start,
  system = 'metric',
  onChange,
}: {
  start: number;
  system?: 'metric' | 'imperial';
  onChange: (d: number) => void;
}) {
  const [distanceM, setDistanceM] = useState(start);
  return (
    <I18nProvider>
      <QuickDistance
        distanceM={distanceM}
        system={system}
        unit={system === 'metric' ? 'm' : 'yd'}
        onChange={(d) => {
          onChange(d);
          setDistanceM(d);
        }}
      />
    </I18nProvider>
  );
}

const show = (start: number, system?: 'metric' | 'imperial') => {
  const onChange = vi.fn();
  const view = render(<Host start={start} onChange={onChange} {...(system ? { system } : {})} />);
  return { onChange, ...view };
};
const field = () => screen.getByRole<HTMLInputElement>('textbox');
const type = (value: string) => fireEvent.change(field(), { target: { value } });
const pause = () => act(() => vi.advanceTimersByTime(600));

beforeEach(() => {
  vi.useFakeTimers();
  usePreferences.setState({ locale: 'es' });
});
afterEach(() => vi.useRealTimers());

describe('QuickDistance (F3-01)', () => {
  it('steps by 1 and 5 from the distance on screen', () => {
    const { onChange } = show(40);
    fireEvent.click(screen.getByRole('button', { name: 'Sumar 5 m' }));
    fireEvent.click(screen.getByRole('button', { name: 'Sumar 1 m' }));
    fireEvent.click(screen.getByRole('button', { name: 'Restar 5 m' }));
    fireEvent.click(screen.getByRole('button', { name: 'Restar 1 m' }));
    expect(onChange.mock.calls.flat()).toEqual([45, 46, 41, 40]);
    expect(field().value).toBe('40');
  });

  it('lands on the mark itself in yards', () => {
    const { onChange } = show(readDistance('20', 'imperial') ?? 0, 'imperial');
    fireEvent.click(screen.getByRole('button', { name: 'Sumar 5 yd' }));
    expect(onChange).toHaveBeenCalledWith(readDistance('25', 'imperial'));
    expect(field().value).toBe('25');
  });

  it('waits for the second figure: on the way to 47 it never asks for 4', () => {
    const { onChange } = show(40);
    type('');
    type('4');
    act(() => vi.advanceTimersByTime(300));
    type('47');
    expect(onChange).not.toHaveBeenCalled();
    pause();
    expect(onChange.mock.calls).toEqual([[47]]);
  });

  it('applies at once on leaving the field, and only once', () => {
    const { onChange } = show(40);
    type('47');
    fireEvent.blur(field());
    pause();
    expect(onChange.mock.calls).toEqual([[47]]);
  });

  it('steps from what was just typed', () => {
    const { onChange } = show(40);
    type('47');
    fireEvent.blur(field());
    fireEvent.click(screen.getByRole('button', { name: 'Sumar 1 m' }));
    expect(onChange.mock.calls.flat()).toEqual([47, 48]);
  });

  it('says what is wrong and leaves the reading alone', () => {
    const { onChange } = show(40);
    type('301');
    pause();
    expect(screen.getByRole('alert')).toHaveTextContent('hasta 300 m');
    type('lejos');
    fireEvent.blur(field());
    expect(screen.getByRole('alert')).toHaveTextContent('Ingresá un número');
    expect(field()).toHaveAccessibleDescription(/Ingresá un número/);
    expect(field().value).toBe('lejos');
    expect(onChange).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Sumar 1 m' }));
    expect(screen.queryByRole('alert')).toBeNull();
    expect(field().value).toBe('41');
  });

  it('an empty field is not an error: it goes back to the distance on screen', () => {
    const { onChange } = show(40);
    type('');
    pause();
    fireEvent.blur(field());
    expect(screen.queryByRole('alert')).toBeNull();
    expect(field().value).toBe('40');
    expect(onChange).not.toHaveBeenCalled();
  });

  it('asks for nothing once the screen is gone', () => {
    const { onChange, unmount } = show(40);
    type('47');
    unmount();
    pause();
    expect(onChange).not.toHaveBeenCalled();
  });

  it('stops at the ends', () => {
    show(1);
    expect(screen.getByRole('button', { name: 'Restar 1 m' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Restar 5 m' })).toBeDisabled();
  });
});
