import { english } from './english.ts'

type Locale = 'en' | 'zh-CN'
const key = 'easel_locale'

export function readLocale(storage?: Pick<Storage, 'getItem'>): Locale {
  try {
    return (storage ?? localStorage).getItem(key) === 'en' ? 'en' : 'zh-CN'
  } catch {
    return 'zh-CN'
  }
}

export function saveLocale(storage: Pick<Storage, 'setItem'> | undefined, next: Locale) {
  try {
    (storage ?? localStorage).setItem(key, next)
    return true
  } catch {
    return false
  }
}

// A reload also rebuilds module-level navigation and settings labels.
const override = typeof window === 'undefined' ? null : new URLSearchParams(window.location.search).get('lang')
export const locale = override === 'en' || override === 'zh-CN' ? override : readLocale()

export function switchLanguage() {
  const next = locale === 'en' ? 'zh-CN' : 'en'
  const url = new URL(window.location.href)
  if (saveLocale(undefined, next)) url.searchParams.delete('lang')
  else url.searchParams.set('lang', next)
  window.location.replace(url)
}

// Only pass application copy here. Substitutions are opaque, including braces and dollar signs.
export function translate(language: Locale, source: string, ...args: unknown[]) {
  const template = language === 'en' && Object.hasOwn(english, source) ? english[source] : source
  return args.length ? template.replace(/\{(\d+)\}/g, (_, i) => String(args[Number(i)])) : template
}

export function ui(source: string, ...args: unknown[]) {
  return translate(locale, source, ...args)
}

// Source names can be user-defined. Only localize the built-in ID and label pairs.
const builtins: Record<string, string> = {
  weibo: '微博', douyin: '抖音', zhihu: '知乎', bilibili: 'B站', baidu: '百度', toutiao: '头条',
}

export function sourceLabel(id: string, label: string) {
  return builtins[id] === label ? ui(label) : label
}
