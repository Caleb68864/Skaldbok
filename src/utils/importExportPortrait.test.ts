import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as characterRepository from '../storage/repositories/characterRepository';
import { db } from '../storage/db/client';
import { createBlankCharacter } from '../features/characters/characterMappers';
import { characterExportJson, importCharacter } from './importExport';
import { savePortrait, getPortrait } from '../storage/repositories/portraitRepository';

// A portrait set since H8 lives in the portraits table; the library export used to
// write only its id, and a re-import shared that id with the original.
const PNG = Uint8Array.from([137, 80, 78, 71, 13, 10, 26, 10]);

async function exportedFile(character: Parameters<typeof characterExportJson>[0]): Promise<File> {
  return new File([await characterExportJson(character)], 'c.skaldbok.json', { type: 'application/json' });
}

beforeEach(async () => {
  await db.characters.clear();
  await db.portraits.clear();
});

describe('library character export and import with a stored portrait', () => {
  it('carries the portrait in the file and gives a re-imported copy its own portrait row', async () => {
    const original = { ...createBlankCharacter('classic-fantasy'), id: 'char-1', name: 'Hero' };
    const portraitId = await savePortrait('char-1', new Blob([PNG], { type: 'image/png' }));
    await db.characters.put({ ...original, portraitId } as never);

    const file = await exportedFile({ ...original, portraitId });
    const written = JSON.parse(await file.text()) as { portraitId?: string; portraitUri?: string };
    expect(written.portraitId).toBeUndefined();
    expect(written.portraitUri).toMatch(/^data:image\/png;base64,/);

    const result = await importCharacter(file);
    expect(result.success).toBe(true);
    const copy = result.character!;
    expect(copy.id).not.toBe('char-1');
    expect(copy.portraitId).not.toBe(portraitId);
    expect(copy.portraitUri).toMatch(/^data:image\/png;base64,/);
  });

  it('an old-format file naming a local portrait id imports with a copy, not the shared row', async () => {
    const original = { ...createBlankCharacter('classic-fantasy'), id: 'char-1', name: 'Hero' };
    const portraitId = await savePortrait('char-1', new Blob([PNG], { type: 'image/png' }));
    const file = new File([JSON.stringify({ ...original, portraitId })], 'old.json', { type: 'application/json' });

    const result = await importCharacter(file);
    const copy = result.character!;
    expect(copy.portraitId).toBeTruthy();
    expect(copy.portraitId).not.toBe(portraitId);
    expect(await getPortrait(portraitId)).toBeDefined();
    expect((await getPortrait(copy.portraitId!))?.characterId).toBe(copy.id);
  });

  it('leaves no portrait copy behind when the character could not be saved', async () => {
    const original = { ...createBlankCharacter('classic-fantasy'), id: 'char-1', name: 'Hero' };
    const portraitId = await savePortrait('char-1', new Blob([PNG], { type: 'image/png' }));
    const file = new File([JSON.stringify({ ...original, portraitId })], 'old.json', { type: 'application/json' });
    const save = vi.spyOn(characterRepository, 'save').mockRejectedValueOnce(new Error('disk full'));

    const result = await importCharacter(file);

    expect(result.success).toBe(false);
    expect((await db.portraits.toArray()).filter((row) => !row.deletedAt)).toHaveLength(1);
    save.mockRestore();
  });
});
