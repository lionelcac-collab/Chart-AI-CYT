// Visitor's country and currency, detected on the device (no network call, nothing sent anywhere):
// region of the device language (fr-CI, en-NG…), else the time zone (Africa/Abidjan…). Used to show prices in the right currency.
import { getLocales } from 'expo-localization';
import { PRICING } from '@chart-boursafrikia/core';

export type PriceCurrency = 'XOF' | 'XAF' | 'NGN' | 'EUR' | 'USD';

const XOF = ['BJ', 'BF', 'CI', 'GW', 'ML', 'NE', 'SN', 'TG'];
const XAF = ['CM', 'CF', 'TD', 'CG', 'GQ', 'GA'];
const EUR = ['FR', 'BE', 'LU', 'DE', 'ES', 'IT', 'PT', 'NL', 'IE', 'AT', 'FI', 'GR', 'SK', 'SI', 'EE', 'LV', 'LT', 'MT', 'CY', 'HR', 'MC', 'AD', 'RE', 'GP', 'MQ', 'GF', 'YT', 'PM', 'BL', 'MF'];

// Time zone → country, for the zones of the currencies above.
const TZ: Record<string, string> = {
  'Africa/Abidjan': 'CI', 'Africa/Dakar': 'SN', 'Africa/Bamako': 'ML', 'Africa/Ouagadougou': 'BF', 'Africa/Niamey': 'NE', 'Africa/Lome': 'TG',
  'Africa/Porto-Novo': 'BJ', 'Africa/Bissau': 'GW', 'Africa/Douala': 'CM', 'Africa/Libreville': 'GA', 'Africa/Malabo': 'GQ', 'Africa/Bangui': 'CF',
  'Africa/Brazzaville': 'CG', 'Africa/Ndjamena': 'TD', 'Africa/Lagos': 'NG', 'Indian/Reunion': 'RE', 'Indian/Mayotte': 'YT',
  'America/Guadeloupe': 'GP', 'America/Martinique': 'MQ', 'America/Cayenne': 'GF',
};

export function detectCountry(): string | null {
  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    // The time zone is the most reliable signal for the African zones (a phone set to « français (France) » in Abidjan is common).
    if (tz && TZ[tz]) return TZ[tz];
    const region = getLocales().map((l) => l.regionCode).find(Boolean);
    if (region) return region.toUpperCase();
    if (tz?.startsWith('Europe/')) return 'FR';
  } catch { /* ignore */ }
  return null;
}

export function currencyForCountry(country: string | null): PriceCurrency {
  if (!country) return 'EUR';
  if (XOF.includes(country)) return 'XOF';
  if (XAF.includes(country)) return 'XAF';
  if (country === 'NG') return 'NGN';
  if (EUR.includes(country)) return 'EUR';
  return 'USD';
}

export const detectCurrency = (): PriceCurrency => currencyForCountry(detectCountry());

/** « 4,99 € », « 2 500 FCFA »… monthly Premium price in the visitor's currency. */
export function monthlyPriceLabel(lang: string): string {
  const c = detectCurrency();
  const v = PRICING[c].monthly;
  const n = new Intl.NumberFormat(lang === 'fr' ? 'fr-FR' : 'en-US', { maximumFractionDigits: c === 'EUR' || c === 'USD' ? 2 : 0 }).format(v);
  return c === 'EUR' ? (lang === 'fr' ? `${n} €` : `€${n}`) : c === 'USD' ? `$${n}` : `${n} ${c === 'NGN' ? 'NGN' : 'FCFA'}`;
}
