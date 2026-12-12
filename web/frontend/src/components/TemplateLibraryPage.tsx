import { useState, useEffect, useCallback } from 'react';
import {
  fetchTemplates, fetchTemplate, useTemplate, saveTemplate, deleteTemplate, ApiError,
} from '../lib/api';
import type { TemplateItem, TemplateCategory, TemplateDetail } from '../lib/api';
import { IconSkills, IconPlus, IconRefresh, IconTrash } from './icons';

interface Notice { kind: 'ok' | 'err'; text: string }
interface Draft { name: string; category: string; description: string; text: string }

const EMPTY_DRAFT: Draft = { name: '', category: 'general', description: '', text: '' };

/**
 * 模板库：把 skills/builtin/template-library 的资产变成可浏览的产品功能。
 * 所有读写都走后端 /api/templates，前端只负责展示与变量填写。
 */
export default function TemplateLibraryPage() {
  const [items, setItems] = useState<TemplateItem[]>([]);
  const [cats, setCats] = useState<TemplateCategory[]>([]);
  const [root, setRoot] = useState('');
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [cat, setCat] = useState('');
  const [detail, setDetail] = useState<TemplateDetail | null>(null);
  const [values, setValues] = useState<Record<string, string>>({});
  const [result, setResult] = useState<{ text: string; warnings: string[] } | null>(null);
  const [busy, setBusy] = useState(false);
  const [draft, setDraft] = useState<Draft | null>(null);

  const load = useCallback(async (category?: string) => {
    setLoading(true);
    try {
      const data = await fetchTemplates(category ? { category } : undefined);
      setItems(data.templates);
      setCats(data.categories);
      setRoot(data.root);
    } catch (e) {
      setNotice({ kind: 'err', text: e instanceof ApiError ? e.message : '模板列表加载失败' });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(cat || undefined); }, [load, cat]);

  const open = async (name: string) => {
    setResult(null);
    try {
      const d = await fetchTemplate(name);
      setDetail(d);
      const seed: Record<string, string> = {};
      d.variables.forEach((v) => { seed[v] = ''; });
      setValues(seed);
    } catch (e) {
      setNotice({ kind: 'err', text: e instanceof ApiError ? e.message : '模板详情加载失败' });
    }
  };

  const runUse = async () => {
    if (!detail) return;
    setBusy(true);
    try {
      const filled: Record<string, string> = {};
      Object.entries(values).forEach(([k, v]) => { if (v.trim()) filled[k] = v; });
      const r = await useTemplate(detail.name, filled);
      setResult({ text: r.text, warnings: r.warnings });
      setNotice({
        kind: r.warnings.length ? 'err' : 'ok',
        text: r.warnings.length ? `已生成，但有 ${r.warnings.length} 个变量未填，占位符会留在正文里` : '已生成成稿',
      });
      void load(cat || undefined);
    } catch (e) {
      setNotice({ kind: 'err', text: e instanceof ApiError ? e.message : '套用失败' });
    } finally {
      setBusy(false);
    }
  };

  const submitDraft = async () => {
    if (!draft) return;
    if (!draft.name.trim() || !draft.text.trim()) {
      setNotice({ kind: 'err', text: '模板名与正文都不能为空' });
      return;
    }
    setBusy(true);
    try {
      const r = await saveTemplate({
        name: draft.name.trim(),
        category: draft.category.trim() || 'general',
        description: draft.description.trim(),
        text: draft.text,
      });
      setNotice({ kind: 'ok', text: r.output.split('\n')[0] || '已保存' });
      setDraft(null);
      void load(cat || undefined);
    } catch (e) {
      setNotice({ kind: 'err', text: e instanceof ApiError ? e.message : '保存失败' });
    } finally {
      setBusy(false);
    }
  };

  const remove = async (name: string) => {
    if (!window.confirm(`确认删除模板「${name}」？该操作会删除模板文件，不可撤销。`)) return;
    setBusy(true);
    try {
      await deleteTemplate(name);
      setNotice({ kind: 'ok', text: `已删除模板「${name}」` });
      if (detail && detail.name === name) { setDetail(null); setResult(null); }
      void load(cat || undefined);
    } catch (e) {
      setNotice({ kind: 'err', text: e instanceof ApiError ? e.message : '删除失败' });
    } finally {
      setBusy(false);
    }
  };

  const filledCount = Object.values(values).filter((v) => v.trim()).length;

  return (
    <div className="tpl-page">
      <div className="tpl-head">
        <div className="tpl-head-left">
          <div className="tpl-title"><IconSkills size={18} /><span>模板库</span></div>
          <div className="tpl-sub">{items.length} 个模板 · {cats.length} 个分类</div>
        </div>
        <div className="tpl-head-right">
          <button className="btn btn-ghost btn-sm" type="button" disabled={loading} onClick={() => void load(cat || undefined)}>
            <IconRefresh size={14} /><span>刷新</span>
          </button>
          <button className="btn btn-primary btn-sm" type="button" onClick={() => setDraft({ ...EMPTY_DRAFT })}>
            <IconPlus size={14} /><span>新建模板</span>
          </button>
        </div>
      </div>

      {notice && (
        <div className={notice.kind === 'ok' ? 'tpl-notice tpl-notice-ok' : 'tpl-notice tpl-notice-err'}>
          <span>{notice.text}</span>
          <button className="btn btn-ghost btn-sm" type="button" onClick={() => setNotice(null)}>知道了</button>
        </div>
      )}

      <div className="tpl-filters">
        <button
          className={cat === '' ? 'tpl-chip tpl-chip-on' : 'tpl-chip'}
          type="button"
          onClick={() => setCat('')}
        >全部 {items.length}</button>
        {cats.map((c) => (
          <button
            key={c.category}
            className={cat === c.category ? 'tpl-chip tpl-chip-on' : 'tpl-chip'}
            type="button"
            onClick={() => setCat(c.category)}
          >{c.category} {c.count}</button>
        ))}
      </div>

      <div className="tpl-body">
        <div className="tpl-list">
          {loading && <div className="tpl-empty">正在加载模板…</div>}
          {!loading && items.length === 0 && (
            <div className="tpl-empty">
              <p>这个分类下还没有模板。</p>
              <p className="tpl-empty-hint">对话里说「把这段结构存成模板」，或用右上角「新建模板」手工录入。</p>
            </div>
          )}
          {items.map((t) => (
            <div
              key={t.name}
              className={detail && detail.name === t.name ? 'tpl-card tpl-card-on' : 'tpl-card'}
              onClick={() => void open(t.name)}
            >
              <div className="tpl-card-top">
                <span className="tpl-card-name">{t.name}</span>
                <span className="tpl-card-cat">{t.category}</span>
              </div>
              <div className="tpl-card-desc">{t.description || '（无描述）'}</div>
              <div className="tpl-card-meta">
                <span>{t.variables.length} 个变量</span>
                <span>用过 {t.usage_count} 次</span>
                <span>{t.profile === 'shared' ? '共享' : t.profile}</span>
              </div>
            </div>
          ))}
        </div>

        <div className="tpl-detail">
          {!detail && <div className="tpl-empty">从左边选一个模板查看详情与变量</div>}
          {detail && (
            <>
              <div className="tpl-detail-head">
                <div>
                  <div className="tpl-detail-name">{detail.name}</div>
                  <div className="tpl-detail-meta">{detail.category} · {detail.variables.length} 个变量 · 用过 {detail.usage_count} 次</div>
                </div>
                <button className="btn btn-danger btn-sm" type="button" disabled={busy} onClick={() => void remove(detail.name)}>
                  <IconTrash size={14} /><span>删除</span>
                </button>
              </div>

              {detail.variables.length === 0 && (
                <div className="tpl-warn">{'这个模板没有 {{变量}} 占位符，套用只会原样输出。建议在对话里让 Easel 提炼一遍变量。'}</div>
              )}

              {detail.variables.length > 0 && (
                <div className="tpl-vars">
                  <div className="tpl-vars-head">
                    <span>填写变量</span>
                    <span className="tpl-vars-count">{filledCount}/{detail.variables.length} 已填</span>
                  </div>
                  <div className="tpl-vars-grid">
                    {detail.variables.map((v) => (
                      <label key={v} className="tpl-var">
                        <span className="tpl-var-label">{v}</span>
                        <input
                          className="tpl-var-input"
                          value={values[v] ?? ''}
                          placeholder="留空则保留占位符"
                          onChange={(e) => setValues((prev) => ({ ...prev, [v]: e.target.value }))}
                        />
                      </label>
                    ))}
                  </div>
                  <div className="tpl-actions">
                    <button className="btn btn-primary btn-sm" type="button" disabled={busy} onClick={() => void runUse()}>
                      套用模板并生成成稿
                    </button>
                  </div>
                </div>
              )}

              {result && (
                <div className="tpl-result">
                  <div className="tpl-result-head">生成结果</div>
                  {result.warnings.length > 0 && (
                    <div className="tpl-result-warn">未填变量：{result.warnings.join('、')}</div>
                  )}
                  <textarea className="tpl-result-text" readOnly value={result.text} />
                </div>
              )}

              <details className="tpl-source">
                <summary>查看模板原文</summary>
                <pre className="tpl-source-pre">{detail.body}</pre>
              </details>
            </>
          )}
        </div>
      </div>

      {draft && (
        <div className="tpl-modal-mask" onClick={() => setDraft(null)}>
          <div className="tpl-modal" onClick={(e) => e.stopPropagation()}>
            <div className="tpl-modal-title">新建模板</div>
            <label className="tpl-var">
              <span className="tpl-var-label">模板名</span>
              <input className="tpl-var-input" value={draft.name} placeholder="例如：共读营招募落地页"
                onChange={(e) => setDraft({ ...draft, name: e.target.value })} />
            </label>
            <label className="tpl-var">
              <span className="tpl-var-label">分类</span>
              <input className="tpl-var-input" value={draft.category} placeholder="general / wechat / xiaohongshu …"
                onChange={(e) => setDraft({ ...draft, category: e.target.value })} />
            </label>
            <label className="tpl-var">
              <span className="tpl-var-label">描述</span>
              <input className="tpl-var-input" value={draft.description} placeholder="一句话说明这个模板产什么"
                onChange={(e) => setDraft({ ...draft, description: e.target.value })} />
            </label>
            <label className="tpl-var">
              <span className="tpl-var-label">{'正文（用 {{变量名}} 标出可替换部分）'}</span>
              <textarea className="tpl-draft-text" value={draft.text} placeholder={'# {{title}}\n\n正文：{{body}}'}
                onChange={(e) => setDraft({ ...draft, text: e.target.value })} />
            </label>
            <div className="tpl-modal-actions">
              <button className="btn btn-ghost btn-sm" type="button" onClick={() => setDraft(null)}>取消</button>
              <button className="btn btn-primary btn-sm" type="button" disabled={busy} onClick={() => void submitDraft()}>保存</button>
            </div>
          </div>
        </div>
      )}

      {root && <div className="tpl-root">存储位置：{root}</div>}
    </div>
  );
}
