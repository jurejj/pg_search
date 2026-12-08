import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SearchInput } from './SearchInput';

describe('SearchInput', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  const setup = (value = '') => {
    const onSearch = vi.fn();
    const view = render(<SearchInput label="Search" value={value} onSearch={onSearch} />);
    const rerender = (next: string) =>
      view.rerender(<SearchInput label="Search" value={next} onSearch={onSearch} />);
    return { onSearch, rerender, box: screen.getByRole('searchbox', { name: 'Search' }) };
  };

  const type = (box: HTMLElement, value: string) => fireEvent.change(box, { target: { value } });

  it('searches once typing pauses, with the text trimmed', () => {
    const { onSearch, box } = setup();

    type(box, ' kr');
    act(() => vi.advanceTimersByTime(200));
    type(box, ' kris ');
    act(() => vi.advanceTimersByTime(200));
    expect(onSearch).not.toHaveBeenCalled();

    act(() => vi.advanceTimersByTime(100));
    expect(onSearch).toHaveBeenCalledExactlyOnceWith('kris');
  });

  it('does not search again when the value catches up, and keeps what is typed', () => {
    const { onSearch, rerender, box } = setup();

    type(box, 'kris ');
    act(() => vi.advanceTimersByTime(300));
    rerender('kris'); // the URL now has q=kris
    act(() => vi.advanceTimersByTime(300));

    expect(onSearch).toHaveBeenCalledOnce();
    expect(box).toHaveValue('kris ');
  });

  it('follows the value when it changes from outside (for example Back)', () => {
    const { onSearch, rerender, box } = setup('kris');

    rerender('ada');
    act(() => vi.advanceTimersByTime(300));

    expect(box).toHaveValue('ada');
    expect(onSearch).not.toHaveBeenCalled();
  });

  it('reports an empty search when the box is cleared', () => {
    const { onSearch, box } = setup('kris');

    type(box, '');
    act(() => vi.advanceTimersByTime(300));

    expect(onSearch).toHaveBeenCalledExactlyOnceWith('');
  });
});
