import { describe, expect, it, vi } from 'vitest';

import {
  ModelCeilingReached,
  meterModelSpend,
  noteModelCost,
  refuseAtModelCeiling,
  refusedAtModelCeiling,
} from './model-spend-meter.js';

describe('model-spend-meter fail-closed ceiling', () => {
  it('fails closed when atCeiling rejects and caches the refusal for the rest of the work', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const log = vi.spyOn(console, 'log').mockImplementation(() => {});
    const spent = vi.fn(async () => {});
    const atCeiling = vi.fn(async () => {
      throw new Error('db connection dropped');
    });

    try {
      await meterModelSpend(
        async () => {
          await expect(refuseAtModelCeiling()).rejects.toBeInstanceOf(ModelCeilingReached);
          expect(refusedAtModelCeiling()).toBe(true);
          // Second call uses the cached verdict and does not re-query the DB.
          await expect(refuseAtModelCeiling()).rejects.toBeInstanceOf(ModelCeilingReached);
          // Any cost reported after refusal is ignored.
          noteModelCost(0.5, 'received');
        },
        spent,
        atCeiling,
      );

      expect(atCeiling).toHaveBeenCalledTimes(1);
      expect(spent).not.toHaveBeenCalled();
      expect(warn).toHaveBeenCalled();
    } finally {
      warn.mockRestore();
      log.mockRestore();
    }
  });

  it('allows work under the ceiling and reports accumulated micros', async () => {
    const spent = vi.fn(async () => {});
    const atCeiling = vi.fn(async () => false);

    await meterModelSpend(
      async () => {
        await expect(refuseAtModelCeiling()).resolves.toBeUndefined();
        expect(refusedAtModelCeiling()).toBe(false);
        noteModelCost(0.0025, 'received');
      },
      spent,
      atCeiling,
    );

    expect(atCeiling).toHaveBeenCalledTimes(1);
    expect(spent).toHaveBeenCalledWith(2500);
  });
});
