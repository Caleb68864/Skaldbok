// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { EndSessionModal } from './EndSessionModal';

afterEach(cleanup);

describe('EndSessionModal', () => {
  it('test_01_default_has_no_recap_button', () => {
    render(<EndSessionModal sessionTitle="Session" onConfirm={vi.fn()} onCancel={vi.fn()} />);
    expect(screen.queryByText('Preview recap')).toBeNull();
  });

  it('test_02_default_buttons_unchanged', () => {
    const onConfirm = vi.fn();
    const onCancel = vi.fn();
    render(<EndSessionModal sessionTitle="Session" onConfirm={onConfirm} onCancel={onCancel} />);

    fireEvent.click(screen.getByText('Confirm'));
    expect(onConfirm).toHaveBeenCalledOnce();
    fireEvent.click(screen.getByText('Cancel'));
    expect(onCancel).toHaveBeenCalledOnce();
  });

  it('test_03_recap_button_calls_handler_only', () => {
    const onViewRecap = vi.fn();
    const onConfirm = vi.fn();
    const onCancel = vi.fn();
    render(<EndSessionModal sessionTitle="Session" onViewRecap={onViewRecap} onConfirm={onConfirm} onCancel={onCancel} />);

    fireEvent.click(screen.getByText('Preview recap'));
    expect(onViewRecap).toHaveBeenCalledOnce();
    expect(onConfirm).not.toHaveBeenCalled();
    expect(onCancel).not.toHaveBeenCalled();
  });

  it('test_04_recap_button_disabled_when_busy', () => {
    render(<EndSessionModal sessionTitle="Session" busy onViewRecap={vi.fn()} onConfirm={vi.fn()} onCancel={vi.fn()} />);

    expect((screen.getByText('Preview recap') as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByText('Saving…')).not.toBeNull();
  });

  it('test_05_active_encounter_warning_still_shown', () => {
    render(<EndSessionModal sessionTitle="Session" hasActiveEncounter onConfirm={vi.fn()} onCancel={vi.fn()} />);

    expect(screen.getByText('An active encounter will be ended automatically.')).not.toBeNull();
  });

  it('test_06_backdrop_click_cancels_inner_click_does_not', () => {
    const onCancel = vi.fn();
    const { container } = render(<EndSessionModal sessionTitle="Session" onConfirm={vi.fn()} onCancel={onCancel} />);
    const dialog = screen.getByRole('dialog');

    fireEvent.click(screen.getByText('Session'));
    expect(onCancel).not.toHaveBeenCalled();
    fireEvent.click(container.firstElementChild as HTMLElement);
    expect(onCancel).toHaveBeenCalledOnce();
    expect(document.body.contains(dialog)).toBe(true);
  });
});
