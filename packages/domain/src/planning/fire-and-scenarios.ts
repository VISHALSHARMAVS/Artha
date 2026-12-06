export interface FireSimulationInput {
  currentAge: number;
  retirementAge: number;
  monthlyExpensePaise: number;
  currentInvestedCorpusPaise: number;
  monthlySipPaise: number;
  expectedAnnualReturnPct?: number;
  inflationPct?: number;
}

export interface FireSimulationResult {
  yearsToRetirement: number;
  annualExpenseAtRetirementPaise: number;
  leanFireTargetPaise: number; // 25x
  conservativeFireTargetPaise: number; // 30x
  projectedCorpusAtRetirementPaise: number;
  shortfallPaise: number;
  requiredMonthlySipForConservativeFirePaise: number;
  fireReadinessPercent: number;
}

export interface ScenarioSimulationInput {
  baselineMonthlyIncomePaise: number;
  baselineMonthlyExpensePaise: number;
  baselineMonthlyEmiPaise: number;
  baselineMonthlySipPaise: number;
  deltaMonthlyIncomePaise?: number;
  deltaMonthlyExpensePaise?: number;
  deltaMonthlyEmiPaise?: number;
  deltaMonthlySipPaise?: number;
}

export interface ScenarioSimulationResult {
  baselineMonthlySurplusPaise: number;
  simulatedMonthlySurplusPaise: number;
  baselineSavingsRatePercent: number;
  simulatedSavingsRatePercent: number;
  fiveYearWealthDeltaPaise: number;
  mutatedDatabase: false;
}

export interface EducationLesson {
  id: string;
  title: string;
  category: string;
  readTimeMinutes: number;
  summary: string;
  keyTakeaways: string[];
}

export class PlanningEngine {
  static simulateFire(input: FireSimulationInput): FireSimulationResult {
    const years = Math.max(1, input.retirementAge - input.currentAge);
    const months = years * 12;
    const inflation = (input.inflationPct ?? 6) / 100;
    const annualReturn = (input.expectedAnnualReturnPct ?? 11) / 100;
    const monthlyRate = annualReturn / 12;

    const currentAnnualExpense = Math.max(0, input.monthlyExpensePaise) * 12;
    const annualExpenseAtRetirementPaise = Math.round(currentAnnualExpense * Math.pow(1 + inflation, years));
    const leanFireTargetPaise = annualExpenseAtRetirementPaise * 25;
    const conservativeFireTargetPaise = annualExpenseAtRetirementPaise * 30;

    const growth = Math.pow(1 + monthlyRate, months);
    const fvCurrent = input.currentInvestedCorpusPaise * growth;
    const sipFactor = monthlyRate > 0 ? ((growth - 1) / monthlyRate) * (1 + monthlyRate) : months;
    const projectedCorpusAtRetirementPaise = Math.round(fvCurrent + input.monthlySipPaise * sipFactor);

    const shortfallPaise = Math.max(0, conservativeFireTargetPaise - projectedCorpusAtRetirementPaise);
    const remainingTarget = Math.max(0, conservativeFireTargetPaise - fvCurrent);
    const requiredMonthlySipForConservativeFirePaise = remainingTarget > 0
      ? Math.ceil(remainingTarget / Math.max(1, sipFactor))
      : 0;

    const fireReadinessPercent = conservativeFireTargetPaise > 0
      ? Math.min(100, Math.round((projectedCorpusAtRetirementPaise / conservativeFireTargetPaise) * 1000) / 10)
      : 100;

    return {
      yearsToRetirement: years,
      annualExpenseAtRetirementPaise,
      leanFireTargetPaise,
      conservativeFireTargetPaise,
      projectedCorpusAtRetirementPaise,
      shortfallPaise,
      requiredMonthlySipForConservativeFirePaise,
      fireReadinessPercent,
    };
  }

  /**
   * Non-mutating what-if scenario simulator.
   */
  static simulateScenario(input: ScenarioSimulationInput): ScenarioSimulationResult {
    const baseIncome = Math.max(0, input.baselineMonthlyIncomePaise);
    const baseOutflow = input.baselineMonthlyExpensePaise + input.baselineMonthlyEmiPaise;
    const baseSurplus = baseIncome - baseOutflow;

    const simIncome = Math.max(0, baseIncome + (input.deltaMonthlyIncomePaise ?? 0));
    const simOutflow = Math.max(
      0,
      baseOutflow + (input.deltaMonthlyExpensePaise ?? 0) + (input.deltaMonthlyEmiPaise ?? 0)
    );
    const simSurplus = simIncome - simOutflow;

    const baseRate = baseIncome > 0 ? Math.round((baseSurplus / baseIncome) * 1000) / 10 : 0;
    const simRate = simIncome > 0 ? Math.round((simSurplus / simIncome) * 1000) / 10 : 0;

    const deltaSip = input.deltaMonthlySipPaise ?? (simSurplus - baseSurplus);
    const r = 0.11 / 12;
    const fvFactor = ((Math.pow(1 + r, 60) - 1) / r) * (1 + r);
    const fiveYearWealthDeltaPaise = Math.round(deltaSip * fvFactor);

    return {
      baselineMonthlySurplusPaise: baseSurplus,
      simulatedMonthlySurplusPaise: simSurplus,
      baselineSavingsRatePercent: baseRate,
      simulatedSavingsRatePercent: simRate,
      fiveYearWealthDeltaPaise,
      mutatedDatabase: false,
    };
  }

  static getEducationCatalog(): EducationLesson[] {
    return [
      {
        id: 'edu_emergency',
        title: 'Building a 6-Month Emergency Runway in India',
        category: 'Risk & Liquidity',
        readTimeMinutes: 3,
        summary: 'Keep 6 months of essential living expenses + EMIs in instant-access savings or sweep-in FDs.',
        keyTakeaways: [
          'Never invest your emergency fund in volatile equity funds.',
          'Separate emergency capital from daily spending accounts so it is not spent accidentally.',
        ],
      },
      {
        id: 'edu_debt_avalanche',
        title: 'Avalanche vs Snowball: Eliminating High-APR Debt',
        category: 'Debt Strategy',
        readTimeMinutes: 4,
        summary: 'Credit card revolving interest (36–42%) and personal loans (>14%) destroy wealth faster than markets compound.',
        keyTakeaways: [
          'Always pay credit card full statement due before the due date.',
          'Use Avalanche (highest APR first) to minimize total interest outgo.',
        ],
      },
      {
        id: 'edu_tax_regimes',
        title: 'Old vs New Tax Regime (FY 2025-26)',
        category: 'Tax Planning',
        readTimeMinutes: 4,
        summary: 'New Regime offers ₹75,000 standard deduction and 87A rebate up to ₹12L taxable income.',
        keyTakeaways: [
          'Old Regime usually wins only when total deductions (80C + 80D + HRA + 24b) exceed ~₹4L+.',
          'Compare both regimes annually before locking employer TDS declarations.',
        ],
      },
      {
        id: 'edu_fire_india',
        title: 'Inflation-Adjusted FIRE & Goal SIPs',
        category: 'Wealth & Retirement',
        readTimeMinutes: 5,
        summary: 'Use 6% Indian inflation and 30x annual retirement expenses for a resilient Financial Independence corpus.',
        keyTakeaways: [
          'Stepping up monthly SIPs by 10% annually cuts time-to-FIRE dramatically.',
          'Keep equity exposure calibrated to your horizon and risk tolerance.',
        ],
      },
    ];
  }
}
