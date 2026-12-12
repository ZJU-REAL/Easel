# 公众号排版组件库 —— 冷调科技风

> 适用题材：产品评测、工具盘点、技术解读、效率方法、数码与 AI 应用
> 气质关键词：利落、参数感、对比清晰、少装饰
> 主色 `#0891b2` cyan（科技）/ 点缀 `#7c3aed` violet（结论与关键数据）
> 生成阶段一律从本文件取 HTML，不要手写；`<span leaf="">` 必须包裹所有文本节点。

## 设计变量速查表

| 变量 | 色值 | 用途 |
|------|------|------|
| 主色 | `#0891b2` | 章节序号、关键词加粗、卡片左条 |
| 主色浅 | `#cffafe` | 标签底色 |
| 主色淡 | `#ecfeff` | 信息卡背景 |
| 点缀色 | `#7c3aed` | 结论、关键数据、评分 |
| 点缀浅 | `#ede9fe` | 结论卡背景 |
| 标题色 | `#0f172a` | 封面主标题、章节标题 |
| 正文色 | `#334155` | 正文 |
| 弱文本 | `#64748b` | 注释、参数、来源 |
| 分割线 | `#e2e8f0` | 段落分隔 |
| 正文下划线 | `border-bottom:2px solid #a5f3fc;font-weight:600;` | 关键词默认标记 |

## 组件 1 全局容器

```html
<section style="max-width:100%;margin:0 auto;font-size:16px;line-height:1.8;color:#334155;letter-spacing:.2px;">
  <span leaf="">正文内容</span>
</section>
```

## 组件 2 封面（参数卡式标题）

```html
<section style="margin:0 0 22px;padding:22px 20px;background:#0f172a;border-radius:4px;">
  <section style="font-size:10px;letter-spacing:3px;color:#67e8f9;margin:0 0 10px;"><span leaf="">REVIEW / 实测</span></section>
  <section style="font-size:22px;font-weight:700;color:#ffffff;line-height:1.45;margin:0 0 10px;"><span leaf="">主标题写在这里</span></section>
  <section style="font-size:13px;color:#94a3b8;line-height:1.7;"><span leaf="">副标题：测了什么、结论是什么</span></section>
</section>
```

## 组件 3 章节标题（序号块 + 标题）

```html
<section style="margin:30px 0 14px;">
  <section style="margin:0 0 6px;"><span leaf="" style="display:inline-block;padding:2px 8px;background:#0891b2;color:#ffffff;font-size:11px;font-weight:700;letter-spacing:1px;border-radius:2px;">01</span></section>
  <section style="font-size:19px;font-weight:700;color:#0f172a;line-height:1.5;"><span leaf="">章节标题</span></section>
</section>
```

## 组件 4 正文段落

```html
<section style="margin:0 0 16px;font-size:16px;line-height:1.8;color:#334155;">
  <span leaf="">段落正文。关键词加下划线，结论加粗。</span>
</section>
```

## 组件 5 行内样式

### 5a. 主色加粗（产品名、功能名）

```html
<span leaf="" style="color:#0891b2;font-weight:700;">产品名</span>
```

### 5b. 关键词下划线（正文默认标记，每段 1-2 处）

```html
<span leaf="" style="border-bottom:2px solid #a5f3fc;font-weight:600;">关键词</span>
```

### 5c. 点缀色加粗（结论、关键数据）

```html
<span leaf="" style="color:#7c3aed;font-weight:700;">提升 40%</span>
```

### 5d. 参数标注（版本号、价格、耗时）

```html
<span leaf="" style="font-size:13px;color:#64748b;font-family:Menlo,Consolas,monospace;">v2.4 / 1.2s</span>
```

### 5e. 行内代码

```html
<span leaf="" style="background:#f1f5f9;padding:2px 5px;border-radius:3px;font-family:Menlo,Consolas,monospace;font-size:14px;color:#0891b2;">command</span>
```

## 组件 6 结论卡（TL;DR）

```html
<section style="margin:0 0 22px;padding:16px 18px;background:#ede9fe;border-radius:4px;">
  <section style="font-size:11px;font-weight:700;color:#7c3aed;letter-spacing:2px;margin:0 0 8px;"><span leaf="">先说结论</span></section>
  <section style="font-size:15px;line-height:1.75;color:#4c1d95;"><span leaf="">一句话给出结论，省下读者三分钟。</span></section>
</section>
```

## 组件 7 提示框

### 7a. 信息框（背景、前提）

```html
<section style="margin:0 0 18px;padding:13px 16px;background:#ecfeff;border-left:3px solid #0891b2;border-radius:0 4px 4px 0;">
  <section style="font-size:15px;line-height:1.75;color:#155e75;"><span leaf="">补充说明内容。</span></section>
</section>
```

### 7b. 局限说明（评测必写）

```html
<section style="margin:0 0 18px;padding:13px 16px;background:#f8fafc;border-left:3px solid #64748b;border-radius:0 4px 4px 0;">
  <section style="font-size:11px;font-weight:700;color:#64748b;letter-spacing:1px;margin:0 0 5px;"><span leaf="">局限</span></section>
  <section style="font-size:14px;line-height:1.75;color:#475569;"><span leaf="">什么情况下这个结论不成立。</span></section>
</section>
```

## 组件 8 规格表

```html
<section style="margin:0 0 20px;border:1px solid #e2e8f0;border-radius:4px;background:#ffffff;">
  <section style="padding:10px 14px;border-bottom:1px solid #e2e8f0;font-size:13px;font-weight:700;color:#0f172a;background:#f8fafc;"><span leaf="">规格项</span></section>
  <section style="padding:10px 14px;border-bottom:1px solid #e2e8f0;font-size:14px;line-height:1.7;color:#334155;"><span leaf="">参数值</span></section>
</section>
```

## 组件 9 对比双列

```html
<section style="margin:0 0 20px;">
  <section style="padding:14px 16px;background:#f0f9ff;border-radius:4px 4px 0 0;">
    <section style="font-size:12px;font-weight:700;color:#0369a1;margin:0 0 8px;"><span leaf="">方案 A</span></section>
    <section style="font-size:14px;line-height:1.75;color:#334155;"><span leaf="">优点与代价。</span></section>
  </section>
  <section style="padding:14px 16px;background:#faf5ff;border-radius:0 0 4px 4px;">
    <section style="font-size:12px;font-weight:700;color:#7c3aed;margin:0 0 8px;"><span leaf="">方案 B</span></section>
    <section style="font-size:14px;line-height:1.75;color:#334155;"><span leaf="">优点与代价。</span></section>
  </section>
</section>
```

## 组件 10 评分条（用方块表示，不依赖进度条）

```html
<section style="margin:0 0 12px;">
  <span leaf="" style="font-size:14px;color:#334155;margin-right:8px;">易用性</span>
  <span leaf="" style="color:#0891b2;letter-spacing:2px;">■■■■□</span>
  <span leaf="" style="font-size:13px;color:#64748b;margin-left:6px;">4.0</span>
</section>
```

## 组件 11 步骤清单

```html
<section style="margin:0 0 8px;">
  <span leaf="" style="display:inline-block;width:18px;height:18px;line-height:18px;text-align:center;background:#cffafe;color:#0891b2;font-size:11px;font-weight:700;border-radius:50%;">1</span>
  <span leaf="" style="margin-left:8px;font-size:15px;line-height:1.8;color:#334155;">步骤内容</span>
</section>
```

## 组件 12 分割线

```html
<section style="margin:26px 0;"><section style="height:1px;background:#e2e8f0;"><span leaf=""></span></section></section>
```

## 组件 13 作者签名

```html
<section style="margin:32px 0 0;padding-top:14px;border-top:1px solid #e2e8f0;">
  <section style="font-size:13px;color:#64748b;line-height:1.8;"><span leaf="">作者｜某某　实测设备与版本：见文内参数标注</span></section>
</section>
```

## 完整文章模板骨架

```
全局容器
  ├─ 封面（参数卡标题）
  ├─ 结论卡 TL;DR
  ├─ 正文段落
  ├─ 章节标题 01 → 段落 / 规格表
  ├─ 章节标题 02 → 对比双列 / 评分条
  ├─ 章节标题 03 → 步骤清单 / 信息框
  ├─ 局限说明
  ├─ 分割线
  └─ 作者签名
```

## 文章类型 → 组件组合配方表

| 文章类型 | 核心组件 | 点缀组件 |
|---|---|---|
| 单品深度评测 | 封面 + 结论卡 + 章节标题 + 规格表 + 评分条 | 局限说明、步骤清单 |
| 多品对比 | 封面 + 结论卡 + 对比双列 + 规格表 | 评分条、分割线 |
| 工具盘点 | 封面 + 章节标题 + 步骤清单 + 信息框 | 评分条、作者签名 |
| 技术原理解读 | 封面 + 结论卡 + 章节标题 + 信息框 | 行内代码、参数标注 |
| 效率方法分享 | 封面 + 结论卡 + 章节标题 + 步骤清单 | 局限说明、签名 |

## Markdown → 组件映射规则表

| Markdown | 组件 |
|---|---|
| `# 标题` | 组件 2 封面 |
| 首个 `>` 引用 | 组件 6 结论卡 |
| `## 标题` | 组件 3 章节标题（自动编号 01/02/03） |
| `### 标题` | 正文加粗行，不单独成组件 |
| 普通段落 | 组件 4 正文段落 |
| `> 引用`（非首段） | 组件 7a 信息框 |
| `\*\*加粗\*\*` | 组件 5a 主色加粗，段内后续可降级 5b 下划线 |
| 数字类结论 | 组件 5c 点缀色加粗 |
| `` `code` `` | 组件 5e 行内代码 |
| 有序列表 | 组件 11 步骤清单 |
| Markdown 表格 | 组件 8 规格表（每行转一个 section） |
| `---` | 组件 12 分割线 |
| 文末作者行 | 组件 13 作者签名 |
