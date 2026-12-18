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
              templates: [],
            }),
          };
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

    // Verify API outage shows explicit unavailability & Retry button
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

  it('renders AuthPage separating Sign In / Create Account with synthetic-credentials warning and V1 waitlist separation', async () => {
    render(
      <MemoryRouter>
        <AuthPage />
      </MemoryRouter>,
    );

    expect(screen.getByText(/Create a Deployfin workspace account/i)).toBeInTheDocument();
    expect(screen.getByText(/Simulation demo — use synthetic credentials only/i)).toBeInTheDocument();
    expect(
      screen.getByText(/V1 waitlist signups never create accounts automatically/i),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('link', { name: /Join the V1 early-access waitlist instead/i }),
    ).toBeInTheDocument();
  });
});
