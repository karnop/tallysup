export interface TxRow {
  id: number;
  date: string;
  narration: string;
  withdrawal: string;
  deposit: string;
  balance: string;
  is_valid: boolean;
  balance_diff: string;
  voucher_type: "Payment" | "Receipt" | "Contra";
  counter_ledger: string;
  included: boolean;
}

export interface ParseSummary {
  total_rows: number;
  invalid_rows: number;
  is_fully_verified: boolean;
  total_withdrawal: string;
  total_deposit: string;
  opening_balance: string;
  closing_balance: string;
}

export interface StatementItem {
  id: string;
  source: string;
  filename: string;
  bank_ledger_name: string;
  status: "needs_review" | "exported";
  opening_balance: string;
  summary: ParseSummary;
  rows?: TxRow[];
  created_at: string;
  updated_at: string;
}

export interface LedgerRule {
  id: string;
  keyword: string;
  voucher_type: string;
  counter_ledger: string;
  created_at: string;
}

export interface TallyLedger {
  name: string;
  parent: string;
}

export function toPaise(raw: string): number {
  const cleaned = raw.replace(/[^0-9.-]/g, "");
  const num = Number(cleaned);
  if (!cleaned || Number.isNaN(num)) return 0;
  return Math.round(num * 100);
}

export function fromPaise(p: number): string {
  const sign = p < 0 ? "-" : "";
  const abs = Math.abs(p);
  const rupees = Math.floor(abs / 100);
  const paise = abs % 100;
  return `${sign}${rupees}.${String(paise).padStart(2, "0")}`;
}

export function formatINR(val: string): string {
  const num = Number(val.replace(/,/g, ""));
  if (Number.isNaN(num)) return val;
  return num.toLocaleString("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

export function recompute(
  rows: TxRow[],
  openingBalanceStr: string
): { rows: TxRow[]; summary: ParseSummary } {
  const hasOpening = openingBalanceStr.trim() !== "";
  let prevBal: number | null = hasOpening ? toPaise(openingBalanceStr) : null;
  let openingBal = prevBal ?? 0;
  let closingBal = prevBal ?? 0;
  let totalWdl = 0;
  let totalDep = 0;
  let invalidCount = 0;
  let includedCount = 0;

  const updated = rows.map((row) => {
    if (!row.included) {
      return { ...row, is_valid: true, balance_diff: "0.00" };
    }
    includedCount++;
    const wdl = Math.abs(toPaise(row.withdrawal));
    const dep = Math.abs(toPaise(row.deposit));
    const bal = toPaise(row.balance);

    totalWdl += wdl;
    totalDep += dep;
    closingBal = bal;

    if (prevBal === null) {
      openingBal = bal + wdl - dep;
      prevBal = bal;
      return { ...row, is_valid: true, balance_diff: "0.00" };
    }

    const expected = prevBal - wdl + dep;
    const diff = bal - expected;
    const isValid = diff === 0;
    if (!isValid) invalidCount++;
    prevBal = bal;

    return {
      ...row,
      is_valid: isValid,
      balance_diff: fromPaise(diff),
    };
  });

  return {
    rows: updated,
    summary: {
      total_rows: includedCount,
      invalid_rows: invalidCount,
      is_fully_verified: invalidCount === 0 && includedCount > 0,
      total_withdrawal: fromPaise(totalWdl),
      total_deposit: fromPaise(totalDep),
      opening_balance: fromPaise(openingBal),
      closing_balance: fromPaise(closingBal),
    },
  };
}
