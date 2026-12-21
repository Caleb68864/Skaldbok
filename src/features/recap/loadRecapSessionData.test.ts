import { readFile } from 'node:fs/promises';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import type { Encounter } from '../../types/encounter';
import type { EntityLink } from '../../types/entityLink';
import type { Note } from '../../types/note';
import type { Session } from '../../types/session';
import type { SessionTimelineSourceData } from '../session/sessionTimelineAdapter';

const mocks = vi.hoisted(() => ({
  getSessionById: vi.fn(),
  listBySession: vi.fn(),
  getNoteById: vi.fn(),
  getNotesByCampaign: vi.fn(),
  getLinksFrom: vi.fn(),
  loadSessionTimelineSourceData: vi.fn(),
}));

vi.mock('../../storage/repositories/sessionRepository', () => ({ getSessionById: mocks.getSessionById }));
vi.mock('../../storage/repositories/encounterRepository', () => ({ listBySession: mocks.listBySession }));
vi.mock('../../storage/repositories/noteRepository', () => ({
  getNoteById: mocks.getNoteById,
  getNotesByCampaign: mocks.getNotesByCampaign,
}));
vi.mock('../../storage/repositories/entityLinkRepository', () => ({ getLinksFrom: mocks.getLinksFrom }));
vi.mock('../session/sessionTimelineAdapter', () => ({ loadSessionTimelineSourceData: mocks.loadSessionTimelineSourceData }));

const { loadRecapSessionData } = await import('./loadRecapSessionData');

const session = { id: 's1', campaignId: 'c1', title: 'Session', status: 'ended', date: '2026-01-02', startedAt: 'start', schemaVersion: 1, createdAt: 'created', updatedAt: 'updated' } as Session;
const encounter: Encounter = { id: 'e1', sessionId: 's1', campaignId: 'c1', title: 'Fight', type: 'combat', status: 'ended', tags: [], segments: [], participants: [], schemaVersion: 1, createdAt: 'created', updatedAt: 'updated' };
const note = (id: string, type = 'generic', status: 'active' | 'archived' = 'active', createdAt = '2026-01-01'): Note => ({
  id, campaignId: 'c1', title: id, type, body: null, status, pinned: false, schemaVersion: 1,
  createdAt, updatedAt: 'updated', scope: 'campaign',
});
const link = (toEntityId: string, toEntityType = 'note'): EntityLink => ({
  id: `${toEntityId}-link`, fromEntityId: 's1', fromEntityType: 'session', toEntityId, toEntityType,
  relationshipType: 'contains', schemaVersion: 1, createdAt: 'created', updatedAt: 'updated',
});
const emptyTimeline: SessionTimelineSourceData = { notes: [], noteEncounterMap: {}, parentEncounterMap: {} };

beforeEach(() => {
  vi.resetAllMocks();
  mocks.getSessionById.mockResolvedValue(session);
  mocks.listBySession.mockResolvedValue([encounter]);
  mocks.getNoteById.mockImplementation(async (id: string) => note(id));
  mocks.getNotesByCampaign.mockResolvedValue([]);
  mocks.getLinksFrom.mockResolvedValue([]);
  mocks.loadSessionTimelineSourceData.mockResolvedValue(emptyTimeline);
});

describe('loadRecapSessionData', () => {
  it('test_01_returns_null_for_unknown_session', async () => {
    mocks.getSessionById.mockResolvedValue(undefined);
    await expect(loadRecapSessionData('s1', 'c1')).resolves.toBeNull();
    expect(mocks.listBySession).not.toHaveBeenCalled();
  });

  it('test_02_returns_null_for_other_campaign', async () => {
    await expect(loadRecapSessionData('s1', 'other')).resolves.toBeNull();
    expect(mocks.listBySession).not.toHaveBeenCalled();
  });

  it('test_03_basic_shape', async () => {
    const encounters = [encounter];
    const timelineData = { ...emptyTimeline };
    mocks.listBySession.mockResolvedValue(encounters);
    mocks.loadSessionTimelineSourceData.mockResolvedValue(timelineData);
    const result = await loadRecapSessionData('s1', 'c1');
    expect(result).toMatchObject({ session, encounters, timelineData });
    expect(result?.session).toBe(session);
    expect(result?.encounters).toBe(encounters);
    expect(result?.timelineData).toBe(timelineData);
    expect(mocks.loadSessionTimelineSourceData).toHaveBeenCalledWith('s1', encounters);
  });

  it('test_04_linked_notes_resolved', async () => {
    mocks.getLinksFrom.mockResolvedValueOnce([link('n1'), link('n2'), link('e2', 'encounter')]);
    const result = await loadRecapSessionData('s1', 'c1');
    expect(result?.linkedNotes.map((item) => item.id)).toEqual(['n1', 'n2']);
  });

  it('test_05_linked_notes_skip_known_archived_missing', async () => {
    mocks.loadSessionTimelineSourceData.mockResolvedValue({ ...emptyTimeline, notes: [note('known')] });
    mocks.getLinksFrom.mockResolvedValueOnce([link('known'), link('archived'), link('missing'), link('archived')]);
    mocks.getNoteById.mockImplementation(async (id: string) => id === 'archived' ? note(id, 'generic', 'archived') : undefined);
    const result = await loadRecapSessionData('s1', 'c1');
    expect(result?.linkedNotes).toEqual([]);
    expect(mocks.getNoteById).toHaveBeenCalledTimes(2);
    expect(mocks.getNoteById).toHaveBeenCalledWith('archived');
    expect(mocks.getNoteById).toHaveBeenCalledWith('missing');
  });

  it('test_06_promotions', async () => {
    const older = note('log-old', 'log', 'active', '2026-01-01');
    const newer = note('log-new', 'log', 'active', '2026-01-02');
    const ordinary = note('ordinary', 'generic');
    mocks.loadSessionTimelineSourceData.mockResolvedValue({ ...emptyTimeline, notes: [newer, ordinary, older] });
    mocks.getLinksFrom.mockImplementation(async (id: string, relationship: string) => {
      if (relationship !== 'promoted_into') return [];
      if (id === 'log-old') return [link('target-a'), link('ignored', 'encounter')];
      if (id === 'log-new') return [link('target-b')];
      return [];
    });
    const result = await loadRecapSessionData('s1', 'c1');
    expect(result?.promotions).toEqual([
      { entryId: 'log-old', noteId: 'target-a' },
      { entryId: 'log-new', noteId: 'target-b' },
    ]);
    expect(mocks.getLinksFrom).toHaveBeenCalledWith('log-old', 'promoted_into');
    expect(mocks.getLinksFrom).toHaveBeenCalledWith('log-new', 'promoted_into');
    expect(mocks.getLinksFrom).not.toHaveBeenCalledWith('ordinary', 'promoted_into');
  });

  it('test_07_campaign_notes_include_private', async () => {
    const privateNote = { ...note('private'), visibility: 'private' } as Note;
    const campaignNotes = [privateNote];
    mocks.getNotesByCampaign.mockResolvedValue(campaignNotes);
    const result = await loadRecapSessionData('s1', 'c1');
    expect(result?.campaignNotes).toEqual(campaignNotes);
    expect(result?.campaignNotes[0]?.visibility).toBe('private');
  });

  it('test_08_repository_error_rejects', async () => {
    mocks.listBySession.mockRejectedValue(new Error('repository failed'));
    await expect(loadRecapSessionData('s1', 'c1')).rejects.toThrow('repository failed');
  });

  it('test_09_no_dexie_import', async () => {
    const source = await readFile(new URL('./loadRecapSessionData.ts', import.meta.url), 'utf8');
    expect(source).not.toMatch(/storage\/db|from ['"]dexie['"]/);
  });
});
