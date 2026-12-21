// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';

const createCampaignWithParty = vi.hoisted(() => vi.fn());
const setActiveCampaign = vi.hoisted(() => vi.fn());
vi.mock('../../storage/repositories/campaignRepository', () => ({ createCampaignWithParty }));
vi.mock('./CampaignContext', () => ({ useCampaignContext: () => ({ setActiveCampaign }) }));
vi.mock('../../context/ToastContext', () => ({ useToast: () => ({ showToast: vi.fn() }) }));

import { CampaignCreateModal } from './CampaignCreateModal';

afterEach(() => { cleanup(); createCampaignWithParty.mockReset(); });

describe('CampaignCreateModal labels', () => {
  it('test_01_name_label_is_linked_to_the_input', () => {
    render(<CampaignCreateModal onClose={() => {}} />);
    expect(screen.getByLabelText(/name/i)).toBe(screen.getByPlaceholderText('Campaign name'));
  });

  it('test_02_description_label_is_linked_to_the_input', () => {
    render(<CampaignCreateModal onClose={() => {}} />);
    expect(screen.getByLabelText(/description/i)).toBe(screen.getByPlaceholderText('Brief description...'));
  });

  it('test_03_submitting_still_creates_the_campaign', async () => {
    createCampaignWithParty.mockResolvedValue({ campaign: { id: 'c1' } });
    render(<CampaignCreateModal onClose={() => {}} />);
    fireEvent.change(screen.getByLabelText(/name/i), { target: { value: 'Saga' } });
    fireEvent.submit(screen.getByLabelText(/name/i).closest('form')!);
    await waitFor(() => expect(createCampaignWithParty).toHaveBeenCalled());
  });
});
