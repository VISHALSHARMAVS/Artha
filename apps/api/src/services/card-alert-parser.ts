export type SupportedBank = 'AXIS' | 'ICICI';
export interface CardPurchase { bank: SupportedBank; last4: string; amountPaise: number; merchant: string; date: string; }
interface CardAccount { id: string; name: string; institution_name: string; account_number_mask: string; account_type: string; }
export function parseCardPurchase(text: string): CardPurchase | null {
  if (typeof text !== 'string' || text.length > 1600 || /\b(?:otp|one.time.password|cvv|pin|declined|failed|unsuccessful|refund(?:ed)?|reversal|reversed|cashback|payment received|bill payment|payment credited|due|statement|not spent)\b/i.test(text)) return null;
  if (/(?:\d[ -]?){12,19}\d/.test(text)) return null;
  const bankMatches = [...new Set((text.match(/\b(?:AXIS|ICICI)\b/gi) || []).map(v => v.toUpperCase()))];
  if (bankMatches.length !== 1) return null;
  const card = text.match(/\b(?:credit\s+card|credit\s+card\s+no\.?)\s*(?:ending\s*(?:in\s*)?|(?:no\.?|number)\s*)?(?:[xX*•]{2,}\s*)?(\d{4})\b/i);
  const amount = text.match(/(?:\bINR\b|\bRs\.?|₹)\s*(\d{1,3}(?:,\d{2,3})+|\d+)(?:\.(\d{1,2}))?\s+(?:was\s+)?(?:spent|debited|charged|used)\b/i);
  const merchant = text.match(/\bat\s+([A-Za-z0-9][A-Za-z0-9 &*'._/-]{1,79}?)(?=\s+on\s+|\s+dated\s+|[.;]\s|$)/i);
  const dateMatch = text.match(/\b(?:on|dated)\s+(\d{1,2})[-/ ]([A-Za-z]{3}|\d{1,2})[-/ ](\d{4}|\d{2})\b/i);
  if (!card || !amount || !merchant || !dateMatch) return null;
  const months = ['jan','feb','mar','apr','may','jun','jul','aug','sep','oct','nov','dec'];
  const day = Number(dateMatch[1]); const month = /^\d+$/.test(dateMatch[2]) ? Number(dateMatch[2]) : months.indexOf(dateMatch[2].toLowerCase()) + 1;
  const year = Number(dateMatch[3]) + (dateMatch[3].length === 2 ? 2000 : 0);
  if (year < 2000 || year > 2100 || month < 1 || month > 12 || day < 1 || day > 31) return null;
  const dt = new Date(Date.UTC(year, month - 1, day));
  if (dt.getUTCDate() !== day || dt.getUTCMonth() + 1 !== month) return null;
  const amountPaise = Number(amount[1].replace(/,/g, '')) * 100 + Number((amount[2] || '').padEnd(2, '0'));
  if (!Number.isSafeInteger(amountPaise) || amountPaise <= 0 || amountPaise > 2_000_000_000) return null;
  return {bank: bankMatches[0] as SupportedBank, last4: card[1], amountPaise, merchant: merchant[1].trim(), date: dt.toISOString().slice(0,10)};
}
export function matchCard<T extends CardAccount>(alert: Pick<CardPurchase,'bank'|'last4'>, accounts: T[]): T | null {
  const matches = accounts.filter(a => a.account_type === 'CREDIT_CARD' && new RegExp('\\b'+alert.bank+'\\b','i').test(a.institution_name+' '+a.name) && a.account_number_mask.replace(/\D/g,'') === alert.last4);
  return matches.length === 1 ? matches[0] : null;
}
