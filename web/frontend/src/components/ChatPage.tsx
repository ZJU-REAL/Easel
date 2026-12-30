import { ui } from '../lib/locale.ts';
import { useState, useRef, useEffect } from 'react';
import MessageBubble from './MessageBubble';
import QuestionCards from './QuestionCards';
import BrushEntry from './BrushEntry';
import RunRecovery from './RunRecovery';
import type { ChatSession, ChatMessage, InjectedSource, PendingInjection, StreamState } from '../lib/store';
import { uploadFiles, adoptOversize } from '../lib/api';
import type { UploadedFile } from '../lib/api';
import { IconArrowUp, IconStop, IconPlus, IconFile, IconArrowLeft, IconSideSession } from './icons';

interface ChatPageProps {
  apiDirect: boolean;
  session: ChatSession;
  stream?: StreamState;          // 进行中的流式态（来自 App，切页也不丢）
  onSend: (displayText: string, attachments?: UploadedFile[]) => void;
  onStop: () => void;
  onResend: (
    userIndex: number,
    displayText: string,
    attachments?: UploadedFile[],
    legacyAgentText?: string,
  ) => void; // 重试：仅对最后一轮
  onQuestionAnswered?: (questionId: string) => void;   // 某道问答题提交成功（App 记录答过，重放不再出现）
  onQuestionClosed?: (id: string, status: string) => void;
  sideCount?: number;                           // 当前主会话的旁路会话数量（角标）
  onOpenSidePanel: (presetSideId?: string) => void; // 打开旁路会话面板（仅主会话页调用，旁路会话页无此入口）
  onSelectSession: (id: string) => void;        // 旁路会话页「返回主会话」跳转
  parentSessionId?: string;                     // 所属主会话 id（父会话已删除时为空 → 隐藏返回入口，避免跳到不存在的会话）
  pendingInjections?: PendingInjection[];       // 已带回、待随下一次提问送达的旁路结论
  onSendInjectionNow?: () => void;             // 立即把待带入结论作为一轮真实请求发出
  onRemoveInjection?: (injectionId: string) => void; // 移除一条待带入结论
}

// 空态推荐（贴合 Easel 社媒创作场景）
const SUGGESTIONS = [
  { icon: '🔥', title: ui("蹭个热点"), prompt: '看看现在微博和抖音有什么热搜，挑几个适合我做二创的选题' },
  { icon: '✍️', title: ui("写小红书文案"), prompt: '帮我写一条小红书种草文案，主题先问我' },
  { icon: '🎴', title: ui("做金句卡片"), prompt: '把一句走心的话做成一张适合发朋友圈的金句卡片' },
  { icon: '🎬', title: ui("口播脚本"), prompt: '帮我写一条 60 秒的口播短视频脚本，主题先问我' },
];

function greeting(): string {
  const h = new Date().getHours();
  const g = h < 6 ? ui("夜深了") : h < 12 ? ui("上午好") : h < 14 ? ui("中午好") : h < 18 ? ui("下午好") : ui("晚上好");
  return ui("{0}，想创作点什么？", g);
}

/**
 * 消息上的旁路结论来源说明。
 * 「立即发送」时气泡正文本身就是带回内容 → 只留一行来源标签；
 * 随用户提问自动带入时气泡是用户原话 → 折叠展开，让用户能读到带回了什么。
 */
function InjectedNote({ message, sources }: { message: ChatMessage; sources: InjectedSource[] }) {
  const label = ui("⤷ 已带入旁路结论：{0}", sources.map((src) => `「${src.sideTitle}」`).join('、'));
  const hidden = sources.filter(
    (src): src is InjectedSource & { text: string } =>
      !!src.text && !message.content.includes(src.text),
  );
  if (!hidden.length) return <div className="chat-injected-tag">{label}</div>;
  return (
    <details className="chat-injected">
      <summary className="chat-injected-tag">{label}</summary>
      {hidden.map((src) => (
        <div className="chat-injected-item" key={src.sideId}>
          <span className="chat-injected-src">「{src.sideTitle}」</span>
          <div className="chat-injected-text">{src.text}</div>
        </div>
      ))}
    </details>
  );
}

export default function ChatPage({ apiDirect, session, stream, onSend, onStop, onResend, onQuestionAnswered, onQuestionClosed, sideCount, onOpenSidePanel, onSelectSession, parentSessionId, pendingInjections, onSendInjectionNow, onRemoveInjection }: ChatPageProps) {
  const [input, setInput] = useState('');
  const [attachments, setAttachments] = useState<UploadedFile[]>([]);
  const [uploading, setUploading] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const [maxMb, setMaxMb] = useState(50);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const isComposingRef = useRef(false);

  const isStreaming = !!stream;
  const isEmpty = session.messages.length === 0 && !isStreaming;
  // 任务恢复面板只在「确实有悬空用户轮」且「不在流式中」时出现：
  // 流式中这一轮正在被处理，不属于恢复场景；此时并发查询还会撞上 run 尚未落库而误报 404。
  const lastRole = session.messages[session.messages.length - 1]?.role;
  const recoveryTurnId = session.pendingTurnId && !isStreaming && lastRole === 'user'
    ? session.pendingTurnId : undefined;
  const queued = pendingInjections || [];

  useEffect(() => {
    fetch('/api/upload/limits').then((r) => r.json())
      .then((d) => { if (d?.max_mb) setMaxMb(d.max_mb); }).catch(() => {});
  }, []);

  const doUpload = async (fs: FileList | File[]) => {
    const arr = Array.from(fs);
    if (!arr.length) return;
    const cap = maxMb * 1024 * 1024;
    const big = arr.filter((f) => f.size > cap);
    const small = arr.filter((f) => f.size <= cap);

    if (big.length) {
      // 超限：不走上传通道，复制进收件箱后作为普通附件（界面零新增元素）
      setUploading(true);
      try {
        const saved = await adoptOversize(big, session.id);
        setAttachments((a) => [...a, ...saved]);
      } catch (err) {
        alert((err as Error).message || ui("超限文件处理失败"));
      } finally {
        setUploading(false);
      }
    }
    if (!small.length) return;
    setUploading(true);
    try {
      const saved = await uploadFiles(small, session.id);
      setAttachments((a) => [...a, ...saved]);
    } catch (err) {
      alert((err as Error).message || ui("上传失败"));
    } finally {
      setUploading(false);
    }
  };
  const onDrop = (e: React.DragEvent) => {
    e.preventDefault(); setDragOver(false);
    if (e.dataTransfer.files?.length) doUpload(e.dataTransfer.files);
  };
  const onPaste = (e: React.ClipboardEvent) => {
    if (e.clipboardData.files?.length) { e.preventDefault(); doUpload(e.clipboardData.files); }
  };
  const removeAttachment = (path: string) => setAttachments((a) => a.filter((x) => x.path !== path));

  useEffect(() => {
    if (!isEmpty) messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [session.messages, stream?.content, stream?.thinking, stream?.activity, stream?.stillWorking, isEmpty]);

  useEffect(() => {
    const el = textareaRef.current;
    if (el) {
      el.style.height = 'auto';
      el.style.height = Math.min(el.scrollHeight, 180) + 'px';
    }
  }, [input]);

  const handleSend = () => {
    const trimmed = input.trim();
    if ((!trimmed && attachments.length === 0) || isStreaming || uploading) return;
    // 附件通过结构化字段发送；用户消息气泡只显示用户实际输入的文字。
    onSend(trimmed, attachments);
    setInput('');
    setAttachments([]);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    // 输入法确认候选词/英文的回车交给输入法处理，不能触发发送。
    // 部分浏览器先触发 compositionend，此时仍需用 229 识别输入法按键。
    if (isComposingRef.current || e.nativeEvent.isComposing || e.nativeEvent.keyCode === 229) return;
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  };

  const inputBox = (hero: boolean) => (
    <div className={`composer ${hero ? 'composer-hero' : ''} ${dragOver ? 'composer-drag' : ''}`}
      onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
      onDragLeave={(e) => { e.preventDefault(); setDragOver(false); }}
      onDrop={onDrop}>
      {attachments.length > 0 && (
        <div className="composer-attachments">
          {attachments.map((a) => (
            <span key={a.path} className="attach-chip" title={a.path}>
              <IconFile size={12} /> <span className="attach-name">{a.name}</span>
              <button className="attach-x" onClick={() => removeAttachment(a.path)} title={ui("移除")}>×</button>
            </span>
          ))}
        </div>
      )}
      <div className="composer-top">
        {apiDirect ? <span className="composer-hint">{ui("API 直连 · 文字与附件分析")}</span>
          : <BrushEntry onPick={(t) => { setInput(t); requestAnimationFrame(() => textareaRef.current?.focus()); }} />}
        <textarea
          ref={textareaRef}
          className="chat-input"
          placeholder={dragOver ? ui("松手上传素材…") : hero ? ui("把你的想法告诉我，选题 / 文案 / 卡片 / 视频 / 发布都行…（可拖入图片/文档当素材）") : ui("发消息…（Enter 发送，Shift+Enter 换行，可拖入/粘贴素材）")}
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onCompositionStart={() => { isComposingRef.current = true; }}
          onCompositionEnd={() => { isComposingRef.current = false; }}
          onBlur={() => { isComposingRef.current = false; }}
          onKeyDown={handleKeyDown}
          onPaste={onPaste}
          rows={1}
          autoFocus={hero}
        />
      </div>
      <input ref={fileInputRef} type="file" multiple hidden
        onChange={(e) => { if (e.target.files) doUpload(e.target.files); e.target.value = ''; }} />
      <div className="composer-bar">
        <button className="composer-attach-btn" onClick={() => fileInputRef.current?.click()}
          disabled={isStreaming || uploading} title={ui("添加素材（图片/文档）；超过 {0}MB 的大文件将自动存为本地素材（不走上传）", maxMb)}>
          <IconPlus size={15} /> {uploading ? ui("上传中…") : ui("素材")}
        </button>
        <span className="composer-hint">{isStreaming ? ui("生成中…") : ui("Enter 发送 · Shift+Enter 换行")}</span>
        {isStreaming ? (
          <button className="send-btn" onClick={onStop} title={ui("停止生成")}><IconStop size={15} /></button>
        ) : (
          <button className="send-btn" onClick={handleSend} disabled={(!input.trim() && !attachments.length) || uploading} title={ui("发送")}><IconArrowUp size={17} /></button>
        )}
      </div>
    </div>
  );

  // 待带入的旁路结论：随下一次提问送达；也可立即发送或逐条移除
  const injectionBar = queued.length > 0 && (
    <div className="chat-injection-bar">
      <span className="chat-injection-label">
        {ui("⤷ 已带回")} {queued.length} {ui("条旁路结论，将随下一次提问一并送达")}
      </span>
      <div className="chat-injection-items">
        {queued.map((entry) => (
          <span className="chat-injection-chip" key={entry.id} title={entry.text}>
            <span className="chat-injection-chip-title">{entry.sideTitle}</span>
            {onRemoveInjection && (
              <button className="chat-injection-x" onClick={() => onRemoveInjection(entry.id)} title={ui("不带入了")}>×</button>
            )}
          </span>
        ))}
      </div>
      {onSendInjectionNow && (
        <button className="chat-injection-send" onClick={onSendInjectionNow} disabled={isStreaming}
          title={isStreaming ? ui("主对话正在生成，结束后可立即发送") : ui("把带回结论作为一轮消息立即发送")}>
          {ui("立即发送")}
        </button>
      )}
    </div>
  );

  // ---- 空态：居中欢迎页 ----
  if (isEmpty) {
    return (
      <div className="chat-page">
        {injectionBar}
        <div className="chat-hero">
          <div className="chat-hero-brand">
            <img src="./static/easel-icon-transparent.png" alt="" />
            <span>Easel</span>
          </div>
          <h1 className="chat-hero-title">{greeting()}</h1>
          <p className="chat-hero-sub">{apiDirect ? ui("API 直连：写文案、策划选题、分析附件。本机工具和自动发布未启用。")
            : ui("从选题到发布，一站式帮你把想法做成能发的内容。")}</p>
          {inputBox(true)}
          <div className="suggestions">
            {SUGGESTIONS.filter((s) => !apiDirect || [ui("写小红书文案"), ui("口播脚本")].includes(s.title)).map((s) => (
              <button key={s.title} className="card card-hover suggestion-card"
                onClick={() => { if (!isStreaming) onSend(s.prompt); }}>
                <span className="suggestion-icon">{s.icon}</span>
                <span className="suggestion-body">
                  <span className="suggestion-title">{s.title}</span>
                  <span className="suggestion-text">{s.prompt}</span>
                </span>
              </button>
            ))}
          </div>
        </div>
      </div>
    );
  }

  // ---- 对话态 ----
  const displayMessages: ChatMessage[] = [...session.messages];
  if (isStreaming) displayMessages.push({ role: 'assistant', content: stream!.content || '' });

  return (
    <div className="chat-page">
      {/* 对话页顶部入口：主会话 → 打开旁路面板；旁路会话 → 仅保留「返回主会话」，不在此处再开旁路 */}
      {parentSessionId ? (
        <div className="chat-side-anchor">
          <button className="chat-side-btn chat-side-icon"
            onClick={() => onSelectSession(parentSessionId)}
            title={ui("返回所属主会话")}>
            <IconArrowLeft size={15} />
          </button>
        </div>
      ) : session.messages.length > 0 ? (
        <div className="chat-side-anchor">
          <button className="chat-side-btn chat-side-icon"
            onClick={() => onOpenSidePanel(undefined)}
            title={sideCount ? ui("旁路会话 · {0} 条", sideCount) : ui("旁路会话（与主对话互不干扰）")}>
            <IconSideSession size={15} />
            {!!sideCount && <span className="chat-side-count">{sideCount}</span>}
          </button>
        </div>
      ) : null}
      {/* 待带入的旁路结论：随下一次提问送达；也可立即发送或逐条移除 */}
      {injectionBar}
      <div className="chat-messages">
        <div className="chat-thread">
          {displayMessages.map((msg, i) => {
            const isLast = i === displayMessages.length - 1;
            const live = isStreaming && isLast && msg.role === 'assistant';
            const isFinal = !live && i < session.messages.length;
            let actions;
            if (isFinal) {
              const copy = () => navigator.clipboard?.writeText(msg.content);
              // 只允许对「最后一轮」重试，契合 OpenClaw append-only 模型（不改写历史）；已移除编辑
              const isLastFinal = i === session.messages.length - 1;
              if (msg.role === 'user') {
                actions = {
                  onCopy: copy,
                  onRetry: isLastFinal
                    ? () => onResend(i, msg.content, msg.attachments, msg.agentContent)
                    : undefined,
                  canModify: !isStreaming,
                };
              } else {
                const pi = i - 1;
                const prevUser = pi >= 0 && session.messages[pi]?.role === 'user' ? session.messages[pi] : null;
                actions = {
                  onCopy: copy,
                  onRetry: (isLastFinal && prevUser)
                    ? () => onResend(pi, prevUser.content, prevUser.attachments, prevUser.agentContent)
                    : undefined,
                  canModify: !isStreaming,
                };
              }
            }
            return (
              <div key={`${i}-${msg.role}`}>
              <MessageBubble
                key={`${i}-${msg.role}`}
                message={msg}
                isStreaming={live}
                thinking={live ? stream!.thinking : ''}
                activity={live ? stream!.activity : ''}
                stillWorking={live ? stream!.stillWorking : ''}
                actions={actions}
              />
              {!live && msg.injectedFrom && msg.injectedFrom.length > 0 && (
                <InjectedNote message={msg} sources={msg.injectedFrom} />
              )}
              {!live && msg.questions && <QuestionCards questions={msg.questions} onDone={onQuestionAnswered} onClosed={onQuestionClosed} />}
              </div>
            );
          })}
          {isStreaming && (stream!.questions?.length ?? 0) > 0 && (
            <QuestionCards questions={stream!.questions || []} onDone={(qid) => onQuestionAnswered?.(qid)} onClosed={onQuestionClosed} />
          )}
          {recoveryTurnId && <RunRecovery key={recoveryTurnId} turnId={recoveryTurnId} />}
          <div ref={messagesEndRef} />
        </div>
      </div>

      <div className="chat-input-area">
        <div className="chat-input-inner">{inputBox(false)}</div>
      </div>
    </div>
  );
}