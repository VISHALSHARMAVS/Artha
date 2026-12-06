export interface GoalIntelligenceItem {
  id: string;
  title: string;
  priority: 'ESSENTIAL' | 'IMPORTANT' | 'ASPIRATIONAL';
  status: 'ON_TRACK' | 'AT_RISK' | 'ACHIEVED';
  monthlySipPaise: number;
  requiredMonthlySipPaise: number;
  shortfallPaise: number;
}

export interface GoalIntelligenceReport {
  totalGoals: number;
  onTrackCount: number;
  atRiskCount: number;
  totalCurrentSipPaise: number;
  totalRequiredSipPaise: number;
  sipGapPaise: number;
  insights: string[];
}

export function analyzeGoalIntelligence(goals: GoalIntelligenceItem[]): GoalIntelligenceReport {
  const onTrackCount = goals.filter((g) => g.status === 'ON_TRACK' || g.status === 'ACHIEVED').length;
  const atRiskCount = goals.filter((g) => g.status === 'AT_RISK').length;
  const totalCurrentSipPaise = goals.reduce((s, g) => s + g.monthlySipPaise, 0);
  const totalRequiredSipPaise = goals.reduce((s, g) => s + g.requiredMonthlySipPaise, 0);
  const sipGapPaise = Math.max(0, totalRequiredSipPaise - totalCurrentSipPaise);

  const insights: string[] = [];
  if (goals.length === 0) {
    insights.push('No financial goals configured. Define an emergency or wealth milestone to align monthly SIPs.');
  } else if (atRiskCount > 0) {
    insights.push(`${atRiskCount} goal(s) are AT_RISK; additional ₹${(sipGapPaise / 100).toFixed(0)}/month SIP needed to meet target dates.`);
  } else {
    insights.push('All active financial goals are ON_TRACK at current SIP contributions.');
  }

  return {
    totalGoals: goals.length,
    onTrackCount,
    atRiskCount,
    totalCurrentSipPaise,
    totalRequiredSipPaise,
    sipGapPaise,
    insights,
  };
}
