---
name: scene-library
description: >
  短内容爆款形态库：同一主题在不同内容形态下该怎么开场、埋什么钩子、用什么节奏收尾。
  内置影视解说、短视频口播、带货脚本、小红书图文、情绪共鸣等场景，每个场景自带结构骨架、
  多条钩子路线与语气规范，并提供开头钩子/情绪强度/节奏/收尾方式/口语化五个旋钮。
  当用户说"用场景写"、"场景库"、"影视解说"、"口播稿"、"带货脚本"、"小红书笔记怎么写"、
  "爆款结构"、"换个写法"、"调一下语气节奏"时使用。
  与 post-formatter（PAS/AIDA 论证框架）的区别：那是说服逻辑，这是内容形态。
  与 template-library（用户自己沉淀的成稿结构）的区别：那是可复用正文，这是创作指令。
layer: general
---

# 场景库

> 选一个场景，AI 就知道该用什么结构开场、怎么埋钩子、用什么语气收尾。

## 为什么需要这一层

Easel 原本有三层能力，中间缺了一层：

| 层 | 由谁负责 | 解决的问题 |
|---|---|---|
| 论证逻辑 | `post-formatter` | 用什么说服框架（PAS / AIDA / BAB / STAR / SLAY） |
| **内容形态** | **本 SKILL** | **这类内容该怎么开场、埋什么钩子、什么节奏收尾** |
| 成稿结构 | `template-library` | 用户自己沉淀的可复用正文骨架（带 `{{var}}`） |
| 视觉排版 | `gzh-design` / `card-design` | 排成公众号 HTML 或卡片图 |

同一个主题，用「短视频口播」和「小红书图文」写出来应该是两种完全不同的东西。
没有这一层，模型只能靠即兴，产出形态不可预期。

## 存储位置

```
scenes/
  INDEX.json                 索引
  .lock                      并发写锁
  {category}/
    {id}.md                  场景资产（frontmatter + 结构骨架正文）
```

根目录解析：`--root` → 环境变量 `EASEL_SCENES_DIR` → `<项目根>/scenes`。

`INDEX.json` 与 `.lock` 属运行时产物，已由 `.gitignore` 排除。索引缺失时脚本会**自动按磁盘场景文件重建**并打印 `[info]`，因此克隆仓库后直接 `list` 就能看到全部场景，不需要手工初始化。也可显式执行 `reindex` 强制重建。

## 场景资产的字段

frontmatter 描述「这个场景是什么」，正文描述「该按什么结构写」：

| 字段 | 说明 |
|---|---|
| `id` | 场景标识，字母/数字/中文/下划线/连字符 |
| `name` | 展示名 |
| `category` | 分类，如 短视频 / 图文笔记 / 播客 / 私域 |
| `platform` | 目标平台，如 douyin / xiaohongshu / bilibili / wechat |
| `description` | 一句话说明这个场景产什么 |
| `tone` | 语气基调 |
| `hooks` | 该场景支持的钩子路线（可多条） |
| `knob_*` | 五个旋钮的默认值 |

## 五个旋钮

| 旋钮 | 可选值 | 说明 |
|---|---|---|
| `hook` | question / counterintuitive / number / scene / conflict | 开头钩子 |
| `emotion` | low / mid / high | 情绪强度 |
| `pace` | slow / normal / fast | 节奏快慢 |
| `ending` | question / cta / quote / cliffhanger | 收尾方式 |
| `oral` | low / mid / high | 口语化程度 |

旋钮**只覆盖本次渲染**，不修改场景资产。取值非法时脚本直接报错并列出可用值，不会静默回落。
若指定的 `hook` 不在该场景支持的 `hooks` 内，会自动回落到该场景的第一条钩子路线。

## 输入

| 字段 | 必填 | 说明 |
|------|------|------|
| action | 是 | `list` / `categories` / `get` / `apply` / `add` / `remove` |
| scene_id | 视操作 | 场景标识（get / apply / remove 必填） |
| topic | 否 | 本次要写的主题（apply 时使用） |
| knobs | 否 | 本次旋钮覆盖，如 `pace=fast`、`emotion=high` |
| category / platform | 否 | 筛选条件（list 时使用） |

## 执行步骤

> 场景读写、索引维护、旋钮校验、骨架渲染已固化为 `scripts/scenes.py`（纯 stdlib）。
> **LLM 只做意图路由、主题理解与最终成稿，不手写 JSON、不手动增删文件。**

### 1. 路由意图

| 用户说法 | 子命令 |
|---|---|
| "有哪些场景" / "场景库" / "能写什么形态" | `list` |
| "有哪几类场景" | `categories` |
| "看看某个场景" / "这个场景怎么规定的" | `get` |
| "用 XX 场景写" / "写成影视解说" / "改成口播" | `apply` |
| "调一下节奏/语气/收尾" | `apply --knob` |
| "新增一个场景" / "把这套结构存成场景" | `add` |
| "删掉这个场景" | `remove` |
| "索引不对" / "场景列表是空的" | `reindex` |

### 2. 场景选择策略

- 用户明确说了形态（口播 / 解说 / 带货 / 小红书笔记）→ 直接对应，不问
- 用户只给主题没说形态 → 先 `list` 看现有场景，问一句「想写成哪种」并给 2-3 个匹配项
- 用户要的输出形态不在库里 → 说明现有场景，问是否新建场景，或改用 `social-content` 自由发挥

### 3. 调用脚本

```bash
S=skills/builtin/scene-library/scripts/scenes.py

python3 $S list                          # 全部场景
python3 $S list --category 短视频         # 按分类
python3 $S list --platform xiaohongshu   # 按平台
python3 $S categories                    # 分类统计
python3 $S get short-video-oral          # 看完整定义

# 渲染创作指令（默认旋钮）
python3 $S apply short-video-oral --topic "为什么越努力越穷"

# 临时调旋钮
python3 $S apply short-video-oral --topic "为什么越努力越穷" \
        --knob emotion=high --knob ending=cta --knob pace=fast

# 供程序消费
python3 $S apply short-video-oral --topic "XX" --json

# 新增场景（Markdown 需带 frontmatter）
python3 $S add --file /path/to/scene.md
python3 $S remove some-scene             # dry-run
python3 $S remove some-scene --apply     # 真正删除

# 索引异常时按磁盘文件重建
python3 $S reindex
```

### 4. 拿到指令后怎么写

`apply` 输出的是**创作指令**，不是成稿。按下面顺序落笔：

1. 读「本次创作要求」——钩子、情绪、节奏、收尾、口语化这五条是硬约束
2. 按「结构骨架」的分段推进，每段的禁止项要遵守
3. 主题内容自己组织，不要照抄骨架里的示例句
4. 写完后按场景自带的「质检清单」逐项自查，不通过就改

### 5. 与其他技能串联

| 串联 | 顺序 |
|---|---|
| 场景 → 排版 | `apply` 出稿 → `gzh-design` 排成公众号 HTML |
| 场景 → 卡片 | `apply` 出稿 → `card-design` 出金句卡 |
| 场景 → 模板 | `apply` 出稿满意后 → `template-library save` 沉淀成自己的模板 |
| 场景 → 去 AI 味 | `apply` 出稿 → `text-polisher` 过门禁 |

## 输出示例（apply）

```markdown
# 场景指令: 短视频口播脚本
主题: 为什么越努力越穷
平台: douyin
分类: 短视频
旋钮（本次覆盖）: emotion=high, ending=cta

## 本次创作要求
- 开头钩子：反常识钩子
- 情绪强度：强烈，允许情绪高点
- 节奏：短句快切，信息密度高
- 收尾：给明确行动指令
- 口语化：贴近说话，允许口头禅
- 语气基调：直给、短句、像在跟一个人说话

## 结构骨架
### 0-3 秒：钩子（只做一件事：让人不划走）
...
```

## 内置场景

| 分类 | 场景 | 平台 | 钩子路线 |
|---|---|---|---|
| 短视频 | 短视频口播脚本 | douyin | 反常识 / 场景 / 数字 |
| 短视频 | 带货口播脚本 | douyin | 冲突 / 场景 / 数字 |
| 短视频 | 影视解说脚本 | bilibili | 反常识 / 冲突 / 数字 |
| 图文笔记 | 小红书图文笔记 | xiaohongshu | 数字 / 冲突 / 场景 |
| 图文笔记 | 情绪共鸣文案 | xiaohongshu | 场景 / 提问 / 反常识 |

新增场景只需 `add --file`，索引自动维护，无需改代码。
