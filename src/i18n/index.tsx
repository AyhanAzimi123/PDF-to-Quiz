import React, { createContext, useContext, useEffect, useMemo } from 'react';
import type { CalendarMode, Language, NumeralMode } from '../types';
import { en, type TranslationDict } from './en';
import { fa } from './fa';
import {
  formatBytes,
  formatDate,
  formatDigits,
  formatDuration,
  formatNumber,
  formatPercent,
} from '../utils/numerals';

interface I18nContextValue {
  language: Language;
  dir: 'ltr' | 'rtl';
  isRtl: boolean;
  t: TranslationDict;
  numeralMode: NumeralMode;
  calendarMode: CalendarMode;
  fmtDigits: (val: string | number) => string;
  fmtNum: (val: number, opts?: Intl.NumberFormatOptions) => string;
  fmtPct: (val: number) => string;
  fmtDate: (ts: number, includeTime?: boolean) => string;
  fmtBytes: (bytes: number) => string;
  fmtDuration: (seconds: number) => string;
}

const I18nContext = createContext<I18nContextValue | null>(null);

interface I18nProviderProps {
  language: Language;
  numeralMode: NumeralMode;
  calendarMode: CalendarMode;
  children: React.ReactNode;
}

export const I18nProvider: React.FC<I18nProviderProps> = ({
  language,
  numeralMode,
  calendarMode,
  children,
}) => {
  const dir: 'ltr' | 'rtl' = language === 'fa' ? 'rtl' : 'ltr';

  useEffect(() => {
    document.documentElement.lang = language;
    document.documentElement.dir = dir;
    document.title = language === 'fa' ? 'آزمون‌ساز PDF' : 'PDF Quizzer';
  }, [language, dir]);

  const value = useMemo<I18nContextValue>(() => {
    const t = language === 'fa' ? fa : en;
    return {
      language,
      dir,
      isRtl: dir === 'rtl',
      t,
      numeralMode,
      calendarMode,
      fmtDigits: (val) => formatDigits(val, language, numeralMode),
      fmtNum: (val, opts) => formatNumber(val, language, numeralMode, opts),
      fmtPct: (val) => formatPercent(val, language, numeralMode),
      fmtDate: (ts, includeTime = false) =>
        formatDate(ts, language, calendarMode, numeralMode, includeTime),
      fmtBytes: (bytes) => formatBytes(bytes, language, numeralMode),
      fmtDuration: (seconds) => formatDuration(seconds, language, numeralMode),
    };
  }, [language, dir, numeralMode, calendarMode]);

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
};

export function useI18n(): I18nContextValue {
  const ctx = useContext(I18nContext);
  if (!ctx) {
    throw new Error('useI18n must be used within I18nProvider');
  }
  return ctx;
}
