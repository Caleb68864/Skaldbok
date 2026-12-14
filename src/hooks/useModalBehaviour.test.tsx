// @vitest-environment jsdom
import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { useModalBehaviour } from './useModalBehaviour';

afterEach(() => {
  cleanup();
});

function Dialog({ name, onCancel }: { name: string; onCancel: () => void }) {
  const ref = useModalBehaviour<HTMLDivElement>(onCancel);
  return (
    <div ref={ref} role="dialog" aria-label={name}>
      <button>{`${name} first`}</button>
      <button>{`${name} last`}</button>
    </div>
  );
}

function StackedDialogs({ onFirstCancel, onSecondCancel }: {
  onFirstCancel: () => void;
  onSecondCancel: () => void;
}) {
  const [secondOpen, setSecondOpen] = useState(true);
  return (
    <>
      <Dialog name="first" onCancel={onFirstCancel} />
      {secondOpen && <Dialog name="second" onCancel={() => {
        onSecondCancel();
        setSecondOpen(false);
      }} />}
    </>
  );
}

describe('useModalBehaviour modal stack', () => {
  it('test_01_escape_only_closes_top_dialog', () => {
    const onFirstCancel = vi.fn();
    const onSecondCancel = vi.fn();
    render(<StackedDialogs onFirstCancel={onFirstCancel} onSecondCancel={onSecondCancel} />);

    fireEvent.keyDown(document, { key: 'Escape' });

    expect(onSecondCancel).toHaveBeenCalledTimes(1);
    expect(onFirstCancel).not.toHaveBeenCalled();
  });

  it('test_02_escape_closes_lower_dialog_after_top_unmounts', () => {
    const onFirstCancel = vi.fn();
    const onSecondCancel = vi.fn();
    render(<StackedDialogs onFirstCancel={onFirstCancel} onSecondCancel={onSecondCancel} />);

    fireEvent.keyDown(document, { key: 'Escape' });
    fireEvent.keyDown(document, { key: 'Escape' });

    expect(onSecondCancel).toHaveBeenCalledTimes(1);
    expect(onFirstCancel).toHaveBeenCalledTimes(1);
  });

  it('test_03_tab_wraps_in_top_dialog_only', () => {
    const onFirstCancel = vi.fn();
    const onSecondCancel = vi.fn();
    render(<StackedDialogs onFirstCancel={onFirstCancel} onSecondCancel={onSecondCancel} />);
    const last = screen.getByRole('button', { name: 'second last' });
    const first = screen.getByRole('button', { name: 'second first' });
    Object.defineProperty(HTMLElement.prototype, 'offsetParent', {
      configurable: true,
      get() { return this.parentElement; },
    });
    last.focus();

    fireEvent.keyDown(document, { key: 'Tab' });

    expect(document.activeElement).toBe(first);
    delete (HTMLElement.prototype as { offsetParent?: HTMLElement | null }).offsetParent;
  });

  it('test_04_single_dialog_keeps_escape_and_tab_behaviour', () => {
    const onCancel = vi.fn();
    const { rerender } = render(<Dialog name="only" onCancel={onCancel} />);
    const first = screen.getByRole('button', { name: 'only first' });
    const last = screen.getByRole('button', { name: 'only last' });
    Object.defineProperty(HTMLElement.prototype, 'offsetParent', {
      configurable: true,
      get() { return this.parentElement; },
    });
    last.focus();

    fireEvent.keyDown(document, { key: 'Tab' });
    expect(document.activeElement).toBe(first);
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(onCancel).toHaveBeenCalledTimes(1);

    rerender(<Dialog name="only" onCancel={onCancel} />);
    delete (HTMLElement.prototype as { offsetParent?: HTMLElement | null }).offsetParent;
  });
});
