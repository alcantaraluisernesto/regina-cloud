import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ResourceConfigurator } from '../components/ResourceConfigurator';
import { WaitlistWizard } from '../components/WaitlistWizard';
import { CatalogueProvider } from '../context/CatalogueContext';
import { AndroidBuildCloudPage } from '../pages/AndroidBuildCloudPage';
import { AuthPage } from '../pages/AuthPage';

describe('Regina Cloud Web UI', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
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

  it('calculates default Developer + Backup configurator price at £24.99', async () => {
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

  it('preserves user inputs across forward/backward steps and confirms only after persistence', async () => {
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

    // Step 1
    fireEvent.change(screen.getByLabelText(/Work or developer email/i), {
      target: { value: 'engineer@ukcloud.co.uk' },
    });
    fireEvent.change(screen.getByLabelText(/^Name/i), {
      target: { value: 'Sam' },
    });
    fireEvent.click(screen.getByRole('checkbox', { name: /I acknowledge the/i }));
    fireEvent.click(screen.getByRole('button', { name: /Continue/i }));

    // Step 2 -> back to Step 1 -> verify preservation
    expect(screen.getByText(/Step 2 of 4/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Back/i }));
    expect(screen.getByLabelText(/Work or developer email/i)).toHaveValue('engineer@ukcloud.co.uk');
    expect(screen.getByLabelText(/^Name/i)).toHaveValue('Sam');

    // Forward to Step 2 -> Skip to Step 3 -> Select intent -> Step 4 -> Submit
    fireEvent.click(screen.getByRole('button', { name: /Continue/i }));
    fireEvent.click(screen.getByRole('button', { name: /Skip step/i }));
    expect(screen.getByText(/When would you be ready to purchase this service/i)).toBeInTheDocument();
    fireEvent.click(screen.getByLabelText('Immediately'));
    fireEvent.click(screen.getByRole('button', { name: /Continue/i }));

    expect(
      screen.getByLabelText(/What is your biggest frustration with your current hosting provider/i),
    ).toBeInTheDocument();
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
      expect(screen.getByText(/regina login/i)).toBeInTheDocument();
    });
    expect(screen.getByText(/regina build assembleDebug/i)).toBeInTheDocument();
    expect(screen.getByText(/regina build bundleRelease/i)).toBeInTheDocument();
    expect(screen.getByText(/No remote builds are executed/i)).toBeInTheDocument();
  });

  it('renders V2 AuthPage cleanly separating explicit V2 registration from V1 waitlist', async () => {
    render(
      <MemoryRouter>
        <AuthPage />
      </MemoryRouter>,
    );

    expect(screen.getByText(/Create a Regina Cloud V2 account/i)).toBeInTheDocument();
    expect(screen.getByText(/V1 waitlist signups never create accounts automatically/i)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Join the V1 early-access waitlist instead/i })).toBeInTheDocument();
  });
});
