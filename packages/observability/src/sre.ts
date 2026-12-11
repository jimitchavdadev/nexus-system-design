export interface SloInput {
  targetAvailabilityPct: number; // e.g. 99.9
  totalRequests: number;
  failedRequests: number;
  windowMinutes: number;
}

export interface SloReport {
  sliAvailabilityPct: number;
  targetAvailabilityPct: number;
  allowedErrorRatio: number;
  errorBudgetTotalRequests: number;
  errorBudgetRemainingRequests: number;
  burnRate: number;
  status: 'HEALTHY' | 'BURNING_FAST' | 'EXHAUSTED';
}

export function computeSloReport(input: SloInput): SloReport {
  const total = Math.max(1, input.totalRequests);
  const avail = ((total - input.failedRequests) / total) * 100;
  const allowedRatio = Math.max(0.00001, (100 - input.targetAvailabilityPct) / 100);
  const budgetTotal = total * allowedRatio;
  const remaining = budgetTotal - input.failedRequests;
  const actualErrorRatio = input.failedRequests / total;
  const burnRate = Number((actualErrorRatio / allowedRatio).toFixed(2));
  const status = remaining <= 0 ? 'EXHAUSTED' : burnRate > 2 ? 'BURNING_FAST' : 'HEALTHY';

  return {
    sliAvailabilityPct: Number(avail.toFixed(4)),
    targetAvailabilityPct: input.targetAvailabilityPct,
    allowedErrorRatio: allowedRatio,
    errorBudgetTotalRequests: Number(budgetTotal.toFixed(2)),
    errorBudgetRemainingRequests: Number(remaining.toFixed(2)),
    burnRate,
    status,
  };
}

export function generatePostmortem(incident: {
  id: string;
  title: string;
  startedAt: string;
  detectedAt: string;
  resolvedAt: string;
  rootCause: string;
  impactedRequests: number;
  mitigation: string;
}) {
  const tStart = Date.parse(incident.startedAt);
  const tDetect = Date.parse(incident.detectedAt);
  const tEnd = Date.parse(incident.resolvedAt);
  const mttdSeconds = Math.max(0, Math.round((tDetect - tStart) / 1000));
  const mttrSeconds = Math.max(0, Math.round((tEnd - tDetect) / 1000));
  return {
    ...incident,
    mttdSeconds,
    mttrSeconds,
    actionItems: [
      'Verify circuit-breaker threshold & fallback behavior under fault injection.',
      'Add regression test in tests/chaos/ covering this failure domain.',
    ],
  };
}
