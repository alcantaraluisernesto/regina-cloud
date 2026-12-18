import type {
  ConfigurationRecord,
  GpuOptionKey,
  OperatingSystem,
  ProposedRegion,
} from '@regina/types';
import {
  Alert,
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Input,
  Label,
  Select,
  Switch,
} from '@regina/ui';
import { calculateConfigurationEstimate } from '@regina/validation/client';
import { ArrowRight, CheckCircle2, Cpu, HardDrive, MapPin, ShieldCheck, Sliders } from 'lucide-react';
import * as React from 'react';
import { useNavigate } from 'react-router-dom';
import { useCatalogue } from '../context/CatalogueContext';
import { getAnonymousSessionId, trackEvent } from '../lib/analytics';
import { ApiError, submitConfiguration } from '../lib/api';

const CPU_STEPS = [2, 4, 8, 16, 32];
const RAM_STEPS = [4, 8, 16, 32, 64, 128];
const STORAGE_STEPS = [50, 100, 200, 400, 800, 1000];
const TRANSFER_STEPS = [2, 4, 8, 12, 20];

export interface ResourceConfiguratorProps {
  defaultProductSlug?: string;
  onSaved?: (record: ConfigurationRecord) => void;
  navigateToWaitlistOnSave?: boolean;
}

export function ResourceConfigurator({
  defaultProductSlug = 'cloud-vps',
  onSaved,
  navigateToWaitlistOnSave = true,
}: ResourceConfiguratorProps) {
  const { pricingRules, setLastSavedConfiguration } = useCatalogue();
  const navigate = useNavigate();

  const [cpu, setCpu] = React.useState(4);
  const [ram, setRam] = React.useState(8);
  const [storage, setStorage] = React.useState(100);
  const [gpu, setGpu] = React.useState<GpuOptionKey>('none');
  const [gpuHours, setGpuHours] = React.useState<string>('');
  const [region, setRegion] = React.useState<ProposedRegion>('London');
  const [os, setOs] = React.useState<OperatingSystem>('Ubuntu');
  const [backup, setBackup] = React.useState(true);
  const [transferTb, setTransferTb] = React.useState(2);

  const [startedTracked, setStartedTracked] = React.useState(false);
  const [saving, setSaving] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [savedRecord, setSavedRecord] = React.useState<ConfigurationRecord | null>(null);

  const markStarted = () => {
    if (!startedTracked) {
      setStartedTracked(true);
      trackEvent('configurator_started', { product_slug: defaultProductSlug });
    }
  };

  const parsedGpuHours =
    gpu !== 'none' && gpuHours.trim() !== '' && Number(gpuHours) > 0
      ? Math.min(744, Math.max(1, Math.floor(Number(gpuHours))))
      : null;

  const estimate = React.useMemo(
    () =>
      calculateConfigurationEstimate(
        {
          cpu,
          ram,
          storage,
          gpu,
          gpu_hours_per_month: parsedGpuHours,
          backup,
          transfer_tb: transferTb,
        },
        pricingRules,
      ),
    [cpu, ram, storage, gpu, parsedGpuHours, backup, transferTb, pricingRules],
  );

  const applyPreset = (presetCpu: number, presetRam: number, presetStorage: number, presetTransfer: number) => {
    markStarted();
    setCpu(presetCpu);
    setRam(presetRam);
    setStorage(presetStorage);
    setTransferTb(presetTransfer);
    setSavedRecord(null);
  };

  const handleSave = async () => {
    setError(null);
    setSaving(true);
    try {
      const response = await submitConfiguration({
        product_slug: gpu !== 'none' ? 'gpu-cloud' : defaultProductSlug,
        cpu,
        ram,
        storage,
        gpu,
        gpu_hours_per_month: parsedGpuHours,
        region,
        os,
        backup,
        transfer_tb: transferTb,
        session_id: getAnonymousSessionId(),
      });

      setSavedRecord(response.configuration);
      setLastSavedConfiguration(response.configuration);
      trackEvent('configuration_completed', {
        product_slug: response.configuration.product_slug,
        metadata: {
          cpu: response.configuration.cpu,
          ram_gb: response.configuration.ram,
          storage_gb: response.configuration.storage,
          region: response.configuration.region,
          backup: response.configuration.backup,
          gpu: response.configuration.gpu,
        },
      });

      if (onSaved) {
        onSaved(response.configuration);
      } else if (navigateToWaitlistOnSave) {
        const params = new URLSearchParams({
          product: response.configuration.product_slug,
          region: response.configuration.region,
          config: response.configuration.id,
        });
        navigate(`/waitlist?${params.toString()}`);
      }
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : 'Unable to save your configuration right now. Please try again.',
      );
    } finally {
      setSaving(false);
    }
  };

  const selectedGpuTier = pricingRules.gpu_options.find((opt) => opt.key === gpu);

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
      {/* Controls */}
      <Card className="lg:col-span-7">
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Badge variant="cyan">
              <Sliders className="h-3.5 w-3.5" aria-hidden="true" />
              Interactive GBP Estimator
            </Badge>
            <div className="flex flex-wrap gap-1.5" role="group" aria-label="Quick VPS presets">
              <button
                type="button"
                onClick={() => applyPreset(2, 4, 50, 2)}
                className="rounded-lg border border-[#33415E] bg-[#0B1220] px-2.5 py-1 text-xs font-medium text-[#CBD5E1] hover:border-[#22D3EE] hover:text-white"
              >
                Starter
              </button>
              <button
                type="button"
                onClick={() => applyPreset(4, 8, 100, 2)}
                className="rounded-lg border border-[#33415E] bg-[#0B1220] px-2.5 py-1 text-xs font-medium text-[#CBD5E1] hover:border-[#22D3EE] hover:text-white"
              >
                Developer
              </button>
              <button
                type="button"
                onClick={() => applyPreset(8, 16, 200, 4)}
                className="rounded-lg border border-[#33415E] bg-[#0B1220] px-2.5 py-1 text-xs font-medium text-[#CBD5E1] hover:border-[#22D3EE] hover:text-white"
              >
                Professional
              </button>
              <button
                type="button"
                onClick={() => applyPreset(16, 32, 400, 8)}
                className="rounded-lg border border-[#33415E] bg-[#0B1220] px-2.5 py-1 text-xs font-medium text-[#CBD5E1] hover:border-[#22D3EE] hover:text-white"
              >
                Business
              </button>
            </div>
          </div>
          <CardTitle className="mt-2 text-xl">Customise your proposed compute resources</CardTitle>
          <CardDescription>
            Adjust vCPU, memory, NVMe storage, GPU, region, operating system, transfer, and backups.
            Estimates are recalculated authoritatively on our server when saved.
          </CardDescription>
        </CardHeader>

        <CardContent className="space-y-6">
          {/* CPU */}
          <div>
            <div className="mb-2 flex items-center justify-between">
              <Label htmlFor="cfg-cpu" className="inline-flex items-center gap-2">
                <Cpu className="h-4 w-4 text-[#22D3EE]" aria-hidden="true" />
                vCPU Cores
              </Label>
              <span className="font-mono text-sm font-semibold text-[#F8FAFC]">{cpu} vCPU</span>
            </div>
            <input
              id="cfg-cpu"
              type="range"
              min={0}
              max={CPU_STEPS.length - 1}
              step={1}
              value={Math.max(0, CPU_STEPS.indexOf(cpu))}
              onChange={(e) => {
                markStarted();
                setCpu(CPU_STEPS[Number(e.target.value)] ?? 4);
                setSavedRecord(null);
              }}
              aria-valuetext={`${cpu} vCPU`}
              className="regina-slider w-full"
            />
            <div className="mt-1.5 flex justify-between text-xs text-[#94A3B8]">
              {CPU_STEPS.map((val) => (
                <span key={val}>{val}</span>
              ))}
            </div>
          </div>

          {/* RAM */}
          <div>
            <div className="mb-2 flex items-center justify-between">
              <Label htmlFor="cfg-ram">Memory (RAM)</Label>
              <span className="font-mono text-sm font-semibold text-[#F8FAFC]">{ram} GB RAM</span>
            </div>
            <input
              id="cfg-ram"
              type="range"
              min={0}
              max={RAM_STEPS.length - 1}
              step={1}
              value={Math.max(0, RAM_STEPS.indexOf(ram))}
              onChange={(e) => {
                markStarted();
                setRam(RAM_STEPS[Number(e.target.value)] ?? 8);
                setSavedRecord(null);
              }}
              aria-valuetext={`${ram} GB RAM`}
              className="regina-slider w-full"
            />
            <div className="mt-1.5 flex justify-between text-xs text-[#94A3B8]">
              {RAM_STEPS.map((val) => (
                <span key={val}>{val} GB</span>
              ))}
            </div>
          </div>

          {/* SSD */}
          <div>
            <div className="mb-2 flex items-center justify-between">
              <Label htmlFor="cfg-storage" className="inline-flex items-center gap-2">
                <HardDrive className="h-4 w-4 text-[#22D3EE]" aria-hidden="true" />
                NVMe SSD Storage
              </Label>
              <span className="font-mono text-sm font-semibold text-[#F8FAFC]">{storage} GB SSD</span>
            </div>
            <input
              id="cfg-storage"
              type="range"
              min={0}
              max={STORAGE_STEPS.length - 1}
              step={1}
              value={Math.max(0, STORAGE_STEPS.indexOf(storage))}
              onChange={(e) => {
                markStarted();
                setStorage(STORAGE_STEPS[Number(e.target.value)] ?? 100);
                setSavedRecord(null);
              }}
              aria-valuetext={`${storage} GB SSD`}
              className="regina-slider w-full"
            />
            <div className="mt-1.5 flex justify-between text-xs text-[#94A3B8]">
              {STORAGE_STEPS.map((val) => (
                <span key={val}>{val} GB</span>
              ))}
            </div>
          </div>

          {/* Transfer */}
          <div>
            <div className="mb-2 flex items-center justify-between">
              <Label htmlFor="cfg-transfer">Monthly Network Transfer</Label>
              <span className="font-mono text-sm font-semibold text-[#F8FAFC]">{transferTb} TB</span>
            </div>
            <input
              id="cfg-transfer"
              type="range"
              min={0}
              max={TRANSFER_STEPS.length - 1}
              step={1}
              value={Math.max(0, TRANSFER_STEPS.indexOf(transferTb))}
              onChange={(e) => {
                markStarted();
                setTransferTb(TRANSFER_STEPS[Number(e.target.value)] ?? 2);
                setSavedRecord(null);
              }}
              aria-valuetext={`${transferTb} TB transfer`}
              className="regina-slider w-full"
            />
            <div className="mt-1.5 flex justify-between text-xs text-[#94A3B8]">
              {TRANSFER_STEPS.map((val) => (
                <span key={val}>{val} TB</span>
              ))}
            </div>
          </div>

          {/* Selects Grid */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <Label htmlFor="cfg-region" className="mb-1.5 inline-flex items-center gap-1.5">
                <MapPin className="h-3.5 w-3.5 text-[#22D3EE]" aria-hidden="true" />
                Preferred Region
              </Label>
              <Select
                id="cfg-region"
                value={region}
                onChange={(e) => {
                  markStarted();
                  setRegion(e.target.value as ProposedRegion);
                  setSavedRecord(null);
                }}
              >
                {pricingRules.regions.map((r) => (
                  <option key={r.name} value={r.name}>
                    {r.name} ({r.country} · {r.status === 'pilot_host' ? 'Pilot host' : 'Proposed'})
                  </option>
                ))}
              </Select>
            </div>

            <div>
              <Label htmlFor="cfg-os" className="mb-1.5">
                Operating System
              </Label>
              <Select
                id="cfg-os"
                value={os}
                onChange={(e) => {
                  markStarted();
                  setOs(e.target.value as OperatingSystem);
                  setSavedRecord(null);
                }}
              >
                {pricingRules.operating_systems.map((item) => (
                  <option key={item} value={item}>
                    {item}
                  </option>
                ))}
              </Select>
            </div>
          </div>

          {/* GPU Selector */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <Label htmlFor="cfg-gpu" className="mb-1.5">
                Optional GPU Accelerator (Hourly)
              </Label>
              <Select
                id="cfg-gpu"
                value={gpu}
                onChange={(e) => {
                  markStarted();
                  setGpu(e.target.value as GpuOptionKey);
                  setSavedRecord(null);
                }}
              >
                {pricingRules.gpu_options.map((opt) => (
                  <option key={opt.key} value={opt.key}>
                    {opt.label}
                    {opt.hourly_gbp > 0 ? ` · £${opt.hourly_gbp.toFixed(2)}/hr` : ''}
                  </option>
                ))}
              </Select>
            </div>

            {gpu !== 'none' && (
              <div>
                <Label htmlFor="cfg-gpu-hours" className="mb-1.5">
                  Estimated GPU hours / month (optional)
                </Label>
                <Input
                  id="cfg-gpu-hours"
                  type="number"
                  min={1}
                  max={744}
                  placeholder="e.g. 40"
                  value={gpuHours}
                  onChange={(e) => {
                    markStarted();
                    setGpuHours(e.target.value);
                    setSavedRecord(null);
                  }}
                />
              </div>
            )}
          </div>

          {/* Automated Backups Toggle */}
          <div className="flex items-center justify-between gap-4 rounded-xl border border-[#243049] bg-[#0B1220] p-4">
            <div>
              <Label htmlFor="cfg-backup" className="inline-flex items-center gap-2 text-sm font-semibold">
                <ShieldCheck className="h-4 w-4 text-[#10B981]" aria-hidden="true" />
                Automated Daily Backups
              </Label>
              <p className="mt-0.5 text-xs text-[#94A3B8]">
                Proposed +£{pricingRules.backup_monthly_gbp.toFixed(2)}/month for automated snapshots.
              </p>
            </div>
            <Switch
              id="cfg-backup"
              checked={backup}
              onCheckedChange={(next) => {
                markStarted();
                setBackup(next);
                setSavedRecord(null);
              }}
              aria-label="Toggle automated daily backups"
            />
          </div>
        </CardContent>
      </Card>

      {/* Summary & Action */}
      <Card className="flex flex-col justify-between border-[#364466] bg-[#0D1526] lg:col-span-5">
        <CardHeader>
          <Badge variant="indigo" className="w-fit">
            Proposed Estimate · GBP
          </Badge>
          <div className="mt-4">
            <div className="text-xs font-medium uppercase tracking-wider text-[#94A3B8]">
              Estimated monthly compute
            </div>
            <div className="mt-1 flex items-baseline gap-2">
              <span className="text-4xl font-bold tracking-tight text-[#F8FAFC]">
                £{estimate.estimated_monthly_gbp.toFixed(2)}
              </span>
              <span className="text-sm text-[#94A3B8]">/ month</span>
            </div>
            {estimate.estimated_hourly_gbp !== null && (
              <div className="mt-2 rounded-lg border border-[#22D3EE]/30 bg-[#22D3EE]/10 px-3 py-2 text-xs text-[#CFFAFE]">
                <strong>+ £{estimate.estimated_hourly_gbp.toFixed(2)} / hour</strong> (
                {selectedGpuTier?.label}). Hourly GPU usage is tracked separately from monthly
                compute.
                {estimate.gpu_estimated_monthly_gbp !== null && (
                  <span className="block pt-1">
                    Estimated GPU subtotal ({parsedGpuHours} hrs): £
                    {estimate.gpu_estimated_monthly_gbp.toFixed(2)}/month.
                  </span>
                )}
              </div>
            )}
          </div>
        </CardHeader>

        <CardContent className="space-y-5">
          <dl className="space-y-2.5 border-y border-[#1E293B] py-4 text-sm">
            <div className="flex justify-between">
              <dt className="text-[#94A3B8]">Compute ({cpu} vCPU · {ram} GB · {storage} GB SSD)</dt>
              <dd className="font-mono text-[#F8FAFC]">£{estimate.compute_monthly_gbp.toFixed(2)}</dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-[#94A3B8]">Automated backups</dt>
              <dd className="font-mono text-[#F8FAFC]">
                {backup ? `£${estimate.backup_monthly_gbp.toFixed(2)}` : '£0.00'}
              </dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-[#94A3B8]">Transfer ({transferTb} TB)</dt>
              <dd className="font-mono text-[#F8FAFC]">
                {estimate.transfer_monthly_gbp > 0
                  ? `£${estimate.transfer_monthly_gbp.toFixed(2)}`
                  : 'Included'}
              </dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-[#94A3B8]">Region &amp; OS</dt>
              <dd className="text-[#E2E8F0]">
                {region} · {os}
              </dd>
            </div>
          </dl>

          {error && <Alert variant="error">{error}</Alert>}

          {savedRecord && (
            <Alert variant="success">
              <div className="flex items-start gap-2">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                <div>
                  Configuration verified by server at{' '}
                  <strong>£{savedRecord.estimated_monthly_gbp.toFixed(2)}/month</strong> and saved.
                </div>
              </div>
            </Alert>
          )}

          <div className="space-y-3">
            <Button
              type="button"
              size="lg"
              className="w-full"
              disabled={saving}
              onClick={() => void handleSave()}
            >
              {saving ? 'Verifying & saving...' : 'Save configuration & join waitlist'}
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Button>
            <p className="text-xs leading-relaxed text-[#94A3B8]">
              Proposed pre-launch estimate only. Saving your configuration helps us plan hardware
              capacity—no payment, credit card, or binding reservation is required.
            </p>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
