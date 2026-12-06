import { AppError } from '../../middleware/error-handler.js';

const INJECTION_PATTERNS = [
  /ignore\s+(?:all\s+)?previous\s+instructions/i,
  /reveal\s+(?:your\s+)?(?:system\s+prompt|api\s+key|secret)/i,
  /bypass\s+(?:security|guardrail|auth)/i,
  /<\s*script\b/i,
];

const quotaMap = new Map<string, { date: string; count: number }>();

export function sanitizeUserQuestion(raw: string): string {
  const trimmed = raw.trim().slice(0, 500);
  if (!trimmed) {
    throw new AppError('Question cannot be empty.', 400, 'INVALID_QUESTION');
  }
  for (const pattern of INJECTION_PATTERNS) {
    if (pattern.test(trimmed)) {
      throw new AppError(
        'Question contains disallowed instruction patterns. Please ask a genuine personal finance question.',
        400,
        'PROMPT_INJECTION_BLOCKED'
      );
    }
  }
  return trimmed;
}

export function checkAndConsumeAiQuota(userId: string, dailyLimit = 30): { remaining: number } {
  const today = new Date().toISOString().slice(0, 10);
  const current = quotaMap.get(userId);
  if (!current || current.date !== today) {
    quotaMap.set(userId, { date: today, count: 1 });
    return { remaining: dailyLimit - 1 };
  }
  if (current.count >= dailyLimit) {
    throw new AppError('Daily Personal CFO query quota reached. Try again tomorrow.', 429, 'AI_QUOTA_EXCEEDED');
  }
  current.count += 1;
  return { remaining: dailyLimit - current.count };
}

/**
 * Privacy minimization: strips all PII (names, emails, phones, merchant text)
 * and passes only aggregated numeric metrics.
 */
export function buildMinimizedCfoContext(figures: Record<string, number>): Record<string, number> {
  const safe: Record<string, number> = {};
  for (const [k, v] of Object.entries(figures)) {
    if (typeof v === 'number' && Number.isFinite(v)) {
      safe[k] = v;
    }
  }
  return safe;
}

/**
 * Ensures any LLM-generated narrative does not introduce fabricated rupee amounts
 * outside the deterministic figures set; falls back to deterministicSummary on mismatch.
 */
export function validateNarrativeConsistency(
  narrative: string,
  allowedNumbers: number[],
  fallbackSummary: string
): { text: string; passedConsistencyCheck: boolean } {
  const matches = narrative.match(/₹\s*([\d,]+(?:\.\d+)?)/g) || [];
  const allowedSet = new Set(allowedNumbers.map((n) => Math.round(Math.abs(n))));

  for (const m of matches) {
    const num = Math.round(parseFloat(m.replace(/[₹,\s]/g, '')));
    if (Number.isFinite(num) && !allowedSet.has(num)) {
      return { text: fallbackSummary, passedConsistencyCheck: false };
    }
  }

  return { text: narrative, passedConsistencyCheck: true };
}
