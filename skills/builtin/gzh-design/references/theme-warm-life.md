# 公众号排版组件库 —— 暖调生活风

> 适用题材：个人成长、生活记录、情感随笔、读书笔记、日常复盘
> 气质关键词：温度、真诚、留白、不劝人
> 主色 `#c2410c` 赤陶橙 / 点缀 `#0f766e` 深青（冷静对照，用于提醒与数据）
> 生成阶段一律从本文件取 HTML，不要手写；所有文本节点需 `<span leaf="">` 包裹。

## 设计变量速查表

| 变量 | 色值 | 用途 |
|------|------|------|
| 主色 | `#c2410c` | 章节标题、关键词、时间线节点 |
| 主色浅 | `#fed7aa` | 标签底色、下划线 |
| 主色淡 | `#fff7ed` | 引言卡、信息卡背景 |
| 点缀色 | `#0f766e` | 提醒、数据、结论 |
| 点缀浅 | `#ccfbf1` | 提醒框背景 |
| 标题色 | `#292524` | 封面标题、章节标题 |
| 正文色 | `#3f3f46` | 正文 |
| 弱文本 | `#78716c` | 日期、注释、来源 |
| 分割线 | `#e7e5e4` | 段落分隔 |
| 正文下划线 | `border-bottom:2px solid #fed7aa;font-weight:600;` | 关键词默认标记 |

## 组件 1 全局容器

```html
<section style="max-width:100%;margin:0 auto;font-size:16px;line-height:1.9;color:#3f3f46;letter-spacing:.3px;">
  <span leaf="">正文内容</span>
</section>
```

## 组件 2 封面（手记式标题）

```html
<section style="margin:0 0 24px;padding:24px 20px;background:#fff7ed;border-radius:6px;border-left:4px solid #c2410c;">
  <section style="font-size:11px;letter-spacing:2px;color:#c2410c;margin:0 0 10px;"><span leaf="">生活手记 · 第 N 篇</span></section>
  <section style="font-size:22px;font-weight:700;color:#292524;line-height:1.5;margin:0 0 10px;"><span leaf="">主标题写在这里</span></section>
  <section style="font-size:13px;color:#78716c;line-height:1.7;"><span leaf="">副标题：一个具体的场景或一句当时的想法</span></section>
</section>
```

## 组件 3 章节标题（小标题前带短横）

```html
<section style="margin:30px 0 14px;">
  <section style="font-size:17px;font-weight:700;color:#292524;line-height:1.5;"><span leaf="" style="color:#c2410c;margin-right:6px;">—</span><span leaf="">章节标题</span></section>
</section>
```

## 组件 4 正文段落

```html
<section style="margin:0 0 18px;font-size:16px;line-height:1.9;color:#3f3f46;">
  <span leaf="">段落正文。关键词加下划线，情绪转折处单独成段。</span>
</section>
```

## 组件 5 行内样式

### 5a. 主色加粗（人名、事件、关键判断）

```html
<span leaf="" style="color:#c2410c;font-weight:700;">那个下午</span>
```

### 5b. 关键词下划线（正文默认标记，每段 1-2 处）

```html
<span leaf="" style="border-bottom:2px solid #fed7aa;font-weight:600;">关键词</span>
```

### 5c. 点缀色加粗（结论、提醒、数据）

```html
<span leaf="" style="color:#0f766e;font-weight:700;">三年</span>
```

### 5d. 时间标注

```html
<span leaf="" style="font-size:13px;color:#78716c;">2026 年 3 月 12 日</span>
```

### 5e. 行内代码

```html
<span leaf="" style="background:#f5f5f4;padding:2px 5px;border-radius:3px;font-family:Menlo,Consolas,monospace;font-size:14px;color:#c2410c;">code</span>
```

## 组件 6 引言卡

```html
<section style="margin:0 0 24px;padding:16px 18px;background:#fff7ed;border-radius:6px;">
  <span leaf="" style="font-size:15px;line-height:1.85;color:#7c2d12;">引言：从一个具体场景开始，别先给道理。</span>
</section>
```

## 组件 7 提示框

### 7a. 补充说明

```html
<section style="margin:0 0 20px;padding:14px 16px;background:#fafaf9;border-left:3px solid #d6d3d1;border-radius:0 4px 4px 0;">
  <section style="font-size:14px;line-height:1.8;color:#57534e;"><span leaf="">补充说明内容。</span></section>
</section>
```

### 7b. 冷静提醒（别把个案当规律）

```html
<section style="margin:0 0 20px;padding:14px 16px;background:#ccfbf1;border-radius:4px;">
  <section style="font-size:11px;font-weight:700;color:#0f766e;letter-spacing:1px;margin:0 0 6px;"><span leaf="">说清楚</span></section>
  <section style="font-size:14px;line-height:1.8;color:#134e4a;"><span leaf="">什么只是我的个案，什么可能对你也有参考价值。</span></section>
</section>
```

## 组件 8 时间线（生活叙事）

```html
<section style="margin:0 0 10px;">
  <span leaf="" style="display:inline-block;width:8px;height:8px;background:#c2410c;border-radius:50%;margin-right:10px;vertical-align:middle;"></span>
  <span leaf="" style="font-size:13px;color:#c2410c;font-weight:600;margin-right:8px;">第一天</span>
  <span leaf="" style="font-size:15px;line-height:1.8;color:#3f3f46;">发生了什么</span>
</section>
```

## 组件 9 对照卡（以前 vs 现在）

```html
<section style="margin:0 0 20px;">
  <section style="padding:14px 16px;background:#fafaf9;border-radius:6px 6px 0 0;">
    <section style="font-size:12px;font-weight:700;color:#78716c;margin:0 0 8px;"><span leaf="">以前</span></section>
    <section style="font-size:14px;line-height:1.8;color:#57534e;"><span leaf="">当时的想法与做法。</span></section>
  </section>
  <section style="padding:14px 16px;background:#fff7ed;border-radius:0 0 6px 6px;">
    <section style="font-size:12px;font-weight:700;color:#c2410c;margin:0 0 8px;"><span leaf="">现在</span></section>
    <section style="font-size:14px;line-height:1.8;color:#3f3f46;"><span leaf="">后来的变化与原因。</span></section>
  </section>
</section>
```

## 组件 10 要点清单

```html
<section style="margin:0 0 8px;">
  <span leaf="" style="color:#c2410c;margin-right:8px;">·</span>
  <span leaf="" style="font-size:15px;line-height:1.85;color:#3f3f46;">清单条目内容</span>
</section>
```

## 组件 11 金句

```html
<section style="margin:26px 0;padding:18px 20px;background:#fff7ed;border-radius:6px;text-align:center;">
  <span leaf="" style="font-size:16px;line-height:1.85;color:#7c2d12;">一句愿意被记住的话。</span>
</section>
```

## 组件 12 分割线

```html
<section style="margin:28px 0;text-align:center;"><span leaf="" style="color:#d6d3d1;letter-spacing:8px;">∗ ∗ ∗</span></section>
```

## 组件 13 作者签名

```html
<section style="margin:34px 0 0;padding-top:16px;border-top:1px solid #e7e5e4;">
  <section style="font-size:13px;color:#78716c;line-height:1.8;"><span leaf="">作者｜某某　写点真实发生过的普通事</span></section>
</section>
```

## 完整文章模板骨架

```
全局容器
  ├─ 封面（手记式标题 + 日期）
  ├─ 引言卡（具体场景）
  ├─ 正文段落
  ├─ 章节标题 → 段落 / 时间线
  ├─ 章节标题 → 对照卡（以前 vs 现在）
  ├─ 冷静提醒（个案边界）
  ├─ 金句
  ├─ 分割线
  └─ 作者签名
```

## 文章类型 → 组件组合配方表

| 文章类型 | 核心组件 | 点缀组件 |
|---|---|---|
| 个人成长复盘 | 封面 + 引言卡 + 章节标题 + 对照卡 + 时间线 | 冷静提醒、金句 |
| 生活记录 | 封面 + 引言卡 + 时间线 + 段落 | 要点清单、金句 |
| 情感随笔 | 封面 + 引言卡 + 段落 + 金句 | 分割线、签名 |
| 读书笔记 | 封面 + 引言卡 + 章节标题 + 金句 + 要点清单 | 补充说明 |
| 日常复盘 | 封面 + 时间线 + 对照卡 + 要点清单 | 冷静提醒 |

## Markdown → 组件映射规则表

| Markdown | 组件 |
|---|---|
| `# 标题` | 组件 2 封面 |
| 首个 `>` 引用 | 组件 6 引言卡 |
| `## 标题` | 组件 3 章节标题 |
| `### 标题` | 正文加粗行，不单独成组件 |
| 普通段落 | 组件 4 正文段落 |
| `> 引用`（非首段） | 组件 11 金句 |
| `\*\*加粗\*\*` | 组件 5a 主色加粗，段内后续降级 5b 下划线 |
| 数字与结论 | 组件 5c 点缀色加粗 |
| `` `code` `` | 组件 5e 行内代码 |
| 有序列表 | 组件 10 要点清单 |
| Markdown 表格 | 组件 9 对照卡（按行拆分） |
| `---` | 组件 12 分割线 |
| 文末作者行 | 组件 13 作者签名 |
