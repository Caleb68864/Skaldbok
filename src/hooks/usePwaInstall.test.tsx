// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { act, cleanup, renderHook } from '@testing-library/react';
import { usePwaInstall } from './usePwaInstall';

function promptEvent(outcome: 'accepted' | 'dismissed', calls: { count: number }) {
  const event = new Event('beforeinstallprompt', { cancelable: true }) as Event & {
    prompt: () => Promise<void>;
    userChoice: Promise<{ outcome: string }>;
  };
  event.prompt = async () => { calls.count += 1; };
  event.userChoice = Promise.resolve({ outcome });
  return event;
}

afterEach(cleanup);

describe('usePwaInstall', () => {
  it('test_01_event_before_mount_enables_install', () => {
    act(() => { window.dispatchEvent(promptEvent('dismissed', { count: 0 })); });
    const { result } = renderHook(() => usePwaInstall());
    expect(result.current.canInstall).toBe(true);
  });

  it('test_02_event_after_mount_enables_install', async () => {
    // Consume any prompt left over from the previous test.
    const first = renderHook(() => usePwaInstall());
    await act(async () => { await first.result.current.install(); });
    first.unmount();

    const { result } = renderHook(() => usePwaInstall());
    expect(result.current.canInstall).toBe(false);
    act(() => { window.dispatchEvent(promptEvent('accepted', { count: 0 })); });
    expect(result.current.canInstall).toBe(true);
  });

  it('test_03_dismissed_prompt_is_cleared_and_not_reused', async () => {
    const calls = { count: 0 };
    const { result } = renderHook(() => usePwaInstall());
    await act(async () => { await result.current.install(); });
    act(() => { window.dispatchEvent(promptEvent('dismissed', calls)); });
    expect(result.current.canInstall).toBe(true);
    await act(async () => { await result.current.install(); });
    expect(calls.count).toBe(1);
    expect(result.current.canInstall).toBe(false);
    await act(async () => { await result.current.install(); });
    expect(calls.count).toBe(1);
  });
});
