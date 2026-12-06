export interface RiskIntelligenceInput {
  monthlyEssentialExpensePaise: number;
  liquidEmergencyPaise: number;
  annualGrossIncomePaise: number;
  dependentsCount: number;
  healthInsuranceCoverPaise: number;
  termLifeCoverPaise: number;
}

export interface RiskIntelligenceReport {
  recommendedEmergencyFundPaise: number;
  emergencyCoveragePercent: number;
  recommendedHealthCoverPaise: number;
  healthCoverageAdequate: boolean;
  recommendedTermLifeCoverPaise: number;
  termLifeAdequate: boolean;
  insights: string[];
}

export function analyzeRiskIntelligence(input: RiskIntelligenceInput): RiskIntelligenceReport {
  const recommendedEmergencyFundPaise = Math.max(0, input.monthlyEssentialExpensePaise) * 6;
  const emergencyCoveragePercent = recommendedEmergencyFundPaise > 0
    ? Math.min(100, Math.round((input.liquidEmergencyPaise / recommendedEmergencyFundPaise) * 1000) / 10)
    : 100;

  const recommendedHealthCoverPaise = input.dependentsCount > 0 ? 100000000 : 50000000; // ₹10L family / ₹5L individual
  const healthCoverageAdequate = input.healthInsuranceCoverPaise >= recommendedHealthCoverPaise;

  const recommendedTermLifeCoverPaise = input.dependentsCount > 0
    ? Math.max(0, input.annualGrossIncomePaise) * 12
    : 0;
  const termLifeAdequate = input.dependentsCount === 0 || input.termLifeCoverPaise >= recommendedTermLifeCoverPaise;

  const insights: string[] = [];
  if (recommendedEmergencyFundPaise > 0 && emergencyCoveragePercent < 100) {
    insights.push(`Emergency fund is ${emergencyCoveragePercent}% funded against a 6-month essential reserve target.`);
  }
  if (!healthCoverageAdequate) {
    insights.push(`Health insurance cover is below the ₹${(recommendedHealthCoverPaise / 10000000).toFixed(0)}L Indian benchmark.`);
  }
  if (!termLifeAdequate) {
    insights.push(`With ${input.dependentsCount} dependent(s), consider pure term life cover of at least 12x annual income.`);
  }

  return {
    recommendedEmergencyFundPaise,
    emergencyCoveragePercent,
    recommendedHealthCoverPaise,
    healthCoverageAdequate,
    recommendedTermLifeCoverPaise,
    termLifeAdequate,
    insights,
  };
}
