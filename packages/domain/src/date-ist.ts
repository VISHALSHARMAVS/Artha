/**
 * Deterministic IST (Asia/Kolkata, UTC+05:30) Date Utilities.
 * Prevents UTC midnight day-shift bugs when running on UTC cloud servers.
 */
const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;

export class DateIST {
  static nowIST(reference: Date = new Date()): Date {
    return new Date(reference.getTime() + IST_OFFSET_MS);
  }

  static toDateString(reference: Date = new Date()): string {
    const ist = this.nowIST(reference);
    const y = ist.getUTCFullYear();
    const m = String(ist.getUTCMonth() + 1).padStart(2, '0');
    const d = String(ist.getUTCDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }

  static toMonthYear(reference: Date = new Date()): string {
    return this.toDateString(reference).slice(0, 7);
  }

  static getDayOfMonth(reference: Date = new Date()): number {
    return this.nowIST(reference).getUTCDate();
  }

  static getLastDayOfMonth(monthYear: string): string {
    const [yearStr, monthStr] = monthYear.split('-');
    const year = parseInt(yearStr, 10);
    const month = parseInt(monthStr, 10);
    const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
    return `${monthYear}-${String(lastDay).padStart(2, '0')}`;
  }

  static getDaysInMonth(monthYear: string): number {
    const [yearStr, monthStr] = monthYear.split('-');
    return new Date(Date.UTC(parseInt(yearStr, 10), parseInt(monthStr, 10), 0)).getUTCDate();
  }

  /**
   * Adds `months` to an ISO YYYY-MM-DD date string while clamping to the target month's last day
   * (e.g. 2025-01-31 + 1 month -> 2025-02-28).
   */
  static addMonthsClamped(isoDate: string, months: number, anchorDay?: number): string {
    const [yStr, mStr, dStr] = isoDate.split('-');
    const baseYear = parseInt(yStr, 10);
    const baseMonthZero = parseInt(mStr, 10) - 1;
    const targetDay = anchorDay ?? parseInt(dStr, 10);

    const totalMonths = baseYear * 12 + baseMonthZero + months;
    const targetYear = Math.floor(totalMonths / 12);
    const targetMonthZero = ((totalMonths % 12) + 12) % 12;
    const maxDayInMonth = new Date(Date.UTC(targetYear, targetMonthZero + 1, 0)).getUTCDate();
    const clampedDay = Math.min(targetDay, maxDayInMonth);

    return `${targetYear}-${String(targetMonthZero + 1).padStart(2, '0')}-${String(clampedDay).padStart(2, '0')}`;
  }

  /**
   * Counts how many monthly due dates starting on `firstDate` have occurred on or before `asOfDate`.
   */
  static countElapsedMonthlyOccurrences(firstDate: string, asOfDate: string, maxCount: number): number {
    if (firstDate > asOfDate || maxCount <= 0) return 0;
    const anchorDay = parseInt(firstDate.split('-')[2], 10);
    let count = 0;
    for (let i = 0; i < maxCount; i++) {
      const occDate = this.addMonthsClamped(firstDate, i, anchorDay);
      if (occDate <= asOfDate) {
        count++;
      } else {
        break;
      }
    }
    return count;
  }
}
