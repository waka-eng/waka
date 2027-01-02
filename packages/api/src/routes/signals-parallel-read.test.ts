import { setImmediate as nextTick } from 'node:timers/promises';
import { describe, expect, it } from 'vitest';

import { listProfileSignals } from './signals.js';

describe('listProfileSignals parallel read', () => {
  it('issues the signals query and profiles lookup concurrently when includeInspirationIds is true', async () => {
    const events: string[] = [];
    let releaseSignals!: () => void;
    let releaseProfile!: () => void;
    const signalsGate = new Promise<void>((resolve) => { releaseSignals = resolve; });
    const profileGate = new Promise<void>((resolve) => { releaseProfile = resolve; });

    let call = 0;
    const fakeDb = {
      select: () => {
        call += 1;
        if (call === 1) {
          events.push('signals:start');
          return {
            from: () => ({
              where: () => ({
                orderBy: () => ({
                  limit: async () => {
                    await signalsGate;
                    events.push('signals:end');
                    return [];
                  },
                }),
              }),
            }),
          };
        }
        events.push('profile:start');
        return {
          from: () => ({
            where: () => ({
              limit: async () => {
                await profileGate;
                events.push('profile:end');
                return [{ type: 'human' }];
              },
            }),
          }),
        };
      },
    };

    const run = listProfileSignals(fakeDb as never, {
      profileId: '22222222-2222-4222-8222-222222222222',
      limit: 50,
      includeInspirationIds: true,
    });

    // `together(...)` yields one setImmediate turn between pieces to preserve
    // wire ordering; both queries start before either resolves.
    await nextTick();
    expect(events).toEqual(['signals:start', 'profile:start']);
    releaseProfile();
    releaseSignals();
    await expect(run).resolves.toEqual([]);
  });

  it('skips the profiles lookup when includeInspirationIds is false', async () => {
    let calls = 0;
    const fakeDb = {
      select: () => {
        calls += 1;
        return {
          from: () => ({
            where: () => ({
              orderBy: () => ({
                limit: async () => [],
              }),
            }),
          }),
        };
      },
    };

    await expect(
      listProfileSignals(fakeDb as never, {
        profileId: '22222222-2222-4222-8222-222222222222',
        limit: 50,
        includeInspirationIds: false,
      }),
    ).resolves.toEqual([]);
    expect(calls).toBe(1);
  });
});
