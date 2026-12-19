import { Logo } from '@regina/ui';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { HeroProposalPreview } from '../components/HeroProposalPreview';
import { ResourceConfigurator } from '../components/ResourceConfigurator';
import { WaitlistWizard } from '../components/WaitlistWizard';
import { CatalogueProvider } from '../context/CatalogueContext';
import { V2_PRERENDER_SNAPSHOT_PLANS } from '../lib/catalog-adapter';
import { AndroidBuildCloudPage } from '../pages/AndroidBuildCloudPage';
import { AuthPage } from '../pages/AuthPage';
import { DashboardPage } from '../pages/DashboardPage';
import { PricingPage } from '../pages/PricingPage';

describe('Deployfin Web UI', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.endsWith('/api/v2/catalog')) {
          return {
            ok: true,
            status: 200,
            json: async () => ({
              mode: 'simulation',
              is_simulation: true,
              kill_switch: false,
              currency: 'GBP',
              plans: V2_PRERENDER_SNAPSHOT_PLANS,
              templates: [
                {
                  slug: 'docker',
                  name: 'Docker Engine & Compose',
                  version: 'v2.0.0',
                  category: 'runtime',
                  pilot_enabled: true,
                  description: 'Docker',
                },
              ],
            }),
          };
        }
        if (url.endsWith('/api/v2/auth/me')) {
          return {
            ok: true,
            status: 200,
            json: async () => ({
              user: {
                id: 'u1',
                email: 'new-dev@example.co.uk',
                name: null,
                email_verified_at: null,
                platform_role: 'customer',
                mfa_enabled: false,
                mfa_verified: false,
              },
              organization: {
                id: 'o1',
                name: 'Personal Workspace',
                slug: 'personal-12345678',
                role: 'owner',
              },
              runtime_mode: 'simulation',
              kill_switch: false,
            }),
          };
        }
        if (url.endsWith('/api/v2/ssh-keys')) {
          return { ok: true, status: 200, json: async () => ({ ssh_keys: [] }) };
        }
        if (url.endsWith('/api/v2/orders')) {
          return { ok: true, status: 200, json: async () => ({ orders: [] }) };
        }
        if (url.endsWith('/api/v2/servers')) {
          return { ok: true, status: 200, json: async () => ({ servers: [] }) };
        }
        if (url.endsWith('/api/v2/org/members')) {
          return { ok: true, status: 200, json: async () => ({ members: [] }) };
        }
        if (url.endsWith('/api/v2/support/tickets')) {
          return { ok: true, status: 200, json: async () => ({ tickets: [] }) };
        }
        if (url.endsWith('/waitlist')) {
          return {
            ok: true,
            status: 201,
            json: async () => ({
              status: 'created',
              deduplicated: false,
              lead_id: 'lead-12345678-test',
              configuration_id: null,
              feedback_id: null,
              privacy_notice_version: '2026-12-v1',
              marketing_consent: false,
              message: 'Your early-access interest has been recorded.',
            }),
          };
        }
        return {
          ok: false,
          status: 503,
          json: async () => ({}),
        };
      }),
    );
  });

  it('renders Logo symbol-only at 16px and with wordmark at 32px', () => {
    const { rerender } = render(<Logo size={16} />);
    expect(screen.queryByText('Deployfin')).not.toBeInTheDocument();

    rerender(<Logo size={32} />);
    expect(screen.getByText('Deployfin')).toBeInTheDocument();
  });

  it('toggles Starter and Developer proposals in HeroProposalPreview and expands details', () => {
    render(
      <MemoryRouter>
        <HeroProposalPreview />
      </MemoryRouter>,
    );

    expect(screen.getByText('2 vCPU · 4 GB RAM · 40 GB SSD')).toBeInTheDocument();
    expect(screen.getByText('£14.99 / month')).toBeInTheDocument();
    expect(screen.getByText('Within budget')).toBeInTheDocument();

    const detail = screen.getByText(/Example only\. Backups and IPv4 excluded/i);
    expect(detail).not.toBeVisible();

    fireEvent.click(screen.getByRole('button', { name: /Review example/i }));
    expect(detail).toBeVisible();
    expect(screen.getByRole('button', { name: /Hide details/i })).toHaveAttribute(
      'aria-expanded',
      'true',
    );

    fireEvent.click(screen.getByRole('button', { name: /Try Developer/i }));
    expect(screen.getByText('4 vCPU · 8 GB RAM · 80 GB SSD')).toBeInTheDocument();
    expect(screen.getByText('£24.99 / month')).toBeInTheDocument();
    expect(screen.getByText('Over budget')).toBeInTheDocument();
  });

  it('loads corrected V2 VPS disk capacities (40/80/160 GB) on PricingPage and handles API outage with Retry', async () => {
    render(
      <MemoryRouter>
        <CatalogueProvider>
          <PricingPage />
        </CatalogueProvider>
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText('40 GB SSD')).toBeInTheDocument();
    });
    expect(screen.getByText('80 GB SSD')).toBeInTheDocument();
    expect(screen.getByText('160 GB SSD')).toBeInTheDocument();
    expect(screen.queryByText('50 GB SSD')).not.toBeInTheDocument();

    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({
        ok: false,
        status: 503,
        json: async () => ({ message: 'Catalogue backend down' }),
      })),
    );

    render(
      <MemoryRouter>
        <CatalogueProvider>
          <PricingPage />
        </CatalogueProvider>
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText(/Cloud VPS catalogue temporarily unavailable/i)).toBeInTheDocument();
    });
    expect(screen.getByRole('button', { name: /Retry catalogue/i })).toBeInTheDocument();
  });

  it('calculates default V1 configurator estimate at £24.99', async () => {
    render(
      <MemoryRouter>
        <CatalogueProvider>
          <ResourceConfigurator navigateToWaitlistOnSave={false} />
        </CatalogueProvider>
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText('£24.99')).toBeInTheDocument();
    });
  });

  it('preserves user inputs across waitlist wizard steps and confirms only after persistence', async () => {
    render(
      <MemoryRouter>
        <CatalogueProvider>
          <WaitlistWizard />
        </CatalogueProvider>
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByLabelText(/Work or developer email/i)).toBeInTheDocument();
    });

    fireEvent.change(screen.getByLabelText(/Work or developer email/i), {
      target: { value: 'engineer@ukcloud.co.uk' },
    });
    fireEvent.change(screen.getByLabelText(/^Name/i), {
      target: { value: 'Sam' },
    });
    fireEvent.click(screen.getByRole('checkbox', { name: /I acknowledge the/i }));
    fireEvent.click(screen.getByRole('button', { name: /Continue/i }));

    expect(screen.getByText(/Step 2 of 4/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Back/i }));
    expect(screen.getByLabelText(/Work or developer email/i)).toHaveValue('engineer@ukcloud.co.uk');
    expect(screen.getByLabelText(/^Name/i)).toHaveValue('Sam');

    fireEvent.click(screen.getByRole('button', { name: /Continue/i }));
    fireEvent.click(screen.getByRole('button', { name: /Skip step/i }));
    fireEvent.click(screen.getByLabelText('Immediately'));
    fireEvent.click(screen.getByRole('button', { name: /Continue/i }));
    fireEvent.click(screen.getByRole('button', { name: /Complete Early-Access Registration/i }));

    await waitFor(() => {
      expect(screen.getByText(/You are on the early-access list/i)).toBeInTheDocument();
    });
  });

  it('renders Android Build Cloud illustrative CLI without claiming live builds', async () => {
    render(
      <MemoryRouter>
        <CatalogueProvider>
          <AndroidBuildCloudPage />
        </CatalogueProvider>
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText(/deployfin login/i)).toBeInTheDocument();
    });
    expect(screen.getByText(/deployfin build assembleDebug/i)).toBeInTheDocument();
    expect(screen.getByText(/No remote builds are executed/i)).toBeInTheDocument();
  });

  it('V2.1 QA-01..04: renders minimal 2-field registration without name, org, SSH, plan, or card fields', () => {
    render(
      <MemoryRouter initialEntries={['/auth?mode=register']}>
        <CatalogueProvider>
          <AuthPage />
        </CatalogueProvider>
      </MemoryRouter>,
    );

    expect(screen.getByText(/Create your Deployfin account/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/Email address/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/Account password/i)).toBeInTheDocument();
    expect(screen.queryByLabelText(/Your name/i)).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/Organisation/i)).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/SSH/i)).not.toBeInTheDocument();

    // Password visibility toggle works
    const pwInput = screen.getByLabelText(/Account password/i);
    expect(pwInput).toHaveAttribute('type', 'password');
    fireEvent.click(screen.getByRole('button', { name: /Show password/i }));
    expect(pwInput).toHaveAttribute('type', 'text');

    // Separate required terms and optional marketing checkboxes
    expect(screen.getByRole('checkbox', { name: /I accept the workspace Terms/i })).not.toBeChecked();
    expect(screen.getByRole('checkbox', { name: /Optional: send me product updates/i })).not.toBeChecked();
    expect(screen.getByRole('link', { name: /Join the V1 early-access waitlist instead/i })).toBeInTheDocument();
  });

  it('V2.1 QA-05, QA-06, QA-13: shows welcome state without empty metrics, preserves plan suggestion, and clears secrets when switching access method', async () => {
    render(
      <MemoryRouter initialEntries={['/dashboard?plan=developer']}>
        <DashboardPage />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText(/What would you like to build\?/i)).toBeInTheDocument();
    });

    // Empty welcome hides empty metrics strip, shows both creation choices, unverified reminder, and editable plan suggestion
    expect(screen.queryByText(/Monthly simulated spend/i)).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Create with AI/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Configure manually/i })).toBeInTheDocument();
    expect(screen.getByText(/Verify your email address before creating infrastructure/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Resend verification link/i })).toBeInTheDocument();
    expect(screen.getByText(/Suggested plan from Pricing/i)).toBeInTheDocument();

    // Open wizard manually -> Step 1 -> Step 2 Access -> enter custom password -> switch to SSH key -> back to password: secret must be cleared!
    fireEvent.click(screen.getByRole('button', { name: /Configure manually/i }));
    fireEvent.click(screen.getByRole('button', { name: /Continue to Access/i }));

    fireEvent.click(screen.getByRole('button', { name: /Set my own password/i }));
    const customPw = screen.getByLabelText(
      /Server password \(separate from your account password\)/i,
    );
    fireEvent.change(customPw, { target: { value: 'Tr7#kM9!vQ2$xL8pZ4' } });
    expect(customPw).toHaveValue('Tr7#kM9!vQ2$xL8pZ4');

    // Switch to SSH public key
    fireEvent.click(screen.getByRole('radio', { name: /SSH public key/i }));
    expect(
      screen.queryByLabelText(/Server password \(separate from your account password\)/i),
    ).not.toBeInTheDocument();

    // Switch back to Server password -> password mode reset to generate & custom password wiped
    fireEvent.click(screen.getByRole('radio', { name: /Server password/i }));
    fireEvent.click(screen.getByRole('button', { name: /Set my own password/i }));
    expect(
      screen.getByLabelText(/Server password \(separate from your account password\)/i),
    ).toHaveValue('');
  });
});
