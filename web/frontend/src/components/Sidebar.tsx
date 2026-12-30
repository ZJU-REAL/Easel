import LanguageButton from './LanguageButton';
import { ui } from '../lib/locale.ts';
import { useEffect, useState } from 'react';
import type { ChatSession } from '../lib/store';
import type { ComponentType } from 'react';
import {
  IconChat, IconSkills, IconOutputs, IconAccounts, IconProfile,
  IconNewChat, IconEdit, IconArchive, IconUnarchive, IconTrash, IconChevron,
  IconDashboard, IconSideSession,
} from './icons';
import { IconGear } from './settingsIcons';
import ThemeToggle from './ThemeToggle';

export type Page = 'dashboard' | 'chat' | 'trends' | 'ideas' | 'calendar' | 'publish' | 'breakdown' | 'skills' | 'outputs' | 'accounts' | 'profile';

interface SidebarProps {
  currentPage: Page;
  onPageChange: (page: Page) => void;
  sessions: ChatSession[];
  activeSessionId: string | null;
  onSessionSelect: (id: string) => void;
  onSessionDelete: (id: string) => void;
  onSessionRename: (id: string, title: string) => void;
  onSessionArchive: (id: string, archived: boolean) => void;
  onNewChat: () => void;
  gatewayStatus: string;
  apiDirect: boolean;
  agentRuntime: string;
  onOpenSettings: () => void;
}

// 主导航（精简）；热点雷达/选题库/内容日历/发布中心 收进「工作台」，不占侧栏
const NAV: { page: Page; Icon: ComponentType<{ size?: number }>; label: string }[] = [
  { page: 'dashboard', Icon: IconDashboard, label: ui("工作台") },
  { page: 'chat', Icon: IconChat, label: ui("对话") },
  { page: 'skills', Icon: IconSkills, label: ui("技能库") },
  { page: 'outputs', Icon: IconOutputs, label: ui("内容库") },
  { page: 'accounts', Icon: IconAccounts, label: ui("账号") },
  { page: 'profile', Icon: IconProfile, label: ui("画像") },
];

export default function Sidebar({
  currentPage,
  onPageChange,
  sessions,
  activeSessionId,
  onSessionSelect,
  onSessionDelete,
  onSessionRename,
  onSessionArchive,
  onNewChat,
  gatewayStatus,
  apiDirect,
  onOpenSettings,
}: SidebarProps) {
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState('');
  const [showArchived, setShowArchived] = useState(false);
  // 旁路会话默认折叠在所属主会话下：记录哪些主会话被手动展开（避免侧栏被大量旁路刷屏）
  const [expandedIds, setExpandedIds] = useState<Set<string>>(new Set());

  const startRename = (s: ChatSession) => { setRenamingId(s.id); setRenameValue(s.title); };
  const commitRename = () => {
    if (renamingId) onSessionRename(renamingId, renameValue);
    setRenamingId(null);
  };

  const visible = sessions.filter((s) => !s.archived && (s.messages.length > 0 || s.id === activeSessionId));
  // 主会话 / 旁路会话分开：旁路挂在所属主会话下，父会话已删除的作为孤儿单独列出
  const mains = visible.filter((s) => !s.parentSessionId);
  const orphans = visible.filter((s) => s.parentSessionId && !sessions.some((p) => p.id === s.parentSessionId));
  const archived = sessions.filter((s) => s.archived);
  const childrenOf = (parentId: string) => visible.filter((s) => s.parentSessionId === parentId);

  // 当前停在某个旁路会话时，自动展开它的父会话，让「我在哪条支线」一目了然
  const activeParentId = sessions.find((s) => s.id === activeSessionId)?.parentSessionId;
  useEffect(() => {
    if (!activeParentId) return;
    setExpandedIds((prev) => (prev.has(activeParentId) ? prev : new Set(prev).add(activeParentId)));
  }, [activeParentId]);

  const toggleExpand = (id: string) => setExpandedIds((prev) => {
    const next = new Set(prev);
    if (next.has(id)) next.delete(id); else next.add(id);
    return next;
  });

  const renderItem = (s: ChatSession, isArchived: boolean, depth: 0 | 1 = 0) => {
    if (renamingId === s.id) {
      return (
        <div key={s.id} className={`session-item ${depth === 1 ? 'session-sub' : ''}`}>
          <input
            className="session-rename-input"
            value={renameValue}
            autoFocus
            onChange={(e) => setRenameValue(e.target.value)}
            onClick={(e) => e.stopPropagation()}
            onKeyDown={(e) => {
              if (e.key === 'Enter') commitRename();
              else if (e.key === 'Escape') setRenamingId(null);
            }}
            onBlur={commitRename}
          />
        </div>
      );
    }
    // 血缘提示：旁路会话 tooltip 指向父会话标题（父已删除则降级提示，不崩溃）
    const parent = s.parentSessionId ? sessions.find((p) => p.id === s.parentSessionId) : undefined;
    const derivedTip = s.parentSessionId
      ? (parent ? ui("派生自「{0}」", parent.title) : ui("所属主会话已删除"))
      : undefined;
    const kids = depth === 0 ? childrenOf(s.id) : [];
    const expanded = expandedIds.has(s.id);
    // 旁路会话的「旁路 · 」前缀由派生时注入，用于旧版平铺列表区分；
    // 现在旁路已嵌套并用分支图标标识，侧栏显示时去掉该前缀，只留真实标题。
    const displayTitle = s.parentSessionId ? s.title.replace(/^旁路\s*·\s*/, '') : s.title;

    const row = (
      <div
        key={s.id}
        className={`session-item ${depth === 1 ? 'session-sub' : ''} ${s.id === activeSessionId ? 'active' : ''}`}
        onClick={() => onSessionSelect(s.id)}
      >
        {depth === 0 && kids.length > 0 ? (
          <button className={`session-toggle ${expanded ? 'open' : ''}`}
            onClick={(e) => { e.stopPropagation(); toggleExpand(s.id); }}
            title={expanded ? ui("收起旁路会话") : ui("展开 {0} 条旁路会话", kids.length)}>
            <IconChevron size={12} />
          </button>
        ) : (
          <span className={`session-lead ${s.parentSessionId ? 'side' : ''}`}>
            {s.parentSessionId ? <IconSideSession size={12} /> : null}
          </span>
        )}
        <span className="session-item-title" title={derivedTip || displayTitle}>{displayTitle}</span>
        {depth === 0 && kids.length > 0 && (
          <span className="session-side-count" title={ui("{0} 条旁路会话", kids.length)}>{kids.length}</span>
        )}
        <div className="session-actions">
          <button className="session-act" title={ui("重命名")}
            onClick={(e) => { e.stopPropagation(); startRename(s); }}><IconEdit size={14} /></button>
          <button className="session-act" title={isArchived ? ui("取消归档") : ui("归档")}
            onClick={(e) => { e.stopPropagation(); onSessionArchive(s.id, !isArchived); }}>
            {isArchived ? <IconUnarchive size={14} /> : <IconArchive size={14} />}
          </button>
          <button className="session-act danger" title={ui("删除")}
            onClick={(e) => { e.stopPropagation(); onSessionDelete(s.id); }}><IconTrash size={14} /></button>
        </div>
      </div>
    );

    return (
      <div key={s.id} className="session-group">
        {row}
        {kids.length > 0 && expanded && (
          <div className="session-children">
            {kids.map((k) => renderItem(k, isArchived, 1))}
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="sidebar">
      <div className="sidebar-header">
        <div className="sidebar-logo">
          <img className="sidebar-logo-icon" src="./static/easel-icon-transparent.png" alt="" />
          <h1>Easel</h1>
          <LanguageButton />
          <ThemeToggle />
        </div>
      </div>

      <nav className="sidebar-nav">
        {NAV.map(({ page, Icon, label }) => (
          <button
            key={page}
            className={`nav-item ${currentPage === page ? 'active' : ''}`}
            onClick={() => onPageChange(page)}
          >
            <span className="nav-icon"><Icon size={18} /></span>
            {label}
          </button>
        ))}
      </nav>

      <div className="sidebar-section">
        <div className="sidebar-section-header">
          <span className="sidebar-section-title">{ui("对话")}</span>
          <button className="new-chat-btn" onClick={onNewChat} title={ui("新建对话")}>
            <IconNewChat size={13} /> {ui("新对话")}
          </button>
        </div>
        {mains.map((s) => renderItem(s, false))}
        {orphans.map((s) => renderItem(s, false))}

        {archived.length > 0 && (
          <>
            <div className="archived-header" onClick={() => setShowArchived((v) => !v)}>
              <span className={`archived-chevron ${showArchived ? 'open' : ''}`}><IconChevron size={12} /></span>
              {ui("已归档 ·")} {archived.length}
            </div>
            {showArchived && archived.map((s) => renderItem(s, true))}
          </>
        )}
      </div>

      {/* 派生粒度菜单已移至对话页顶部按钮（ChatPage side popover) */}

      <div className="sidebar-status">
        <span className={`status-dot ${gatewayStatus === 'connected' ? '' : 'offline'}`} />
        <span className="sidebar-status-text">{gatewayStatus === 'connected'
          ? (apiDirect ? ui("文字对话") : ui("创作助手"))
          : gatewayStatus === 'disconnected'
            ? ui("请检查设置")
            : ui("加载中…")}</span>
        <button className="settings-gear" onClick={onOpenSettings} title={ui("设置（模型 · 环境 · 更多）")}>
          <IconGear size={13} /> {ui("设置")}
        </button>
      </div>
    </div>
  );
}