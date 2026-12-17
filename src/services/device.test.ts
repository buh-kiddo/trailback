import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { keepScreenOn } from './device.ts';

/** A minimal stand-in for the Screen Wake Lock API and page visibility. */
function fakeBrowser() {
  const state = { visible: true, held: 0, requests: 0 };
  const listeners = new Set<() => void>();
  const locks: { released: boolean; drop: () => void }[] = [];
  Object.defineProperty(globalThis, 'document', {
    configurable: true,
    value: {
      get visibilityState() {
        return state.visible ? 'visible' : 'hidden';
      },
      addEventListener: (_: string, f: () => void) => listeners.add(f),
      removeEventListener: (_: string, f: () => void) => listeners.delete(f),
    },
  });
  Object.defineProperty(globalThis, 'navigator', {
    configurable: true,
    value: {
      wakeLock: {
        request: async () => {
          state.requests += 1;
          state.held += 1;
          const onRelease: (() => void)[] = [];
          const lock = {
            released: false,
            addEventListener: (_: string, f: () => void) => onRelease.push(f),
            release: async () => {
              if (lock.released) return;
              lock.released = true;
              state.held -= 1;
              onRelease.forEach((f) => f());
            },
            drop: () => void lock.release(),
          };
          locks.push(lock);
          return lock;
        },
      },
    },
  });
  const setVisible = async (visible: boolean) => {
    state.visible = visible;
    if (!visible) locks.forEach((l) => l.drop()); // the browser releases it when hidden
    listeners.forEach((f) => f());
    await new Promise((r) => setTimeout(r, 0));
  };
  return { state, setVisible };
}

describe('keepScreenOn', () => {
  let browser: ReturnType<typeof fakeBrowser>;
  beforeEach(() => {
    browser = fakeBrowser();
  });

  it('takes the lock again after the page was hidden (switching apps)', async () => {
    const stop = keepScreenOn();
    await new Promise((r) => setTimeout(r, 0));
    assert.equal(browser.state.held, 1);
    await browser.setVisible(false);
    assert.equal(browser.state.held, 0);
    await browser.setVisible(true);
    assert.equal(browser.state.held, 1, 'screen kept on again');
    stop();
    await new Promise((r) => setTimeout(r, 0));
    assert.equal(browser.state.held, 0);
  });

  it('releases a lock that arrives after it was stopped', async () => {
    const stop = keepScreenOn();
    stop(); // before the request resolved
    await new Promise((r) => setTimeout(r, 0));
    assert.equal(browser.state.held, 0, 'no lock left holding the screen on');
    await browser.setVisible(false);
    await browser.setVisible(true);
    assert.equal(browser.state.requests, 1, 'stopped: no new requests');
  });
});
