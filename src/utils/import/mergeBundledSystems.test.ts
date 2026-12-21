import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { db } from '../../storage/db/client';
import type { BundleContents, BundleEnvelope } from '../../types/bundle';
import { resetDatabase } from '../../test-utils/resetDatabase';
import { mergeBundle } from './mergeEngine';

const SYSTEMS_ONLY = { selectedEntityTypes: new Set(['systems'] as Array<keyof BundleContents>) };

function makeBundle(systems: Array<Record<string, unknown>>): BundleEnvelope {
  return {
    version: 1,
    type: 'character',
    exportedAt: '2026-01-01T00:00:00.000Z',
    system: 'classic-fantasy',
    contents: { systems } as BundleContents,
  };
}

beforeEach(async () => {
  await resetDatabase();
});

describe('mergeBundle bundled systems', () => {
  it('test_01 skips a bundled ruleset into an empty database and reports it', async () => {
    const report = await mergeBundle(makeBundle([{ id: 'classic-fantasy', version: 9999 }]), SYSTEMS_ONLY);

    expect(await db.systems.get('classic-fantasy')).toBeUndefined();
    expect(report.skipped).toBe(1);
  });

  it('test_02 keeps the local copy of a bundled ruleset', async () => {
    await db.systems.put({ id: 'classic-fantasy', version: 1 } as never);

    const report = await mergeBundle(makeBundle([{ id: 'classic-fantasy', version: 9999 }]), SYSTEMS_ONLY);

    expect((await db.systems.get('classic-fantasy'))?.version).toBe(1);
    expect(report.skipped).toBe(1);
  });

  it('test_03 inserts a user-made ruleset', async () => {
    const report = await mergeBundle(makeBundle([{ id: 'community-system', version: 1 }]), SYSTEMS_ONLY);

    expect((await db.systems.get('community-system'))?.version).toBe(1);
    expect(report.inserted).toBe(1);
  });

  it('test_04 updates a user-made ruleset when the bundle version is higher', async () => {
    await db.systems.put({ id: 'community-system', version: 1 } as never);

    const report = await mergeBundle(makeBundle([{ id: 'community-system', version: 2 }]), SYSTEMS_ONLY);

    expect((await db.systems.get('community-system'))?.version).toBe(2);
    expect(report.updated).toBe(1);
  });
});
