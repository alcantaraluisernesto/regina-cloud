import { createHash, createHmac } from 'node:crypto';
import type { Experiment, ExperimentVariant } from '@regina/types';

export function computeVisitorHash(visitorKey: string, salt: string): string {
  return createHmac('sha256', salt).update(visitorKey).digest('hex').slice(0, 32);
}

export function assignExperimentVariant(
  experiment: Experiment,
  visitorHash: string,
): ExperimentVariant | null {
  if (experiment.status !== 'active' || experiment.variants.length === 0) {
    return null;
  }

  const totalWeight = experiment.variants.reduce(
    (sum, variant) => sum + Math.max(0, variant.weight),
    0,
  );
  if (totalWeight <= 0) {
    return experiment.variants[0] ?? null;
  }

  const digest = createHash('sha256')
    .update(`${experiment.key}:${visitorHash}`)
    .digest();
  const bucket = (digest.readUInt32BE(0) / 0xffffffff) * totalWeight;

  let cumulative = 0;
  for (const variant of experiment.variants) {
    cumulative += Math.max(0, variant.weight);
    if (bucket <= cumulative) {
      return variant;
    }
  }

  return experiment.variants[experiment.variants.length - 1] ?? null;
}
