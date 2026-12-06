import { PersonalCfoEngine } from '@artha/domain';
import { DashboardService } from '../dashboard.service.js';
import { IntelligenceService } from '../intelligence.service.js';
import { createAiAdapter } from './ai-adapter.js';
import {
  buildMinimizedCfoContext,
  checkAndConsumeAiQuota,
  sanitizeUserQuestion,
  validateNarrativeConsistency,
} from './ai-guardrails.js';

export class CfoService {
  static async getBriefing(userId: string) {
    const [overview, intelligence] = await Promise.all([
      DashboardService.getOverview(userId),
      IntelligenceService.getFullReport(userId),
    ]);

    const guiltFreePaise = overview.answers.safe_to_spend.guiltFreePaise;
    const actionPlan = PersonalCfoEngine.generateActionPlan(intelligence, guiltFreePaise);

    return {
      health_score: intelligence.healthScore,
      action_plan: actionPlan,
      intelligence,
      guilt_free_paise: guiltFreePaise,
    };
  }

  static async ask(userId: string, rawQuestion: string) {
    const sanitizedQuestion = sanitizeUserQuestion(rawQuestion);
    const quota = checkAndConsumeAiQuota(userId);

    const [overview, intelligence] = await Promise.all([
      DashboardService.getOverview(userId),
      IntelligenceService.getFullReport(userId),
    ]);

    const guiltFreePaise = overview.answers.safe_to_spend.guiltFreePaise;
    const decision = PersonalCfoEngine.evaluateQuestion(sanitizedQuestion, intelligence, guiltFreePaise);

    const adapter = createAiAdapter();
    const minimizedContext = buildMinimizedCfoContext(decision.keyFiguresInr);
    const rawNarrative = await adapter.generateNarrative({
      sanitizedQuestion,
      deterministicHeadline: decision.headline,
      deterministicSummary: decision.deterministicSummary,
      minimizedContext,
    });

    const consistency = validateNarrativeConsistency(
      rawNarrative,
      Object.values(decision.keyFiguresInr),
      `${decision.headline}. ${decision.deterministicSummary}`
    );

    return {
      ...decision,
      narrative: consistency.text,
      provider: adapter.providerName,
      consistency_verified: consistency.passedConsistencyCheck,
      quota_remaining: quota.remaining,
    };
  }
}
