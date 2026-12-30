import { ui } from '../lib/locale.ts';
import { useState, useRef, useEffect } from 'react';
import type { ChatSession, StreamState } from '../lib/store';
import { parseSeedMessage } from '../lib/side-session';
import { IconSideSession, IconArrowLeft, IconPlus, IconArrowUp, IconStop } from './icons';
import MessageBubble from './MessageBubble';
import QuestionCards from './QuestionCards';
import RunRecovery from './RunRecovery';

interface SideSessionPanelProps {
  mainSession: ChatSession;                     // 面板锚定的主会话
  sideSessions: ChatSession[];                  // 该主会话的全部旁路会话
  openSideId: string | null;                    // chat 模式打开的旁路会话；null = list 模式
  streams?: Record<string, StreamState>;        // 各会话的流式态（列表角标与 chat 模式共用）
  onClose: () => void;                          // 关闭整个面板
  onSelectSide: (id: string | null) => void;    // 切换 chat/list 模式
  onDerive: (turns: number | 'all') => void;    // 新建旁路会话（携带主会话最近 N 轮）
  onSend: (sideId: string, text: string) => void;
  onStop: (sideId: string) => void;
  onBringBack: (sideId: string, summary: string) => void;
  onQuestionAnswered?: (sideId: string, questionId: string) => void;
  onQuestionClosed?: (sideId: string, id: string, status: string) => void;
  onDeleteSide: (sideId: string) => void;
}

const GRAN_OPTIONS = [5, 10, 20, 'all'] as const;

/** 带回摘要草稿：逐轮 `用户：…` / `助手：…`（纯前端确定性生成，无模型摘要）。 */
function buildBringBackDraft(side: ChatSession): string {
  // seed（首条交接消息）不进摘要；其后才是旁路会话的真实往返
  const turns = side.messages.slice(1);
  if (!turns.length) return '';
  return turns
    .map((m) => `${m.role === 'user' ? ui("用户") : ui("助手")}：${m.content.trim()}`)
    .join('\n\n');
}

/** 会话待答问题数：只统计仍处于 pending 的卡片（已答/过期不提示）。 */
function pendingQuestionCount(stream?: StreamState): number {
  return (stream?.questions || []).filter((q) => (q.status || 'pending') === 'pending').length;
}

export default function SideSessionPanel({
  mainSession, sideSessions, openSideId, streams,
  onClose, onSelectSide, onDerive, onSend, onStop, onBringBack,
  onQuestionAnswered, onQuestionClosed, onDeleteSide,
}: SideSessionPanelProps) {
  const [granOpen, setGranOpen] = useState(false);
  const [input, setInput] = useState('');
  const [bringOpen, setBringOpen] = useState(false);
  const [draft, setDraft] = useState('');
  const [brought, setBrought] = useState<string | null>(null);  // 已带回过的旁路会话 id（提示用）
  const isComposingRef = useRef(false);
  const msgsEndRef = useRef<HTMLDivElement>(null);
  const draftRef = useRef<HTMLTextAreaElement>(null);

  const side = openSideId ? sideSessions.find((s) => s.id === openSideId) || null : null;
  const stream = openSideId ? streams?.[openSideId] : undefined;
  const isStreaming = !!stream;

  // 进入 chat 模式时重置面板内局部状态
  useEffect(() => {
    setInput(''); setBringOpen(false); setGranOpen(false);
    setBrought((prev) => (prev === openSideId ? prev : null));
  }, [openSideId]);

  // 打开带回表单：预填确定性草稿
  const openBringForm = () => {
    if (!side) return;
    setDraft(buildBringBackDraft(side));
    setBringOpen(true);
    requestAnimationFrame(() => draftRef.current?.focus());
  };

  const confirmBringBack = () => {
    if (!side) return;
    const text = draft.trim();
    if (!text) return;
    onBringBack(side.id, text);
    setBringOpen(false);
    setBrought(side.id);
  };

  // 消息区自动滚底（流式增量也跟随）
  useEffect(() => {
    if (openSideId) msgsEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [openSideId, side?.messages.length, stream?.content]);

  const handleSend = () => {
    const trimmed = input.trim();
    if (!trimmed || isStreaming || !side) return;
    onSend(side.id, trimmed);
    setInput('');
  };

  if (!side) {
    // ---- list 模式 ----
    return (
      <aside className="ssp" onClick={(e) => e.stopPropagation()}>
        <header className="ssp-head">
          <span className="ssp-title"><IconSideSession size={14} className="ssp-title-icon" />{ui("旁路会话")}</span>
          <button className="ssp-x" onClick={onClose} title={ui("关闭")}>×</button>
        </header>
        <div className="ssp-sub">{sideSessions.length ? ui("{0} 条 · 与主对话互不污染", sideSessions.length) : ui("与主对话互不污染的试错 / 探索对话")}</div>
        <div className="ssp-list">
          {sideSessions.map((sd) => {
            const waiting = pendingQuestionCount(streams?.[sd.id]);
            return (
              <div key={sd.id} className="ssp-item">
                <button className="ssp-item-main" onClick={() => onSelectSide(sd.id)} title={sd.title}>
                  <span className="ssp-item-icon"><IconSideSession size={13} /></span>
                  <span className="ssp-item-body">
                    <span className="ssp-item-title">
                      {sd.title}
                      {waiting > 0 && <span className="ssp-item-dot" title={ui("有待回答的问题")} />}
                    </span>
                    <span className="ssp-item-meta">
                      {waiting > 0 ? ui("待答 {0}", waiting) : sd.pendingTurnId ? ui("执行中") : sd.messages.length > 1 ? ui("{0} 轮", Math.ceil((sd.messages.length - 1) / 2)) : ui("尚未开局")}
                    </span>
                  </span>
                </button>
                <button className="ssp-item-x" onClick={() => onDeleteSide(sd.id)} title={ui("删除")}>×</button>
              </div>
            );
          })}
          {!sideSessions.length && <div className="ssp-empty">{ui("还没有旁路会话。新建一个，携带主会话最近的上下文开局。")}</div>}
        </div>
        {!granOpen ? (
          <button className="ssp-new" onClick={() => setGranOpen(true)}>
            <IconPlus size={13} /> {ui("新建旁路会话")}
          </button>
        ) : (
          <div className="ssp-gran">
            <div className="ssp-gran-label">{ui("携带「")}{mainSession.title}{ui("」最近：")}</div>
            <div className="ssp-gran-opts">
              {GRAN_OPTIONS.map((n) => (
                <button key={String(n)} className="ssp-gran-opt"
                  onClick={() => { setGranOpen(false); onDerive(n); }}>
                  {n === 'all' ? ui("全部轮次") : ui("{0} 轮", n)}
                </button>
              ))}
            </div>
            <button className="ssp-gran-cancel" onClick={() => setGranOpen(false)}>{ui("取消")}</button>
          </div>
        )}
      </aside>
    );
  }

  // ---- chat 模式 ----
  const displayMessages = [...side.messages];
  if (isStreaming) displayMessages.push({ role: 'assistant', content: stream!.content || '' });
  // 首条 seed 用紧凑单行卡片（面板窄，不展开整段快照——与派生时「卡片化承接上下文」一致）
  const seed = side.messages.length > 0 ? parseSeedMessage(side.messages[0].content) : null;
  // 任务恢复只在「悬空用户轮 + 非流式中」出现（与主会话 ChatPage 一致，避免流式中并发查询误报 404）
  const sideLastRole = side.messages[side.messages.length - 1]?.role;
  const recoveryTurnId = side.pendingTurnId && !isStreaming && sideLastRole === 'user'
    ? side.pendingTurnId : undefined;

  return (
    <aside className="ssp" onClick={(e) => e.stopPropagation()}>
      <header className="ssp-head">
        <button className="ssp-back" onClick={() => onSelectSide(null)} title={ui("返回旁路会话列表")}><IconArrowLeft size={15} /></button>
        <span className="ssp-title ssp-title-ellipsis" title={side.title}>
          <IconSideSession size={13} className="ssp-title-icon" />
          <span className="ssp-title-text">{side.title}</span>
        </span>
        {side.persona && <span className="ssp-persona" title={ui("画像：{0}", side.persona)}>{side.persona}</span>}
        <button className="ssp-bring-btn" onClick={openBringForm} disabled={side.messages.length <= 1}
          title={ui("把这段旁路对话的结论整理后带回主会话")}>{ui("带回主会话")}</button>
        <button className="ssp-x" onClick={onClose} title={ui("关闭")}>×</button>
      </header>

      {bringOpen && (
        <div className="ssp-bring">
          <div className="ssp-bring-label">{ui("带回内容（可编辑，将随主会话下一次提问送达）：")}</div>
          <textarea ref={draftRef} className="ssp-bring-text" value={draft}
            onChange={(e) => setDraft(e.target.value)} rows={6} />
          <div className="ssp-bring-bar">
            <button className="ssp-bring-cancel" onClick={() => setBringOpen(false)}>{ui("不带回")}</button>
            <button className="ssp-bring-ok" onClick={confirmBringBack} disabled={!draft.trim()}>{ui("带回主会话")}</button>
          </div>
        </div>
      )}
      {!bringOpen && brought === side.id && (
        <div className="ssp-brought-note">{ui("已加入待带入：主会话下一次提问会一并送达 ✓")}</div>
      )}

      <div className="ssp-msgs">
        {displayMessages.map((msg, i) => {
          // 首条 seed：紧凑卡片渲染，不展开整段快照（面板宽 400px）
          if (i === 0 && seed) {
            return (
              <div key="seed" className="ssp-seed" title={side.messages[0].content}>
                <span className="ssp-seed-tag">{ui("交接上下文")}</span>
                {ui("来自「")}{seed.mainTitle}{ui("」最近")} {seed.turnsLabel} {ui("轮 ·")} {seed.items.length} {ui("条")}
              </div>
            );
          }
          const live = isStreaming && i === displayMessages.length - 1 && msg.role === 'assistant';
          return (
            <div key={`${i}-${msg.role}`}>
              <MessageBubble
                message={msg}
                isStreaming={live}
                thinking={live ? stream!.thinking : ''}
                activity={live ? stream!.activity : ''}
                stillWorking={live ? stream!.stillWorking : ''}
              />
              {!live && msg.questions && (
                <QuestionCards
                  questions={msg.questions}
                  onDone={(qid) => onQuestionAnswered?.(side.id, qid)}
                  onClosed={(id, status) => onQuestionClosed?.(side.id, id, status)}
                />
              )}
            </div>
          );
        })}
        {isStreaming && (stream!.questions?.length ?? 0) > 0 && (
          <QuestionCards
            questions={stream!.questions || []}
            onDone={(qid) => onQuestionAnswered?.(side.id, qid)}
            onClosed={(id, status) => onQuestionClosed?.(side.id, id, status)}
          />
        )}
        {recoveryTurnId && <RunRecovery key={recoveryTurnId} turnId={recoveryTurnId} />}
        <div ref={msgsEndRef} />
      </div>

      <div className="ssp-input">
        <textarea
          className="ssp-text"
          placeholder={isStreaming ? ui("生成中…") : ui("在旁路会话里继续对话…")}
          value={input}
          rows={2}
          onChange={(e) => setInput(e.target.value)}
          onCompositionStart={() => { isComposingRef.current = true; }}
          onCompositionEnd={() => { isComposingRef.current = false; }}
          onKeyDown={(e) => {
            if (isComposingRef.current || e.nativeEvent.isComposing || e.nativeEvent.keyCode === 229) return;
            if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); handleSend(); }
          }}
        />
        <div className="ssp-input-bar">
          <span className="ssp-hint">{isStreaming ? ui("生成中…") : ui("Enter 发送")}</span>
          {isStreaming ? (
            <button className="ssp-send" onClick={() => onStop(side.id)} title={ui("停止生成")}><IconStop size={13} /></button>
          ) : (
            <button className="ssp-send" onClick={handleSend} disabled={!input.trim()} title={ui("发送")}><IconArrowUp size={14} /></button>
          )}
        </div>
      </div>
    </aside>
  );
}