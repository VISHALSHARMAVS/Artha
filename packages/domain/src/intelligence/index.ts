import { analyzeCashIntelligence, type CashIntelligenceInput, type CashIntelligenceReport } from './cash-intelligence.js';
import { analyzeDebtIntelligence, type DebtFacilityInput, type DebtIntelligenceReport } from './debt-intelligence.js';
import { analyzeWealthIntelligence, type WealthHoldingInput, type WealthIntelligenceReport } from './wealth-intelligence.js';
import { analyzeRiskIntelligence, type RiskIntelligenceInput, type RiskIntelligenceReport } from './risk-intelligence.js';
import { analyzeGoalIntelligence, type GoalIntelligenceItem, type GoalIntelligenceReport } from './goal-intelligence.js';
import { analyzeBehaviouralIntelligence, type BehaviouralTransactionInput, type BehaviouralIntelligenceReport } from './behavioural-intelligence.js';
import { computeFinancialHealthScore, type FinancialHealthScoreResult } from './health-score.js';

export * from './cash-intelligence.js';
export * from './debt-intelligence.js';
export * from './wealth-intelligence.js';
export * from './risk-intelligence.js';
export * from './goal-intelligence.js';
export * from './behavioural-intelligence.js';
export * from './health-score.js';

export interface IntelligenceAnalyzeInput {
  cash: CashIntelligenceInput;
  loans: DebtFacilityInput[];
  unpaidCreditCardPaise: number;
  creditCardLimitPaise: number;
  age: number;
  riskAppetite: 'CONSERVATIVE' | 'MODERATE' | 'AGGRESSIVE';
  holdings: WealthHoldingInput[];
  risk: RiskIntelligenceInput;
  goals: GoalIntelligenceItem[];
  recentTransactions: BehaviouralTransactionInput[];
}

export interface FullIntelligenceReport {
  cash: CashIntelligenceReport;
  debt: DebtIntelligenceReport;
  wealth: WealthIntelligenceReport;
  risk: RiskIntelligenceReport;
  goals: GoalIntelligenceReport;
  behavioural: BehaviouralIntelligenceReport;
  healthScore: FinancialHealthScoreResult;
}

export class FinancialIntelligenceEngine {
  static analyze(input: IntelligenceAnalyzeInput): FullIntelligenceReport {
    const cash = analyzeCashIntelligence(input.cash);
    const debt = analyzeDebtIntelligence(input.loans, input.unpaidCreditCardPaise, input.cash.monthlyIncomePaise);
    const wealth = analyzeWealthIntelligence({
      age: input.age,
      riskAppetite: input.riskAppetite,
      holdings: input.holdings,
    });
    const risk = analyzeRiskIntelligence(input.risk);
    const goals = analyzeGoalIntelligence(input.goals);
    const behavioural = analyzeBehaviouralIntelligence({
      transactions: input.recentTransactions,
      creditCardDebtPaise: input.unpaidCreditCardPaise,
      creditCardLimitPaise: input.creditCardLimitPaise,
    });
    const healthScore = computeFinancialHealthScore({ cash, debt, wealth, risk, goals });

    return { cash, debt, wealth, risk, goals, behavioural, healthScore };
  }
}
