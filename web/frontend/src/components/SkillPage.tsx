import { ui, locale } from '../lib/locale.ts';
import { useState, useEffect, useMemo } from 'react';
import type { ComponentType } from 'react';
import { fetchSkills } from '../lib/api';
import type { SkillItem } from '../lib/api';
import SkillDrawer from './SkillDrawer';
import { displayName } from '../lib/skillDisplayNames';
import { planningSkillIcons } from './skillIconsPlanning';
import { produceSkillIcons } from './skillIconsProduce';
import { publishSkillIcons } from '../lib/skillIconsPublish';
import { brandSkillIcons } from './skillIconsBrand';
import {
  IconSearch, IconCompass, IconSkills, IconSend, IconChart, IconLayers,
  IconVideo, IconImage, IconMusic, IconMic, IconText, IconLayout, IconProfile, IconOutputs,
  IconAlgorithmUpdates, IconCompetitorAnalysis, IconContentGap, IconPlatformDiff, IconEventCalendar,
  IconNewsIntel, IconRssFeed, IconTrendingTopics, IconAudienceUgc,
} from './icons';

interface SkillPageProps {
  persona: string;
}

type IconC = ComponentType<{ size?: number }>;
type LayerMeta = { key: string; label: string; Icon: IconC; color: string };

const LAYERS: LayerMeta[] = [
  { key: 'discover', label: ui("发现"), Icon: IconSearch, color: 'var(--layer-discover)' },
  { key: 'plan', label: ui("策划"), Icon: IconCompass, color: 'var(--layer-plan)' },
  { key: 'produce', label: ui("制作"), Icon: IconSkills, color: 'var(--layer-produce)' },
  { key: 'publish', label: ui("发布"), Icon: IconSend, color: 'var(--layer-publish)' },
  { key: 'attribute', label: ui("归因"), Icon: IconChart, color: 'var(--layer-attribute)' },
  { key: 'general', label: ui("通用"), Icon: IconLayers, color: 'var(--layer-general)' },
];
const LAYER_META: Record<string, LayerMeta> = Object.fromEntries(LAYERS.map((l) => [l.key, l]));
const OTHER: LayerMeta = { key: 'other', label: ui("其他"), Icon: IconLayers, color: 'var(--layer-general)' };

const specific: Record<string, IconC> = {
    'skill-algorithm-updates': IconAlgorithmUpdates,
    'skill-competitor-analysis': IconCompetitorAnalysis,
    'skill-content-gap-analysis': IconContentGap,
    'skill-cross-platform-diff': IconPlatformDiff,
    'skill-event-calendar': IconEventCalendar,
    'skill-news-intelligence': IconNewsIntel,
    'skill-rss-aggregator': IconRssFeed,
    'skill-trending-topics': IconTrendingTopics,
    'skill-ugc-discovery': IconAudienceUgc,
    ...planningSkillIcons,
    ...produceSkillIcons,
    ...publishSkillIcons,
    ...brandSkillIcons,
};

// 按 skill 名关键词映射线性图标（无匹配退回层图标）
function iconFor(name: string, LayerIcon: IconC): IconC {
  const n = name.toLowerCase();
  if (Object.hasOwn(specific, n)) return specific[n];
  const map: [RegExp, IconC][] = [
    [/video|clip|reframe|highlight|beat|slideshow|intro|chapter/, IconVideo],
    [/image|img|photo|poster|infographic|comparison|meme|remove-bg|green-screen|enhance/, IconImage],
    [/music|audio|bgm|mix|denoise/, IconMusic],
    [/voice|tts|clone|subtitle/, IconMic],
    [/card|xhs|xiaohongshu|note/, IconLayout],
    [/copy|writ|text|polish|condens|style|format|content/, IconText],
    [/chart|data|report|roi|analy|insight|scor/, IconChart],
    [/publish|upload|wechat|zhihu|bilibili|douyin|kuaishou|channel/, IconSend],
    [/rss|trend|news|discover|ugc|competitor|hot/, IconSearch],
    [/profile|persona|brand|position|audience/, IconProfile],
    [/schedul|calendar|plan|strategy|campaign|matrix/, IconCompass],
    [/asset|template|batch|doc|mindmap|link/, IconOutputs],
  ];
  for (const [re, C] of map) if (re.test(n)) return C;
  return LayerIcon;
}

const LAYER_DESC: Record<string, string> = {
  discover: ui("发现层技能"), plan: ui("策划层技能"), produce: ui("制作层技能"),
  publish: ui("发布层技能"), attribute: ui("归因层技能"), general: ui("通用技能"), other: ui("技能"),
};

export default function SkillPage({ persona }: SkillPageProps) {
  const [skills, setSkills] = useState<SkillItem[]>([]);
  const [error, setError] = useState('');
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState<string | null>(null);

  const load = () => {
    fetchSkills().then(setSkills).catch(() => setError(ui("加载 SKILL 列表失败")));
  };
  useEffect(load, []);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return skills;
    return skills.filter((s) =>
      s.name.toLowerCase().includes(q) || (s.description || '').toLowerCase().includes(q) || ui(displayName(s.name)).toLowerCase().includes(q));
  }, [skills, query]);

  const grouped = useMemo(() => {
    const g: Record<string, SkillItem[]> = {};
    for (const s of filtered) {
      const key = Object.hasOwn(LAYER_META, s.layer) ? s.layer : 'other';
      (g[key] ||= []).push(s);
    }
    return g;
  }, [filtered]);

  const orderedLayers = [...LAYERS, OTHER].filter((l) => grouped[l.key]?.length);
  const needApiCount = skills.filter((s) => s.needsApi && !s.apiConfigured).length;

  return (
    <div className="skills-page">
      <div className="skills-page-head">
        <h1 className="page-title">{ui("技能库")}</h1>
        <p className="page-subtitle">
          {ui("共")} {skills.length} {ui("个技能，按流水线层分区浏览。点卡片查看说明、就地运行；\n          标")} <span className="badge badge-warn" style={{ padding: '1px 7px' }}>{ui("需 API")}</span> {ui("的需先配置密钥")}
          {needApiCount > 0 && ui("（当前 {0} 个待配置）", needApiCount)}{locale === "en" ? "." : "。"}
        </p>
        <div className="skill-search">
          <span className="skill-search-ic"><IconSearch size={16} /></span>
          <input
            className="field"
            placeholder={ui("搜索技能名或描述…")}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          {query && <button className="btn btn-ghost btn-sm" onClick={() => setQuery('')}>{ui("清除")}</button>}
        </div>
      </div>

      {error && <div style={{ color: 'var(--red)', maxWidth: 1100, margin: '16px auto' }}>{error}</div>}

      <div className="skills-body">
        {orderedLayers.length === 0 && !error && (
          <div className="empty-state" style={{ height: 240 }}>
            <div className="empty-icon"><IconSearch size={40} /></div>
            <p>{ui("没有匹配「")}{query}{ui("」的技能")}</p>
          </div>
        )}

        {orderedLayers.map((layer) => (
          <section key={layer.key}>
            <div className="section-title">
              <span className="section-ic" style={{ color: layer.color }}><layer.Icon size={15} /></span>
              {layer.label}
              <span style={{ color: 'var(--text-tertiary)', fontWeight: 500 }}>· {grouped[layer.key].length}</span>
            </div>
            <div className="skill-grid">
              {grouped[layer.key].map((s) => {
                const meta = Object.hasOwn(LAYER_META, s.layer) ? LAYER_META[s.layer] : OTHER;
                const Icon = iconFor(s.name, meta.Icon);
                return (
                  <div
                    key={s.name}
                    className="card card-hover skill-card"
                    role="button"
                    tabIndex={0}
                    onClick={() => setSelected(s.name)}
                    onKeyDown={(event) => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); setSelected(s.name); } }}
                  >
                    <div className="skill-card-icon" style={{ color: meta.color }}><Icon size={26} /></div>
                    <div className="skill-card-content">
                      <div className="skill-card-head">
                        <div className="skill-card-name">{ui(displayName(s.name))}</div>
                        {s.needsApi && (s.apiConfigured
                          ? <span className="badge badge-ok">{ui("已配置")}</span>
                          : <span className="badge badge-warn" title={ui("需要配置 API key")}>{ui("需 API")}</span>)}
                      </div>
                      <div className="skill-card-desc">{s.description?.trim() || LAYER_DESC[layer.key]}</div>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        ))}
      </div>

      {selected && (
        <SkillDrawer
          skillName={selected}
          persona={persona}
          onClose={() => setSelected(null)}
          onConfigured={load}
        />
      )}
    </div>
  );
}
