const DOT = '•';

/** "jane.doe@example.co.in" → "j•••@e•••.co.in" */
export function maskEmail(email: string): string {
  const at = email.lastIndexOf('@');
  if (at <= 0) return DOT.repeat(3);
  const local = email.slice(0, at);
  const domain = email.slice(at + 1);
  const firstDot = domain.indexOf('.');
  const host = firstDot > 0 ? domain.slice(0, firstDot) : domain;
  const rest = firstDot > 0 ? domain.slice(firstDot) : '';
  return `${local[0]}${DOT.repeat(3)}@${host[0] ?? ''}${DOT.repeat(3)}${rest}`;
}

/**
 * Hide all digits except an explicit country code and the last two digits,
 * keeping separators: "+91 98765 43210" → "+91 ••••• •••10".
 */
export function maskPhone(phone: string): string {
  const trimmed = phone.trim();
  let keepPrefix = 0;
  const cc = /^(\+\s?|00)(\d{1,3})/.exec(trimmed);
  if (cc) keepPrefix = cc[0].length;
  const totalDigits = trimmed.replace(/\D/g, '').length;
  let digitIndex = 0;
  let out = '';
  for (let i = 0; i < trimmed.length; i++) {
    const ch = trimmed[i];
    if (/\d/.test(ch)) {
      digitIndex += 1;
      out += i < keepPrefix || digitIndex > totalDigits - 2 ? ch : DOT;
    } else {
      out += ch;
    }
  }
  return out;
}

/**
 * Show only the last four digits of an account number, keeping separators:
 * "134455656" → "•••••5656", "1234 5678 9012" → "•••• •••• 9012",
 * "XXXXXX5656" → "••••••5656".
 */
export function maskAccount(account: string): string {
  const trimmed = account.trim();
  const totalDigits = trimmed.replace(/\D/g, '').length;
  // An already-masked number shows its visible digits; a full one keeps the
  // last four only when at least four others stay hidden.
  const alreadyMasked = /[Xx*•]/.test(trimmed);
  const keep = alreadyMasked ? Math.min(4, totalDigits) : Math.min(4, Math.max(0, totalDigits - 4));
  let digitIndex = 0;
  let out = '';
  for (const ch of trimmed) {
    if (/\d/.test(ch)) {
      digitIndex += 1;
      out += digitIndex > totalDigits - keep ? ch : DOT;
    } else if (/[Xx*•]/.test(ch)) {
      out += DOT;
    } else {
      out += ch;
    }
  }
  return out;
}
