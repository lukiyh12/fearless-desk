import { describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import App from '../App';
import { createApiClient, type FearlessApiClient } from '../api/client';
import { SYNTHETIC_CHAMPIONS, SYNTHETIC_COVERAGE, SYNTHETIC_TEAMS } from '../data/demoData';
import {
  computeTeamScoutingLocally,
  evaluateDraftLocally,
  generateBriefLocally,
} from '../engine/localEvaluator';

function makeMockClient(dataSource: 'grid_local' | 'synthetic_demo' = 'synthetic_demo'): FearlessApiClient {
  return {
    getHealth: vi.fn().mockResolvedValue({
      status: 'ok',
      data_source: dataSource,
      coverage: SYNTHETIC_COVERAGE,
    }),
    getTeams: vi.fn().mockResolvedValue(SYNTHETIC_TEAMS),
    getTeamScouting: vi.fn().mockImplementation(async (teamId: string) => {
      const team = SYNTHETIC_TEAMS.find((t) => t.team_id === teamId) ?? SYNTHETIC_TEAMS[0];
      return computeTeamScoutingLocally(team);
    }),
    getChampions: vi.fn().mockResolvedValue(SYNTHETIC_CHAMPIONS),
    evaluateDraft: vi.fn().mockImplementation(async (req) =>
      evaluateDraftLocally(req, SYNTHETIC_TEAMS, SYNTHETIC_CHAMPIONS),
    ),
    exportBrief: vi.fn().mockImplementation(async (req) =>
      generateBriefLocally(req, SYNTHETIC_TEAMS, SYNTHETIC_CHAMPIONS),
    ),
  };
}

describe('FearlessDesk Coaching War Room', () => {
  it('navigates draft games by keyboard and opens and dismisses the shortcuts guide', async () => {
    const user = userEvent.setup();
    render(<App client={makeMockClient()} initialTab="draft" />);
    await user.keyboard('5');
    expect(screen.getByRole('tab', { name: /^G5/ })).toHaveAttribute('aria-selected', 'true');
    await user.keyboard(']');
    expect(screen.getByRole('tab', { name: /^G5/ })).toHaveAttribute('aria-selected', 'true');
    await user.keyboard('[BracketLeft]');
    expect(screen.getByRole('tab', { name: /^G4/ })).toHaveAttribute('aria-selected', 'true');

    await user.click(screen.getByRole('button', { name: 'BO3' }));
    await user.keyboard('5?');
    expect(screen.getByRole('tab', { name: /^G3/ })).toHaveAttribute('aria-selected', 'true');
    const guide = screen.getByRole('dialog', { name: 'Draft keyboard shortcuts' });
    expect(within(guide).getByRole('button', { name: 'Close shortcuts' })).toHaveFocus();
    expect(guide).toHaveTextContent('1–3');
    await user.keyboard('{Escape}');
    expect(guide).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Draft keyboard shortcuts' })).toHaveFocus();

    await user.click(screen.getByTestId('blue-pick-0'));
    const search = within(screen.getByRole('dialog')).getByRole('textbox');
    await user.type(search, '1?');
    expect(search).toHaveValue('1?');
    expect(screen.getByRole('tab', { name: /^G3/ })).toHaveAttribute('aria-selected', 'true');
    expect(screen.queryByRole('dialog', { name: 'Draft keyboard shortcuts' })).not.toBeInTheDocument();
  });

  it('keeps demo data usable when bootstrap fails and retries over the API', async () => {
    const user = userEvent.setup();
    const fetchMock = vi.spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(new Response(null, { status: 503 }))
      .mockImplementation(async (input, init) => {
        const url = String(input);
        if (url.endsWith('/api/draft/evaluate')) {
          return Response.json(evaluateDraftLocally(JSON.parse(String(init?.body)), SYNTHETIC_TEAMS, []));
        }
        const payload = url.endsWith('/api/health')
          ? { status: 'ok', data_source: 'grid_local', coverage: SYNTHETIC_COVERAGE }
          : url.endsWith('/api/teams') ? SYNTHETIC_TEAMS : [];
        return Response.json(payload);
      });
    try {
      render(<App client={createApiClient('https://api.example')} initialTab="draft" />);
      expect(screen.getByText(/checking for API data/i)).toBeInTheDocument();
      expect(await screen.findByRole('alert')).toHaveTextContent('synthetic demo data');
      expect(screen.getByTestId('blue-pick-0')).toBeEnabled();
      await user.click(screen.getByRole('button', { name: 'Retry API' }));
      await screen.findByText('Live GRID Cache');
      expect(fetchMock.mock.calls.filter(([input]) => String(input).endsWith('/api/health'))).toHaveLength(2);
      await user.click(screen.getByTestId('blue-pick-0'));
      expect(screen.getByText('No champions are available in the current dataset.')).toBeInTheDocument();
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    } finally {
      fetchMock.mockRestore();
    }
  });

  it('reports live draft analysis failures without hiding the current draft', async () => {
    const user = userEvent.setup();
    const client = makeMockClient('grid_local');
    vi.mocked(client.evaluateDraft).mockRejectedValueOnce(new Error('API offline'));
    render(<App client={client} initialTab="draft" />);
    expect(await screen.findByRole('alert')).toHaveTextContent('Showing local analysis instead.');
    await user.keyboard('2');
    expect(screen.getByRole('tab', { name: /^G2/ })).toHaveAttribute('aria-selected', 'true');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('validates same-team matchups without retrying or exporting them', async () => {
    const user = userEvent.setup();
    const client = makeMockClient('grid_local');
    const [blue, red] = SYNTHETIC_TEAMS;
    render(<App client={client} initialTab="draft" />);
    await waitFor(() => expect(client.evaluateDraft).toHaveBeenCalledTimes(1));
    await user.selectOptions(screen.getByRole('combobox', { name: 'Red side team' }), blue.team_id);

    expect(screen.getByRole('alert')).toHaveTextContent('Pick two different teams for Blue and Red.');
    expect(screen.queryByRole('button', { name: 'Retry API' })).not.toBeInTheDocument();
    expect(client.evaluateDraft).toHaveBeenCalledTimes(1);

    await user.click(screen.getByRole('button', { name: 'Match Prep Export' }));
    expect(screen.getByRole('alert')).toHaveTextContent('in the Fearless Draft War Room');
    expect(client.exportBrief).not.toHaveBeenCalled();
    expect(client.evaluateDraft).toHaveBeenCalledTimes(1);

    await user.click(screen.getByRole('button', { name: 'Fearless Draft War Room' }));
    await user.selectOptions(screen.getByRole('combobox', { name: 'Red side team' }), red.team_id);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(client.evaluateDraft).toHaveBeenCalledTimes(2);
    expect(client.evaluateDraft).toHaveBeenLastCalledWith(expect.objectContaining({ red_team_id: red.team_id }));
  });

  it('shows an empty-state instead of demo teams when the API returns none', async () => {
    const client = makeMockClient('grid_local');
    vi.mocked(client.getTeams).mockResolvedValue([]);
    render(<App client={client} initialTab="draft" />);
    expect(await screen.findByRole('heading', { name: 'No team data available' })).toBeInTheDocument();
    expect(screen.queryByTestId('blue-pick-0')).not.toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('shows Demo Data (Synthetic) badge by default and Live GRID Cache when backend reports grid_local', async () => {
    const offlineClient = makeMockClient('synthetic_demo');
    const { unmount } = render(<App client={offlineClient} />);
    expect(await screen.findByTestId('data-mode-badge')).toHaveTextContent('Demo Data (Synthetic)');
    unmount();

    const liveClient = makeMockClient('grid_local');
    render(<App client={liveClient} />);
    expect(await screen.findByTestId('data-mode-badge')).toHaveTextContent('Live GRID Cache');
  });

  it('disables Fearless-locked champions from prior games inside the champion drawer', async () => {
    const user = userEvent.setup();
    render(<App client={makeMockClient()} initialTab="draft" />);

    // Sample Bo5 starts on G3 where G1 picks (e.g. Ambessa, Skarner, Orianna) are locked
    const lockedStrip = await screen.findByTestId('fearless-locked-strip');
    expect(lockedStrip).toHaveTextContent('20 LOCKED');
    expect(lockedStrip).toHaveTextContent('Ambessa');
    expect(lockedStrip).toHaveTextContent('Orianna');

    // Click empty Blue Pick 1 (TOP) slot to open searchable champion drawer
    await user.click(screen.getByTestId('blue-pick-0'));

    const dialog = screen.getByRole('dialog');
    // Ambessa is a TOP champion picked in Game 1 -> must be disabled & crossed out
    const ambessaBtn = within(dialog).getByTestId('drawer-champ-Ambessa');
    expect(ambessaBtn).toBeDisabled();
    expect(ambessaBtn).toHaveTextContent('LOCKED G1');

    // Aatrox was NOT picked in G1/G2 -> must be enabled and selectable
    const aatroxBtn = within(dialog).getByTestId('drawer-champ-Aatrox');
    expect(aatroxBtn).toBeEnabled();
    await user.click(aatroxBtn);

    expect(screen.getByTestId('blue-pick-0')).toHaveTextContent('Aatrox');
  });

  it('switches games (G1-G5) and updates Fearless locked counts and Bo3/Bo5 series tabs', async () => {
    const user = userEvent.setup();
    render(<App client={makeMockClient()} initialTab="draft" />);

    // Default Bo5 on G3 has 20 locked champs (10 from G1 + 10 from G2)
    expect(screen.getByTestId('fearless-locked-strip')).toHaveTextContent('20 LOCKED');

    // Switch to G2 -> only G1 picks (10) are locked
    await user.click(screen.getByRole('tab', { name: /G2/i }));
    expect(screen.getByTestId('fearless-locked-strip')).toHaveTextContent('10 LOCKED');

    // Switch to G1 -> 0 locked
    await user.click(screen.getByRole('tab', { name: /G1/i }));
    expect(screen.getByTestId('fearless-locked-strip')).toHaveTextContent('0 LOCKED');

    // Switch to G5 in Bo5, then switch format to Bo3 -> G4/G5 disappear and active game clamps to G3
    await user.click(screen.getByRole('tab', { name: /G5/i }));
    expect(screen.getByRole('tab', { name: /G5/i })).toHaveAttribute('aria-selected', 'true');

    await user.click(screen.getByRole('button', { name: 'BO3' }));
    expect(screen.queryByRole('tab', { name: /G4/i })).not.toBeInTheDocument();
    expect(screen.getByRole('tab', { name: /G3/i })).toHaveAttribute('aria-selected', 'true');
  });

  it('applies a top-5 recommendation to the next open ban or pick slot with 1 click', async () => {
    const user = userEvent.setup();
    render(<App client={makeMockClient()} initialTab="draft" />);

    // In sample G3, Blue Bans 3..5 (index 2..4) are empty.
    expect(screen.getByTestId('blue-ban-2')).toHaveTextContent('+ Ban');

    const applyButtons = screen.getAllByRole('button', { name: /Apply to slot/i });
    expect(applyButtons.length).toBeGreaterThan(0);

    await user.click(applyButtons[0]);

    // Slot blue-ban-2 should now be populated (no longer '+ Ban')
    expect(screen.getByTestId('blue-ban-2')).not.toHaveTextContent('+ Ban');
    expect(screen.getByRole('status')).toHaveTextContent(/Applied .+ to Blue Ban 3/i);

    // Switch to Picks tab and apply top pick recommendation
    await user.click(screen.getByRole('button', { name: /Picks \(/i }));
    expect(screen.getByTestId('blue-pick-0')).toHaveTextContent('Select champion...');

    const pickApplyButtons = screen.getAllByRole('button', { name: /Apply to slot/i });
    await user.click(pickApplyButtons[0]);

    // Since Blue has 3 picks and Red has 2 picks in G3, Red's next open slot (red-pick-1) fills first
    expect(screen.getByRole('status')).toHaveTextContent(/Applied .+ to (Blue|Red) Pick/i);
  });

  it('renders formatted Stage Coach Brief and raw Markdown export with Copy & Print actions', async () => {
    const user = userEvent.setup();
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText },
      configurable: true,
    });

    render(<App client={makeMockClient()} initialTab="export" />);

    const formatted = await screen.findByTestId('formatted-brief-preview');
    expect(formatted).toHaveTextContent('Cloud9 Kia (Blue) vs Team Liquid (Red)');
    expect(formatted).toHaveTextContent('1. Macro Scouting Snapshot');
    expect(formatted).toHaveTextContent('2. Fearless Locks & Game 3 Board');
    expect(formatted).toHaveTextContent('3. Priority Ban & Pick Tree');

    // Switch to Raw Markdown view and verify headings & table
    await user.click(screen.getByRole('button', { name: /Raw Markdown/i }));
    const rawPre = screen.getByTestId('raw-markdown-preview');
    expect(rawPre).toHaveTextContent('# FearlessDesk Stage Coach Brief');
    expect(rawPre).toHaveTextContent('## 1. Macro Scouting Comparison');
    expect(rawPre).toHaveTextContent('## 3. Fearless Draft State (Game 3)');
    expect(rawPre).toHaveTextContent('Fearless Locked Champions (20)');

    // Copy Markdown
    await user.click(screen.getByRole('button', { name: /Copy Markdown/i }));
    expect(writeText).toHaveBeenCalledTimes(1);
    expect(writeText.mock.calls[0][0]).toContain('# FearlessDesk Stage Coach Brief');
  });

  it('allows inspecting a player champion in Scouting Dossier and switching side filter', async () => {
    const user = userEvent.setup();
    render(<App client={makeMockClient()} initialTab="scouting" />);

    // Click Rumble in Thanatos's pool
    await user.click(screen.getByRole('button', { name: /Rumble/i }));
    const inspector = screen.getByTestId('champion-inspector');
    expect(inspector).toHaveTextContent('Thanatos (TOP)');
    expect(inspector).toHaveTextContent('Rumble');
    expect(inspector).toHaveTextContent('n=8 games');

    // Switch side filter to Blue
    const blueBtn = screen.getByRole('button', { name: /Blue \(n=18\)/i });
    await user.click(blueBtn);
    expect(blueBtn).toHaveAttribute('aria-pressed', 'true');
  });

  it('reconciles win probability factors cleanly with blue_pct - 50 and detects CRITICAL depletion', () => {
    // Lock all 4 of UmTi's comfort junglers (Maokai, Sejuani, Skarner, Vi)
    const result = evaluateDraftLocally(
      {
        format: 'bo5',
        game_number: 4,
        blue_team_id: 'c9-kia',
        red_team_id: 'team-liquid',
        prior_games_picks: [['Maokai', 'Sejuani'], ['Skarner', 'Vi']],
        blue_bans: [],
        red_bans: [],
        blue_picks: ['Rumble', 'Viego'],
        red_picks: ["K'Sante"],
      },
      SYNTHETIC_TEAMS,
      SYNTHETIC_CHAMPIONS,
    );

    const umtiAlert = result.depletion_alerts.find(
      (a) => a.team_id === 'team-liquid' && a.role === 'JGL',
    );
    expect(umtiAlert).toBeDefined();
    expect(umtiAlert?.status).toBe('CRITICAL');
    expect(umtiAlert?.remaining_comfort_count).toBe(0);

    const factorSum = result.win_probability.factors.reduce((acc, f) => acc + f.impact_pct, 0);
    const expectedBlue = Math.max(15, Math.min(85, 50 + factorSum));
    expect(Math.abs(result.win_probability.blue_pct - expectedBlue)).toBeLessThanOrEqual(0.2);
    expect(Math.round((result.win_probability.blue_pct + result.win_probability.red_pct) * 10) / 10).toBe(100);
  });
});
