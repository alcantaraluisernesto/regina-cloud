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
import {
  ArrowRight,
  CheckCircle2,
  Cpu,
  HardDrive,
  MapPin,
  ShieldCheck,
  Sliders,
} from 'lucide-react';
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

  const applyPreset = (
    presetCpu: number,
    presetRam: number,
    presetStorage: number,
    presetTransfer: number,
  ) => {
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
    <div className="grid grid-cols-1 gap-6 min-[900px]:grid-cols-12">
      {/* Controls */}
      <Card className="min-[900px]:col-span-7">
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <Badge variant="mint">
              <Sliders className="h-3.5 w-3.5" aria-hidden="true" />
              V1 Capacity Estimator (GBP)
            </Badge>
            <div className="flex flex-wrap gap-2" role="group" aria-label="Quick presets">
              {[
                { label: 'Small', args: [2, 4, 50, 2] as const },
                { label: 'Medium', args: [4, 8, 100, 2] as const },
                { label: 'Large', args: [8, 16, 200, 4] as const },
              ].map((preset) => (
                <button
                  key={preset.label}
                  type="button"
                  onClick={() =>
                    applyPreset(preset.args[0], preset.args[1], preset.args[2], preset.args[3])
                  }
                  className="min-h-12 rounded-[10px] border border-[#42606A] bg-[#07191F] px-3.5 text-xs font-semibold text-[#BDD1D6] hover:border-[#80F1CC] hover:text-[#F3F9F7]"
                >
                  {preset.label}
                </button>
              ))}
            </div>
          </div>
          <CardTitle className="mt-2">Customise your proposed compute resources</CardTitle>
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
                <Cpu className="h-4 w-4 text-[#80F1CC]" aria-hidden="true" />
                vCPU Cores
              </Label>
              <span className="df-tabular font-mono text-sm font-bold text-[#F3F9F7]">
                {cpu} vCPU
              </span>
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
            <div className="df-tabular mt-1.5 flex justify-between text-xs text-[#BDD1D6]">
              {CPU_STEPS.map((val) => (
                <span key={val}>{val}</span>
              ))}
            </div>
          </div>

          {/* RAM */}
          <div>
            <div className="mb-2 flex items-center justify-between">
              <Label htmlFor="cfg-ram">Memory (RAM)</Label>
              <span className="df-tabular font-mono text-sm font-bold text-[#F3F9F7]">
                {ram} GB RAM
              </span>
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
            <div className="df-tabular mt-1.5 flex justify-between text-xs text-[#BDD1D6]">
              {RAM_STEPS.map((val) => (
                <span key={val}>{val} GB</span>
              ))}
            </div>
          </div>

          {/* SSD */}
          <div>
            <div className="mb-2 flex items-center justify-between">
              <Label htmlFor="cfg-storage" className="inline-flex items-center gap-2">
                <HardDrive className="h-4 w-4 text-[#80F1CC]" aria-hidden="true" />
                NVMe SSD Storage
              </Label>
              <span className="df-tabular font-mono text-sm font-bold text-[#F3F9F7]">
                {storage} GB SSD
              </span>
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
            <div className="df-tabular mt-1.5 flex justify-between text-xs text-[#BDD1D6]">
              {STORAGE_STEPS.map((val) => (
                <span key={val}>{val} GB</span>
              ))}
            </div>
          </div>

          {/* Transfer */}
          <div>
            <div className="mb-2 flex items-center justify-between">
              <Label htmlFor="cfg-transfer">Monthly Network Transfer</Label>
              <span className="df-tabular font-mono text-sm font-bold text-[#F3F9F7]">
                {transferTb} TB
              </span>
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
            <div className="df-tabular mt-1.5 flex justify-between text-xs text-[#BDD1D6]">
              {TRANSFER_STEPS.map((val) => (
                <span key={val}>{val} TB</span>
              ))}
            </div>
          </div>

          {/* Selects Grid */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <Label htmlFor="cfg-region" className="mb-2 inline-flex items-center gap-1.5">
                <MapPin className="h-4 w-4 text-[#80F1CC]" aria-hidden="true" />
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
              <Label htmlFor="cfg-os" className="mb-2">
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
              <Label htmlFor="cfg-gpu" className="mb-2">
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
                <Label htmlFor="cfg-gpu-hours" className="mb-2">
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
          <div className="flex items-center justify-between gap-4 rounded-[12px] border border-[#335058] bg-[#07191F] p-4">
            <div>
              <Label htmlFor="cfg-backup" className="inline-flex items-center gap-2 text-sm">
                <ShieldCheck className="h-4 w-4 text-[#80F1CC]" aria-hidden="true" />
                Automated Daily Backups
              </Label>
              <p className="mt-1 text-xs text-[#BDD1D6]">
                Proposed +£{pricingRules.backup_monthly_gbp.toFixed(2)}/month for automated
                snapshots.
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
      <Card
        aria-live="polite"
        className="df-tabular flex flex-col justify-between border-[#42606A] bg-[#0B2027] min-[900px]:col-span-5"
      >
        <CardHeader>
          <Badge variant="warn" className="w-fit">
            V1 Proposed Estimate · GBP
          </Badge>
          <div className="mt-4 rounded-[12px] border border-[#335058] bg-[#07191F] p-4">
            <div className="df-tag text-[#80F1CC]">Estimated monthly compute</div>
            <div className="mt-2 flex items-baseline gap-2">
              <span className="text-4xl font-bold tracking-[-0.04em] text-[#F3F9F7]">
                £{estimate.estimated_monthly_gbp.toFixed(2)}
              </span>
              <span className="text-sm text-[#BDD1D6]">/ month</span>
            </div>
            {estimate.estimated_hourly_gbp !== null && (
              <div className="mt-3 rounded-[10px] border border-[#FFCD88]/40 bg-[#FFCD88]/10 px-3 py-2 text-xs text-[#FFCD88]">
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

        <CardContent className="space-y-6">
          <dl className="space-y-3 border-y border-[#335058] py-4 text-sm">
            <div className="flex justify-between gap-2">
              <dt className="text-[#BDD1D6]">
                Compute ({cpu} vCPU · {ram} GB · {storage} GB SSD)
              </dt>
              <dd className="font-mono font-semibold text-[#F3F9F7]">
                £{estimate.compute_monthly_gbp.toFixed(2)}
              </dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-[#BDD1D6]">Automated backups</dt>
              <dd className="font-mono font-semibold text-[#F3F9F7]">
                {backup ? `£${estimate.backup_monthly_gbp.toFixed(2)}` : '£0.00'}
              </dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-[#BDD1D6]">Transfer ({transferTb} TB)</dt>
              <dd className="font-mono font-semibold text-[#F3F9F7]">
                {estimate.transfer_monthly_gbp > 0
                  ? `£${estimate.transfer_monthly_gbp.toFixed(2)}`
                  : 'Included'}
              </dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-[#BDD1D6]">Region &amp; OS</dt>
              <dd className="font-semibold text-[#F3F9F7]">
                {region} · {os}
              </dd>
            </div>
          </dl>

          {error && <Alert variant="error">{error}</Alert>}

          {savedRecord && (
            <Alert variant="success">
              <div className="flex items-start gap-2">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#80F1CC]" aria-hidden="true" />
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
            <p className="text-xs leading-relaxed text-[#BDD1D6]">
              Proposed pre-launch estimate only. Saving your configuration records UK/EU capacity
              demand—no payment card or binding reservation is required.
            </p>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
