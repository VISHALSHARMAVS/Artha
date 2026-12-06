# Artha — Financial Algorithms Specification

All monetary state is stored and computed in **integer paise** (`1 INR = 100 paise`) to prevent IEEE-754 floating-point drift.

1. **Guilt-Free & Safe-to-Spend (`packages/domain/src/safe-to-spend.ts`)**:
   - Protects remaining unpaid essential living expenses until the next reliable pay date, upcoming mandatory obligations (with per-card credit-card bill linkage so `max(unpaidCC, linkedCCBill)` prevents double-counting without masking unrelated cards), and explicit emergency reserves without double-deducting separate accounts.
   - Preserves explicitly configured `0` reserves/investments; flags incomplete profiles (`essential_living_expenses_paise === null`).
2. **Historical & Future Loan Amortization (`packages/domain/src/loan.ts`)**:
   - Computes elapsed EMIs from `first_emi_date`, handles 0% loans, month-end clamping, actual EMI differing from formula EMI, negative amortization, and lump-sum prepayments (`TENURE_REDUCTION` vs `EMI_REDUCTION`).
   - Bank-statement reconciliation overrides estimated outstanding balance with `balance_source = 'RECONCILED'`, and verified EMI payments atomically advance linked `recurring_obligations`.
3. **Portfolio XIRR & Net Worth Anti-Duplication (`packages/domain/src/wealth.ts`)**:
   - `calculateXIRR` uses Newton-Raphson with bounded bisection fallback on `[-0.95, 5.0]`, returning `null` for insufficient/one-sided flows.
   - `computeNetWorth` excludes `INVESTMENT` account balances already represented by linked `asset_holdings` (`account_id`), preventing double-counting.
4. **Financial Intelligence & Health Score (`packages/domain/src/intelligence/`)**:
   - Weighted 100-point score: Cashflow & Savings (25), Emergency & Protection (25), Debt Efficiency (20), Wealth & Allocation (15), Goals Trajectory (15).
5. **Indian Tax (FY 2025-26) & FIRE (`packages/domain/src/planning/`)**:
   - New Regime: ₹75,000 standard deduction (salaried), slabs up to 30%, Section 87A rebate up to ₹12,00,000 taxable income with marginal relief, 4% cess.
   - Old Regime: ₹50,000 standard deduction, capped 80C (₹1.5L), 80D (₹75k), 80CCD(1B) NPS (₹50k), HRA, Sec 24(b) (₹2L), 87A up to ₹5L, 4% cess.
   - FIRE: 6% inflation-adjusted retirement expenses, 25x (lean) & 30x (conservative) targets.
