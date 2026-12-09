/**
 * Centralised localisation (Italian / English). Every visible string goes through `t()`.
 * The Italian dictionary is typed against the English one, so a missing translation is a
 * compile error.
 */
import { useCallback } from 'react';
import { en, type Dict } from './en';
import { it } from './it';
import { useSettings } from '@/store/settings';

export type TKey = keyof Dict;
const dicts = { en, it } as const;

function format(s: string, vars?: Record<string, string | number>) {
  return vars ? s.replace(/\{(\w+)\}/g, (_, k) => String(vars[k] ?? `{${k}}`)) : s;
}

/** Translate outside React (stores, engines). */
export function tr(key: TKey, vars?: Record<string, string | number>) {
  return format(dicts[useSettings.getState().lang][key] ?? en[key], vars);
}

export function useT() {
  const lang = useSettings((s) => s.lang);
  return useCallback((key: TKey, vars?: Record<string, string | number>) => format(dicts[lang][key] ?? en[key], vars), [lang]);
}

/** Plural helper: picks `${key}.one` / `${key}.other`. */
export function plural(t: ReturnType<typeof useT>, base: 'n.docs' | 'n.folders' | 'n.pages' | 'n.items' | 'n.exercises', n: number) {
  return t(`${base}.${n === 1 ? 'one' : 'other'}` as TKey, { n });
}
