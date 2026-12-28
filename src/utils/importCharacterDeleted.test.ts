import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { db } from '../storage/db/client';
import { createBlankCharacter } from '../features/characters/characterMappers';
import { importCharacter } from './importExport';

// Importing an old export of a character that has since been deleted must not
// overwrite the newer copy waiting in Trash.
beforeEach(async () => { await db.characters.clear(); });

describe('importCharacter and a deleted character with the same id', () => {
  it('keeps the deleted row and imports the file as a new character', async () => {
    const base = { ...createBlankCharacter('classic-fantasy'), id: 'char-1', name: 'Old export' };
    const file = new File([JSON.stringify(base)], 'c.json', { type: 'application/json' });
    await db.characters.put({ ...base, name: 'Newer, in Trash', deletedAt: '2026-02-01T00:00:00.000Z' } as never);

    const result = await importCharacter(file);

    expect(result.success).toBe(true);
    expect((await db.characters.get('char-1'))?.name).toBe('Newer, in Trash');
    expect(result.character?.id).not.toBe('char-1');
  });
});
