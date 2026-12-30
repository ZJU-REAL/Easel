import { locale, switchLanguage, ui } from '../lib/locale.ts';

export default function LanguageButton() {
  return (
    <button type="button" className="btn btn-sm" onClick={switchLanguage}
      lang={locale === 'en' ? 'zh-CN' : 'en'}
      title={ui("切换语言将重新加载页面")}>
      {locale === 'en' ? '中文' : 'English'}
    </button>
  );
}
