import crypto from 'node:crypto';
import { BudgetRepository, BudgetRecord } from '../repositories/budget.repository.js';
import { BudgetEngine, DateIST } from '@artha/domain';
import type { CreateBudgetDTO } from '@artha/domain';

export class BudgetService {
  static async getBudgetsForMonth(userId: string, monthYear: string) {
    const records = await BudgetRepository.listForMonth(userId, monthYear);
    const currentMonthYear = DateIST.toMonthYear();
    const daysInMonth = DateIST.getDaysInMonth(monthYear);

    const mode: 'HISTORICAL' | 'CURRENT' | 'FUTURE' =
      monthYear < currentMonthYear
        ? 'HISTORICAL'
        : monthYear > currentMonthYear
          ? 'FUTURE'
          : 'CURRENT';

    const dayOfMonth = mode === 'CURRENT' ? DateIST.getDayOfMonth() : daysInMonth;

    return records.map((record) => {
      const evaluation = BudgetEngine.evaluate({
        limitPaise: record.limit_paise,
        spentPaise: Math.max(0, record.spent_paise || 0),
        dayOfMonth,
        daysInMonth,
        mode,
      });

      return {
        ...record,
        evaluation,
      };
    });
  }

  static async setBudget(dto: CreateBudgetDTO, userId: string): Promise<BudgetRecord> {
    const id = `bgt_${crypto.randomUUID().slice(0, 8)}`;
    return BudgetRepository.upsert({
      id,
      user_id: userId,
      category_id: dto.category_id,
      limit_paise: dto.limit_paise,
      month_year: dto.month_year,
    });
  }
}
