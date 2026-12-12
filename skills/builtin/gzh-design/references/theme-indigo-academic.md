# 公众号排版组件库 —— 靛蓝学术风

> 适用题材：典籍解读、版本考据、知识科普、方法论拆解、行业研究长文
> 气质关键词：克制、可信、层次分明、脚注感
> 主色 `#1e40af` 靛蓝（学术权威）/ 点缀 `#b45309` 琥珀（重点批注）
> 生成阶段一律从本文件取 HTML，不要手写；`<span leaf="">` 必须包裹所有文本节点。

## 设计变量速查表

| 变量 | 色值 | 用途 |
|------|------|------|
| 主色 | `#1e40af` | 章节标题、关键词加粗、左竖条 |
| 主色浅 | `#dbeafe` | 标签底色、引用框左边线 |
| 主色淡 | `#eff6ff` | 信息卡背景 |
| 点缀色 | `#b45309` | 批注、关键数据、下划线强调 |
| 点缀浅 | `#fef3c7` | 高亮背景 |
| 标题色 | `#111827` | 大标题、封面主标题 |
| 正文色 | `#1f2937` | 正文 |
| 弱文本 | `#6b7280` | 注释、来源、日期 |
| 分割线 | `#e5e7eb` | 段落分隔 |
| 正文下划线 | `border-bottom:2px solid #bfdbfe;font-weight:600;` | 关键词默认标记 |

## 组件 1 全局容器

```html
<section style="max-width:100%;margin:0 auto;padding:0 2px;font-size:16px;line-height:1.85;color:#1f2937;letter-spacing:.2px;">
  <span leaf="">正文内容</span>
</section>
```

## 组件 2 封面（学术标题卡）

```html
<section style="margin:0 0 24px;padding:26px 22px;background:linear-gradient(135deg,#1e40af 0%,#1e3a8a 100%);border-radius:2px;">
  <section style="font-size:11px;letter-spacing:3px;color:#bfdbfe;margin:0 0 12px;"><span leaf="">DEEP READING</span></section>
  <section style="font-size:23px;font-weight:700;color:#ffffff;line-height:1.45;margin:0 0 12px;"><span leaf="">主标题写在这里</span></section>
  <section style="font-size:13px;color:#dbeafe;line-height:1.7;"><span leaf="">副标题：一句话说明本文解决什么问题</span></section>
</section>
```

## 组件 3 章节标题 chapter-title（编号 + 左竖条）

```html
<section style="margin:32px 0 16px;padding-left:12px;border-left:4px solid #1e40af;">
  <section style="font-size:12px;letter-spacing:2px;color:#1e40af;font-weight:600;margin:0 0 4px;"><span leaf="">01</span></section>
  <section style="font-size:19px;font-weight:700;color:#111827;line-height:1.5;"><span leaf="">章节标题</span></section>
</section>
```

## 组件 4 正文段落

```html
<section style="margin:0 0 18px;font-size:16px;line-height:1.85;color:#1f2937;">
  <span leaf="">段落正文。关键词用下划线标记，结论用加粗。</span>
</section>
```

## 组件 5 行内样式

### 5a. 主色加粗（核心概念、关键结论）

```html
<span leaf="" style="color:#1e40af;font-weight:700;">核心概念</span>
```

### 5b. 关键词下划线（正文默认标记，每段 1-2 处）

```html
<span leaf="" style="border-bottom:2px solid #bfdbfe;font-weight:600;">关键词</span>
```

### 5c. 琥珀高亮（最想让读者记住的短语，每篇不超过 5 处）

```html
<span leaf="" style="background:#fef3c7;padding:1px 3px;border-radius:2px;">关键数据</span>
```

### 5d. 弱化注释（版本出处、资料来源）

```html
<span leaf="" style="font-size:13px;color:#6b7280;">—— 《道德经》王弼本</span>
```

### 5e. 行内代码

```html
<span leaf="" style="background:#f3f4f6;padding:2px 5px;border-radius:2px;font-family:Menlo,Consolas,monospace;font-size:14px;color:#1e40af;">code</span>
```

## 组件 6 引言卡

```html
<section style="margin:0 0 24px;padding:16px 18px;background:#eff6ff;border-left:3px solid #1e40af;border-radius:0 2px 2px 0;">
  <span leaf="" style="font-size:15px;line-height:1.8;color:#1e3a8a;">引言：一句话切入主题，给读者一个继续读下去的理由。</span>
</section>
```

## 组件 7 提示框

### 7a. 信息框（说明、前提、定义）

```html
<section style="margin:0 0 20px;padding:14px 16px;background:#eff6ff;border-radius:2px;">
  <section style="font-size:12px;font-weight:700;color:#1e40af;letter-spacing:1px;margin:0 0 6px;"><span leaf="">说明</span></section>
  <section style="font-size:15px;line-height:1.75;color:#1f2937;"><span leaf="">补充说明内容。</span></section>
</section>
```

### 7b. 批注框（考据、异文、争议）

```html
<section style="margin:0 0 20px;padding:14px 16px;background:#fffbeb;border-radius:2px;">
  <section style="font-size:12px;font-weight:700;color:#b45309;letter-spacing:1px;margin:0 0 6px;"><span leaf="">批注</span></section>
  <section style="font-size:15px;line-height:1.75;color:#78350f;"><span leaf="">异文与争议说明。</span></section>
</section>
```

## 组件 8 对比表格（映射表 / 对校表）

```html
<section style="margin:0 0 22px;border-top:2px solid #1e40af;">
  <section style="display:block;padding:10px 12px;background:#f9fafb;border-bottom:1px solid #e5e7eb;font-size:13px;font-weight:700;color:#111827;"><span leaf="">表头一</span></section>
  <section style="display:block;padding:10px 12px;border-bottom:1px solid #e5e7eb;font-size:14px;line-height:1.7;color:#1f2937;"><span leaf="">单元格内容</span></section>
</section>
```

## 组件 9 编号清单

```html
<section style="margin:0 0 8px;padding-left:30px;position:static;">
  <span leaf="" style="color:#1e40af;font-weight:700;">01</span>
  <span leaf="" style="margin-left:10px;font-size:15px;line-height:1.8;color:#1f2937;">清单条目内容</span>
</section>
```

## 组件 10 金句 / 引文

```html
<section style="margin:26px 0;padding:18px 20px;background:#f9fafb;border-left:3px solid #b45309;">
  <span leaf="" style="font-size:16px;line-height:1.8;color:#111827;font-style:italic;">金句或原文引用。</span>
</section>
```

## 组件 11 分割线

```html
<section style="margin:28px 0;text-align:center;"><span leaf="" style="color:#d1d5db;letter-spacing:6px;">· · ·</span></section>
```

## 组件 12 作者签名

```html
<section style="margin:34px 0 0;padding-top:16px;border-top:1px solid #e5e7eb;">
  <section style="font-size:13px;color:#6b7280;line-height:1.8;"><span leaf="">作者｜某某　关注领域：典籍解读 · 组织管理 · AI 时代方法论</span></section>
</section>
```

## 完整文章模板骨架

```
全局容器
  ├─ 封面（标题卡）
  ├─ 引言卡
  ├─ 正文段落
  ├─ 章节标题 01 → 段落 / 表格 / 批注框
  ├─ 章节标题 02 → 段落 / 引文 / 信息框
  ├─ 章节标题 03 → 编号清单 / 对比表格
  ├─ 分割线
  └─ 作者签名
```

## 文章类型 → 组件组合配方表

| 文章类型 | 核心组件 | 点缀组件 |
|---|---|---|
| 典籍原文解读 | 封面 + 引言卡 + 章节标题 + 引文 + 批注框 | 分割线、弱化注释 |
| 版本考据 / 异文对校 | 封面 + 引言卡 + 对比表格 + 批注框 | 信息框、编号清单 |
| 方法论拆解 | 封面 + 章节标题 + 编号清单 + 信息框 | 金句、签名 |
| 行业研究长文 | 封面 + 章节标题 + 对比表格 + 信息框 | 琥珀高亮、分割线 |
| 知识科普 | 封面 + 引言卡 + 章节标题 + 信息框 | 编号清单、行内代码 |

## Markdown → 组件映射规则表

| Markdown | 组件 |
|---|---|
| `# 标题` | 组件 2 封面（标题 + 副标题由 `>` 引言行提供） |
| 首个 `>` 引用 | 组件 6 引言卡 |
| `## 标题` | 组件 3 章节标题（按出现顺序自动编号 01/02/03） |
| `### 标题` | 正文加粗行，不单独成组件 |
| 普通段落 | 组件 4 正文段落 |
| `> 引用`（非首段） | 组件 10 金句 |
| `\*\*加粗\*\*` | 组件 5a 主色加粗；段内首处可降级为 5b 下划线 |
| `` `code` `` | 组件 5e 行内代码 |
| 有序列表 | 组件 9 编号清单 |
| Markdown 表格 | 组件 8 对比表格（每行转一个 section） |
| `---` | 组件 11 分割线 |
| 文末作者行 | 组件 12 作者签名 |
