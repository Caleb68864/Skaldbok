import { describe, expect, it, vi, beforeEach } from 'vitest';
import type { Note } from '../../types/note';
import type { Session } from '../../types/session';
import type { SessionTimelineSourceData } from '../session/sessionTimelineAdapter';
import { textToDoc } from '../notes/textToDoc';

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
const { buildRecap } = await import('./buildRecap');

const session: Session = {
  id: 's1', campaignId: 'c1', title: 'Session', status: 'ended', date: '2026-01-02', startedAt: '',
  schemaVersion: 1, createdAt: '', updatedAt: '',
};
const note = (id: string, title: string, type = 'generic', body: unknown = textToDoc('')): Note => ({
  id, campaignId: 'c1', title, type, body, status: 'active', pinned: false, schemaVersion: 1,
  createdAt: '2026-01-01T10:00:00.000Z', updatedAt: '', scope: 'campaign',
});
const log = note('log', 'Log', 'log', textToDoc('See [[Private target]] and [[Public deleted]].'));
const privateDeleted: Note = { ...note('private', 'Private target'), visibility: 'private', deletedAt: '2026-01-02T00:00:00.000Z' };
const privateLive: Note = { ...note('private-live', 'Live private target'), visibility: 'private' };
const publicDeleted: Note = { ...note('public-deleted', 'Public deleted'), deletedAt: '2026-01-02T00:00:00.000Z' };
const timelineData: SessionTimelineSourceData = { notes: [log], noteEncounterMap: {}, parentEncounterMap: {} };

beforeEach(() => {
  vi.resetAllMocks();
  mocks.getSessionById.mockResolvedValue(session);
  mocks.listBySession.mockResolvedValue([]);
  mocks.getNoteById.mockResolvedValue(undefined);
  mocks.getNotesByCampaign.mockImplementation(async (_campaignId: string, options?: { includeDeleted?: boolean }) =>
    options?.includeDeleted ? [log, privateDeleted, privateLive, publicDeleted] : [log, privateLive]);
  mocks.getLinksFrom.mockResolvedValue([]);
  mocks.loadSessionTimelineSourceData.mockResolvedValue(timelineData);
});

describe('recap handling for deleted private notes', () => {
  it('test_01_redacts_deleted_private_link', async () => {
    const data = await loadRecapSessionData('s1', 'c1');
    if (!data) throw new Error('Expected recap data');
    const markdown = buildRecap(data).markdown;
    expect(markdown).not.toContain('Private target');
    expect(markdown).toContain('[private note]');
  });

  it('test_02_still_redacts_live_private_link', async () => {
    const data = await loadRecapSessionData('s1', 'c1');
    if (!data) throw new Error('Expected recap data');
    expect(buildRecap({ ...data, timelineData: { ...timelineData, notes: [note('live-log', 'Live log', 'log', textToDoc('See [[Live private target]].'))] }, campaignNotes: [privateLive] }).markdown)
      .toContain('[private note]');
  });

  it('test_03_does_not_redact_deleted_public_link', async () => {
    const data = await loadRecapSessionData('s1', 'c1');
    if (!data) throw new Error('Expected recap data');
    expect(buildRecap(data).markdown).toContain('[[Public deleted]]');
  });

  it('test_04_deleted_note_content_is_not_recap_content', async () => {
    mocks.getNotesByCampaign.mockImplementation(async (_campaignId: string, options?: { includeDeleted?: boolean }) =>
      options?.includeDeleted ? [log, { ...privateDeleted, body: textToDoc('Deleted private body sentinel.') }, { ...publicDeleted, body: textToDoc('Deleted public body sentinel.') }] : [log]);
    const data = await loadRecapSessionData('s1', 'c1');
    if (!data) throw new Error('Expected recap data');
    const markdown = buildRecap(data).markdown;
    expect(markdown).not.toContain('Deleted private body sentinel.');
    expect(markdown).not.toContain('Deleted public body sentinel.');
  });
});
