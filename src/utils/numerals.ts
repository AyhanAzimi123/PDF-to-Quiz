import type { CalendarMode, Language, NumeralMode } from '../types';

const PERSIAN_DIGITS = ['۰', '۱', '۲', '۳', '۴', '۵', '۶', '۷', '۸', '۹'];
const ARABIC_INDIC_MAP: Record<string, string> = {
  '٠': '0',
  '١': '1',
  '٢': '2',
  '٣': '3',
  '٤': '4',
  '٥': '5',
  '٦': '6',
  '٧': '7',
  '٨': '8',
  '٩': '9',
  '۰': '0',
  '۱': '1',
  '۲': '2',
  '۳': '3',
  '۴': '4',
  '۵': '5',
  '۶': '6',
  '۷': '7',
  '۸': '8',
  '۹': '9',
};

export function toPersianDigits(input: string | number): string {
  return String(input).replace(/\d/g, (digit) => PERSIAN_DIGITS[Number(digit)] ?? digit);
}

export function toEnglishDigits(input: string | number): string {
  return String(input).replace(/[٠-٩۰-۹]/g, (ch) => ARABIC_INDIC_MAP[ch] ?? ch);
}

export function shouldUsePersianDigits(language: Language, numeralMode: NumeralMode): boolean {
  if (numeralMode === 'fa') return true;
  if (numeralMode === 'en') return false;
  return language === 'fa';
}

export function formatDigits(
  value: string | number,
  language: Language,
  numeralMode: NumeralMode
): string {
  const str = String(value);
  return shouldUsePersianDigits(language, numeralMode) ? toPersianDigits(str) : toEnglishDigits(str);
}

export function formatNumber(
  value: number,
  language: Language,
  numeralMode: NumeralMode,
  options?: Intl.NumberFormatOptions
): string {
  const useFa = shouldUsePersianDigits(language, numeralMode);
  const locale = useFa ? 'fa-IR' : 'en-US';
  try {
    const formatted = new Intl.NumberFormat(locale, options).format(value);
    return useFa ? toPersianDigits(formatted) : toEnglishDigits(formatted);
  } catch {
    return formatDigits(value, language, numeralMode);
  }
}

export function formatPercent(
  value: number,
  language: Language,
  numeralMode: NumeralMode
): string {
  const rounded = Math.round(value);
  const numStr = formatDigits(rounded, language, numeralMode);
  return shouldUsePersianDigits(language, numeralMode) ? `${numStr}٪` : `${numStr}%`;
}

export function formatDate(
  timestamp: number,
  language: Language,
  calendarMode: CalendarMode,
  numeralMode: NumeralMode,
  includeTime = false
): string {
  const useJalali =
    calendarMode === 'jalali' || (calendarMode === 'auto' && language === 'fa');
  const locale = useJalali
    ? 'fa-IR-u-ca-persian'
    : language === 'fa'
      ? 'fa-IR-u-ca-gregory'
      : 'en-US';

  const opts: Intl.DateTimeFormatOptions = includeTime
    ? { year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }
    : { year: 'numeric', month: 'short', day: 'numeric' };

  try {
    const formatted = new Intl.DateTimeFormat(locale, opts).format(new Date(timestamp));
    return formatDigits(formatted, language, numeralMode);
  } catch {
    return formatDigits(new Date(timestamp).toLocaleDateString(), language, numeralMode);
  }
}

export function formatBytes(
  bytes: number,
  language: Language,
  numeralMode: NumeralMode
): string {
  if (!Number.isFinite(bytes) || bytes <= 0) {
    return language === 'fa' ? `${formatDigits(0, language, numeralMode)} بایت` : '0 B';
  }
  const unitsEn = ['B', 'KB', 'MB', 'GB'];
  const unitsFa = ['بایت', 'کیلوبایت', 'مگابایت', 'گیگابایت'];
  const k = 1024;
  const i = Math.min(Math.floor(Math.log(bytes) / Math.log(k)), unitsEn.length - 1);
  const val = bytes / Math.pow(k, i);
  const formatted = i === 0 ? Math.round(val).toString() : val.toFixed(1);
  const numStr = formatDigits(formatted, language, numeralMode);
  const unit = language === 'fa' ? unitsFa[i] : unitsEn[i];
  return `${numStr} ${unit}`;
}

export function formatDuration(
  seconds: number,
  language: Language,
  numeralMode: NumeralMode
): string {
  const safe = Math.max(0, Math.floor(seconds));
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  const raw = hrs > 0 ? `${hrs}:${pad(mins)}:${pad(secs)}` : `${pad(mins)}:${pad(secs)}`;
  return formatDigits(raw, language, numeralMode);
}
