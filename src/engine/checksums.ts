export function isValidIban(input: string): boolean {
  const iban = input.replace(/\s/g, '').toUpperCase();
  if (!/^[A-Z]{2}\d{2}[A-Z0-9]{11,30}$/.test(iban)) return false;
  let rest = 0;
  for (const char of iban.slice(4) + iban.slice(0, 4)) {
    const value = parseInt(char, 36);
    rest = (rest * (value > 9 ? 100 : 10) + value) % 97;
  }
  return rest === 1;
}

export function isValidCard(input: string): boolean {
  const digits = input.replace(/\D/g, '');
  if (digits.length < 13 || digits.length > 19 || /^(\d)\1+$/.test(digits)) return false;
  let sum = 0;
  [...digits].reverse().forEach((char, i) => {
    const n = Number(char) * (i % 2 ? 2 : 1);
    sum += n > 9 ? n - 9 : n;
  });
  return sum % 10 === 0;
}

/** Steuerliche Identifikationsnummer, ISO 7064 MOD 11,10 */
export function isValidTaxId(input: string): boolean {
  const digits = input.replace(/\D/g, '');
  if (!/^[1-9]\d{10}$/.test(digits)) return false;
  let product = 10;
  for (const char of digits.slice(0, 10)) {
    const sum = (Number(char) + product) % 10 || 10;
    product = (sum * 2) % 11;
  }
  return (11 - product) % 10 === Number(digits[10]);
}

/** Krankenversichertennummer (Buchstabe + 9 Ziffern) */
export function isValidHealthId(input: string): boolean {
  if (!/^[A-Z]\d{9}$/.test(input)) return false;
  const digits = String(input.charCodeAt(0) - 64).padStart(2, '0') + input.slice(1);
  let sum = 0;
  for (let i = 0; i < 10; i++) {
    const n = Number(digits[i]) * (i % 2 ? 2 : 1);
    sum += n > 9 ? n - 9 : n;
  }
  return sum % 10 === Number(digits[10]);
}
