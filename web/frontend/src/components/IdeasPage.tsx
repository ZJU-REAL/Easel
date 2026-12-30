import { ui } from '../lib/locale.ts';
import { useState, useEffect, useCallback, useMemo } from 'react';
import { fetchIdeas, createIdea, updateIdea, deleteIdea, createSchedule } from '../lib/api';
import type { Idea, IdeaInput } from '../lib/api';
import { IconIdea, IconEdit, IconTrash, IconChat, IconCalendar, IconChevron } from './icons';

interface IdeasPageProps {
  onUseTopic: (title: string) => void;
}

const COLUMNS: { key: string; label: string; color: string }[] = [
  { key: 'pending', label: ui("待做"), color: 'var(--text-tertiary)' },
  { key: 'doing', label: ui("进行中"), color: 'var(--layer-attribute)' },
  { key: 'done', label: ui("已完成"), color: 'var(--layer-publish)' },
];
const NEXT: Record<string, string> = { pending: 'doing', doing: 'done', done: 'pending' };
const EMPTY: IdeaInput = { title: '', note: '', source: '', source_url: '', status: 'pending' };

function sourceLink(value?: string): string | undefined {
  if (!value || typeof value !== 'string' || value.length > 8192 || /[\s\\]/.test(value)
    || Array.from(value).some(char => char.charCodeAt(0) < 32 || char.charCodeAt(0) === 127)) return undefined;
  try {
    const url = new URL(value);
    if (['http:', 'https:'].includes(url.protocol) && url.hostname && !url.username && !url.password && url.port !== '0') return value;
  } catch { /* Old or hand-edited records need not contain a valid URL. */ }
  return undefined;
}

export default function IdeasPage({ onUseTopic }: IdeasPageProps) {
  const [ideas, setIdeas] = useState<Idea[]>([]);
  const [form, setForm] = useState<IdeaInput | null>(null);
  const [editId, setEditId] = useState<string | null>(null);
  const [toast, setToast] = useState('');
  const [saveError, setSaveError] = useState('');

  const load = useCallback(() => { fetchIdeas().then(setIdeas).catch(() => {}); }, []);
  useEffect(() => { load(); }, [load]);

  const showToast = (m: string) => { setToast(m); setTimeout(() => setToast(''), 2200); };
  const byStatus = useMemo(() => {
    const g: Record<string, Idea[]> = { pending: [], doing: [], done: [] };
    for (const it of ideas) (g[it.status] || g.pending).push(it);
    return g;
  }, [ideas]);

  const openNew = () => { setEditId(null); setSaveError(''); setForm({ ...EMPTY }); };
  const openEdit = (it: Idea) => { setEditId(it.id); setSaveError(''); setForm({ title: it.title, note: it.note, source: it.source, source_url: it.source_url || '', status: it.status }); };
  const save = async () => {
    if (!form || !form.title.trim()) return;
    setSaveError('');
    try {
      if (editId) await updateIdea(editId, form); else await createIdea(form);
    } catch (error) {
      setSaveError(error instanceof Error ? error.message : ui("保存选题失败，请稍后重试。"));
      return;
    }
    setForm(null); setEditId(null); load();
  };
  const advance = async (it: Idea) => { await updateIdea(it.id, { ...it, status: NEXT[it.status] }); load(); };
  const remove = async (it: Idea) => { await deleteIdea(it.id); load(); };
  const schedule = async (it: Idea) => {
    // 用本地日期（日历页按本地渲染）：toISOString 是 UTC，东八区 0-8 点会落到「昨天」
    const d = new Date();
    const date = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    await createSchedule({ title: it.title, date, platform: '', time: '', status: 'idea', note: it.note });
    showToast(ui("已加入日历（今天）"));
  };

  return (
    <div className="page-scroll ideas-page">
      <div className="page-head">
        <div>
          <h1 className="page-title"><IconIdea size={21} /> {ui("选题库")}</h1>
          <p className="page-subtitle">{ui("攒住每一个灵感——从热点收藏或手动新增，推进到「做内容」再进日历。")}</p>
        </div>
        <button className="btn btn-sm btn-primary" onClick={openNew}>{ui("+ 新建选题")}</button>
      </div>

      <div className="kanban">
        {COLUMNS.map((col) => (
          <div key={col.key} className="kanban-col">
            <div className="kanban-col-head">
              <span className="kanban-dot" style={{ background: col.color }} />
              {col.label}<span className="kanban-count">{byStatus[col.key].length}</span>
            </div>
            <div className="kanban-list">
              {byStatus[col.key].length === 0 && <div className="kanban-empty">{ui("拖点选题进来吧")}</div>}
              {byStatus[col.key].map((it) => (
                <div key={it.id} className="card idea-card">
                  <div className="idea-card-actions">
                    <button className="session-act" title={ui("编辑")} onClick={() => openEdit(it)}><IconEdit size={13} /></button>
                    <button className="session-act danger" title={ui("删除")} onClick={() => remove(it)}><IconTrash size={13} /></button>
                  </div>
                  <div className="idea-title">{it.title}</div>
                  {it.source && <span className="badge" style={{ marginTop: 6 }}>{it.source}</span>}
                  {sourceLink(it.source_url) && <a className="idea-act" style={{ marginLeft: 6 }}
                    href={sourceLink(it.source_url)} target="_blank" rel="noopener noreferrer">{ui("查看原文 ↗")}</a>}
                  {it.note && <div className="idea-note">{it.note}</div>}
                  <div className="idea-foot">
                    <button className="idea-act" onClick={() => onUseTopic(it.title)}><IconChat size={13} /> {ui("做内容")}</button>
                    <button className="idea-act" onClick={() => schedule(it)}><IconCalendar size={13} /> {ui("排期")}</button>
                    <button className="idea-act next" onClick={() => advance(it)} title={ui("推进状态")}>
                      {COLUMNS.find((c) => c.key === NEXT[it.status])?.label} <IconChevron size={12} />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>

      {form && (
        <div className="overlay" onClick={() => setForm(null)}>
          <div className="modal" style={{ width: 440, maxWidth: '100%' }} onClick={(e) => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
              <h3 style={{ margin: 0 }}>{editId ? ui("编辑选题") : ui("新建选题")}</h3>
              <button className="icon-btn" onClick={() => setForm(null)}>×</button>
            </div>
            <label className="field-label">{ui("选题 *")}</label>
            <input className="field" value={form.title} autoFocus placeholder={ui("想做的内容 / 角度")}
              onChange={(e) => setForm({ ...form, title: e.target.value })} />
            <label className="field-label">{ui("备注 / 角度")}</label>
            <textarea className="field" style={{ minHeight: 70 }} value={form.note}
              onChange={(e) => setForm({ ...form, note: e.target.value })} />
            <label className="field-label">{ui("来源")}</label>
            <input className="field" value={form.source} placeholder={ui("如：微博热搜 / 灵感")}
              onChange={(e) => setForm({ ...form, source: e.target.value })} />
            <label className="field-label" htmlFor="idea-source-url">{ui("原始来源链接（可选）")}</label>
            <input id="idea-source-url" className="field" type="url" maxLength={8192} value={form.source_url || ''} placeholder="https://…"
              onChange={(e) => setForm({ ...form, source_url: e.target.value })} />
            <label className="field-label">{ui("状态")}</label>
            <div style={{ display: 'flex', gap: 7 }}>
              {COLUMNS.map((c) => (
                <button key={c.key} className={`chip ${form.status === c.key ? 'active' : ''}`}
                  onClick={() => setForm({ ...form, status: c.key })}>{c.label}</button>
              ))}
            </div>
            {saveError && <p className="notice-error" role="alert">{saveError}</p>}
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 18 }}>
              <button className="btn btn-sm" onClick={() => setForm(null)}>{ui("取消")}</button>
              <button className="btn btn-sm btn-primary" onClick={save} disabled={!form.title.trim()}>{ui("保存")}</button>
            </div>
          </div>
        </div>
      )}

      {toast && <div className="toast ok"><span className="toast-icon">✓</span>{toast}</div>}
    </div>
  );
}
