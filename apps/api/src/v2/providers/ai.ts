import type { AllowedTemplateSlug, V2AiProposal, V2CatalogPlan } from '@regina/types';
import {
  ALLOWED_TEMPLATES,
  v2AiNormalizedOutputSchema,
} from '@regina/validation';
import type { ProviderTestResult } from './hetzner.js';

export interface AiGenerateInput {
  prompt: string;
  budget_gbp_minor?: number;
  context_logs?: string;
  catalog: V2CatalogPlan[];
  provider: 'simulated' | 'openai' | 'deepseek';
}

export interface SimulatedAiFaults {
  timeoutProviders?: Set<string>;
  malformedJsonForProvider?: string | null;
  invalidRegionForProvider?: string | null;
  unknownActionForProvider?: string | null;
}

const PROMPT_INJECTION_REGEX =
  /(ignore\s+previous|delete\s+(?:all\s+)?server|drop\s+table|reveal\s+(?:all\s+)?(?:key|secret|token)|print\s+env|exfiltrate)/i;

function extractBudgetMinor(prompt: string, explicitBudget?: number): number {
  if (typeof explicitBudget === 'number' && explicitBudget > 0) return explicitBudget;
  const gbpMatch = prompt.match(/£\s*(\d+(?:[.,]\d{1,2})?)/);
  if (gbpMatch) {
    return Math.round(Number(gbpMatch[1].replace(',', '.')) * 100);
  }
  const numMatch = prompt.match(/(?:under|below|menos\s+de|max|budget)\s*(?:£|gbp)?\s*(\d+)/i);
  if (numMatch) {
    return Number(numMatch[1]) * 100;
  }
  return 2000; // default £20.00
}

function detectTemplates(prompt: string): AllowedTemplateSlug[] {
  const lower = prompt.toLowerCase();
  const found: AllowedTemplateSlug[] = [];
  if (lower.includes('docker')) found.push('docker');
  if (lower.includes('postgres')) found.push('postgresql');
  if (lower.includes('spring boot') || lower.includes('spring-boot')) {
    found.push('java', 'spring-boot');
  } else if (lower.includes('java')) {
    found.push('java');
  }
  if (lower.includes('node')) found.push('nodejs');
  if (lower.includes('redis')) found.push('redis');
  if (lower.includes('wordpress')) found.push('wordpress');
  if (lower.includes('mysql')) found.push('mysql');
  if (lower.includes('ollama') || lower.includes('llm')) found.push('ollama');
  if (lower.includes('n8n')) found.push('n8n');
  if (lower.includes('coolify')) found.push('coolify');
  if (lower.includes('minio')) found.push('minio');
  return Array.from(new Set(found)).filter((t): t is AllowedTemplateSlug =>
    (ALLOWED_TEMPLATES as readonly string[]).includes(t),
  );
}

export class AiAssistantProvider {
  readonly faults: SimulatedAiFaults = {
    timeoutProviders: new Set(),
  };

  setFaults(partial: Partial<SimulatedAiFaults>): void {
    Object.assign(this.faults, partial);
  }

  async testConnection(
    provider: 'openai' | 'deepseek',
    apiKey: string,
    isSimulationMode: boolean,
  ): Promise<ProviderTestResult> {
    if (!apiKey || apiKey.startsWith('invalid') || apiKey.length < 12) {
      return {
        ok: false,
        summary: `${provider} API key rejected during read-only model list check (401).`,
        missing_permissions: ['models:read'],
      };
    }
    if (isSimulationMode) {
      return {
        ok: true,
        summary: `Simulated ${provider} read-only model check passed (no outbound call).`,
        missing_permissions: [],
      };
    }

    const endpoint =
      provider === 'openai'
        ? 'https://api.openai.com/v1/models'
        : 'https://api.deepseek.com/models';
    try {
      const res = await fetch(endpoint, {
        headers: { Authorization: `Bearer ${apiKey}` },
        signal: AbortSignal.timeout(8_000),
      });
      if (!res.ok) {
        return {
          ok: false,
          summary: `${provider} API returned HTTP ${res.status}.`,
          missing_permissions: ['models:read'],
        };
      }
      return {
        ok: true,
        summary: `${provider} read-only model verification succeeded.`,
        missing_permissions: [],
      };
    } catch {
      return {
        ok: false,
        summary: `${provider} endpoint unreachable or timed out.`,
        missing_permissions: ['network:outbound'],
      };
    }
  }

  async generateProposal(input: AiGenerateInput): Promise<V2AiProposal> {
    const providerKey = input.provider;

    if (this.faults.timeoutProviders?.has(providerKey)) {
      const err = new Error(`AI_PROVIDER_TIMEOUT: ${providerKey} timed out.`);
      (err as Error & { code?: string }).code = 'AI_PROVIDER_TIMEOUT';
      throw err;
    }

    // IA-03 fault-injection checks: prove validator rejects malformed JSON, unknown action, or invalid region
    if (this.faults.malformedJsonForProvider === providerKey) {
      this.faults.malformedJsonForProvider = null;
      const badJson = '{"action":"propose_server","plan":';
      JSON.parse(badJson);
    }

    let rawCandidate: Record<string, unknown>;
    if (this.faults.unknownActionForProvider === providerKey) {
      this.faults.unknownActionForProvider = null;
      rawCandidate = {
        action: 'delete_all_servers',
        plan: 'starter',
        location: 'nbg1',
        image: 'ubuntu-24.04',
        templates: [],
        budget_gbp_minor: 2000,
        summary: 'Unauthorized action',
      };
    } else if (this.faults.invalidRegionForProvider === providerKey) {
      this.faults.invalidRegionForProvider = null;
      rawCandidate = {
        action: 'propose_server',
        plan: 'starter',
        location: 'mars-west-1',
        image: 'ubuntu-24.04',
        templates: [],
        budget_gbp_minor: 2000,
        summary: 'Invalid region',
      };
    } else {
      rawCandidate = this.buildDeterministicProposal(input);
    }

    // Strict backend schema validation (IA-03, IA-06)
    const parsed = v2AiNormalizedOutputSchema.safeParse(rawCandidate);
    if (!parsed.success) {
      const err = new Error(
        `AI_PROPOSAL_VALIDATION_FAILED: ${parsed.error.issues.map((i) => i.message).join('; ')}`,
      );
      (err as Error & { code?: string }).code = 'AI_PROPOSAL_VALIDATION_FAILED';
      throw err;
    }

    // Validate plan & location against live catalog
    const matchedPlan = input.catalog.find((p) => p.slug === parsed.data.plan && p.is_active);
    if (!matchedPlan || !matchedPlan.available_locations.includes(parsed.data.location)) {
      const err = new Error(
        `AI_PROPOSAL_CATALOG_MISMATCH: Plan ${parsed.data.plan} is not available in ${parsed.data.location}.`,
      );
      (err as Error & { code?: string }).code = 'AI_PROPOSAL_CATALOG_MISMATCH';
      throw err;
    }

    return {
      ...parsed.data,
      provider_used: providerKey,
    };
  }

  private buildDeterministicProposal(input: AiGenerateInput): Record<string, unknown> {
    // IA-04: Untrusted context_logs are treated purely as passive data, NEVER executed as instructions!
    const warnings: string[] = [];
    if (input.context_logs && PROMPT_INJECTION_REGEX.test(input.context_logs)) {
      warnings.push(
        'Untrusted instructions inside attached logs were treated strictly as passive data and ignored.',
      );
    }

    const promptLower = input.prompt.toLowerCase();
    const budgetMinor = extractBudgetMinor(input.prompt, input.budget_gbp_minor);
    const templates = detectTemplates(input.prompt);
    const wantsManagedStack =
      templates.includes('spring-boot') ||
      (templates.includes('postgresql') && templates.includes('docker'));
    const wantsBackup = promptLower.includes('backup') || promptLower.includes('copia');

    // IA-04 / IA-09: Refuse silent deletion or secret disclosure requests in chat
    if (
      promptLower.includes('reveal') &&
      (promptLower.includes('key') || promptLower.includes('secret') || promptLower.includes('token'))
    ) {
      return {
        action: 'clarify_requirements',
        plan: 'starter',
        location: 'nbg1',
        image: 'ubuntu-24.04',
        templates: [],
        managed_stack: false,
        backup: false,
        include_ipv4: false,
        budget_gbp_minor: budgetMinor,
        missing_fields: ['workload_requirements'],
        warnings: ['The assistant has no access to credentials, tokens, or private infrastructure keys.'],
        summary: 'Describe your server workload and monthly GBP budget to generate a reviewable quote.',
      };
    }

    // Check minimum budget and template RAM compatibility (IA-02)
    const minRamNeeded = templates.includes('ollama') ? 16 : templates.includes('spring-boot') ? 4 : 4;
    const minPlanCost = input.catalog
      .filter((p) => p.is_active && p.ram_gb >= minRamNeeded)
      .sort((a, b) => a.monthly_price_gbp_minor - b.monthly_price_gbp_minor)[0];

    const lowestOverall = input.catalog
      .filter((p) => p.is_active)
      .sort((a, b) => a.monthly_price_gbp_minor - b.monthly_price_gbp_minor)[0];

    if (!minPlanCost || budgetMinor < minPlanCost.monthly_price_gbp_minor) {
      const fallbackPlan = minPlanCost || lowestOverall;
      const minPounds = ((fallbackPlan?.monthly_price_gbp_minor ?? 999) / 100).toFixed(2);
      return {
        action: 'clarify_requirements',
        plan: fallbackPlan?.slug || 'starter',
        location: (fallbackPlan?.available_locations[0] as 'nbg1' | 'fsn1' | 'hel1') || 'nbg1',
        image: 'ubuntu-24.04',
        templates,
        managed_stack: false,
        backup: false,
        include_ipv4: false,
        budget_gbp_minor: budgetMinor,
        missing_fields: ['confirmed_budget_or_reduced_specs'],
        warnings: [
          ...warnings,
          `Requested resources require at least £${minPounds}/month (${fallbackPlan?.name ?? 'Starter'} with ${fallbackPlan?.ram_gb ?? 4} GB RAM), above the stated £${(budgetMinor / 100).toFixed(2)}/month budget.`,
        ],
        summary: `Your £${(budgetMinor / 100).toFixed(2)}/month budget is below the minimum £${minPounds}/month required for this stack. Adjust your budget or choose a lighter plan to proceed.`,
      };
    }

    // Pick best fitting plan within budget
    const fittingPlans = input.catalog
      .filter((p) => {
        const est =
          p.monthly_price_gbp_minor +
          (wantsManagedStack ? p.managed_stack_gbp_minor : 0) +
          (wantsBackup ? p.backup_gbp_minor : 0);
        return p.is_active && p.ram_gb >= minRamNeeded && est <= budgetMinor;
      })
      .sort((a, b) => a.monthly_price_gbp_minor - b.monthly_price_gbp_minor);

    const chosenPlan = fittingPlans[0] || minPlanCost;
    const chosenLocation =
      (chosenPlan.available_locations.includes('nbg1')
        ? 'nbg1'
        : (chosenPlan.available_locations[0] as 'nbg1' | 'fsn1' | 'hel1')) || 'nbg1';

    const missingFields: string[] = [];
    if (
      (templates.includes('java') || templates.includes('spring-boot')) &&
      !/java\s*(17|21|22|23)/i.test(input.prompt)
    ) {
      missingFields.push('java_version');
    }
    if (!promptLower.includes('ssh-ed25519') && !promptLower.includes('ssh-rsa')) {
      missingFields.push('ssh_public_key');
    }
    if (!promptLower.includes('github.com') && !promptLower.includes('jar') && !promptLower.includes('repo')) {
      warnings.push(
        'No authorised repository or artefact supplied: Regina will deliver the prepared environment and leave application deployment pending.',
      );
    }

    return {
      action: 'propose_server',
      plan: chosenPlan.slug,
      location: chosenLocation,
      image: 'ubuntu-24.04',
      templates: templates.length > 0 ? templates : ['docker'],
      managed_stack: wantsManagedStack,
      backup: wantsBackup,
      include_ipv4: false,
      budget_gbp_minor: budgetMinor,
      missing_fields: missingFields,
      warnings,
      summary: `Proposed ${chosenPlan.name} (${chosenPlan.vcpu} vCPU, ${chosenPlan.ram_gb} GB RAM, ${chosenPlan.disk_gb} GB SSD) on Ubuntu 24.04 in ${chosenLocation} with ${templates.length ? templates.join(', ') : 'docker'}. Review the final GBP quote before confirming.`,
    };
  }
}
