---
name: template-library
description: >
  内容模板的保存、复用、管理。把成功的内容结构保存为模板，下次直接套用，支持自由分类、
  变量占位与使用计数。当用户说"保存模板"、"用模板"、"模板管理"、"模板列表"、
  "有哪些模板"、"复用上次的结构"、"常用模板"时使用。
  与 post-formatter（帖子框架）的区别：post-formatter 提供通用营销框架（PAS/AIDA/BAB），
  template-library 管理用户自己沉淀的个性化模板。
  与 social-content（社媒内容）的区别：social-content 从零生成内容，
  template-library 基于已有模板快速复制结构。
layer: general
---

# 模板库

> 保存、复用、管理内容模板 — 把成功经验变成可复制的结构

## 存储位置

模板统一存放在**项目根目录下的 `templates/`**，与调用时的当前工作目录无关：

```
templates/
  INDEX.json            索引（templates / variables / usage_count / profile）
  .lock                 并发写锁
  {category}/
    {name}.md           模板文件（frontmatter + 正文）
```

根目录解析优先级：`--root` 参数 → 环境变量 `EASEL_TEMPLATES_DIR` → `<项目根>/templates`。
脚本按自身文件位置上溯四级定位项目根，因此从 `outputs/某主题/` 等子目录调用也不会产生第二份索引。

## 输入

| 字段 | 必填 | 说明 |
|------|------|------|
| action | 是 | 操作类型：`save` / `use` / `list` / `categories` / `get` / `edit` / `delete` |
| template_name | 视操作 | 模板名称（save / use / edit / delete / get 时必填） |
| source_file | 否 | 要保存为模板的源文件路径（save 时使用） |
| source_text | 否 | 要保存为模板的文本内容（save 时，与 source_file 二选一） |
| category | 否 | 模板分类，**自由字符串**，缺省 `general` |
| variables | 否 | 模板变量的填充值，JSON 格式（use 时使用） |
| topic | 否 | 使用模板时的主题/话题（use 时使用） |
| profile_name | 否 | 绑定画像名称（有 Profile 上下文时自动填入，缺省 shared） |

### 关于分类

分类不再是固定枚举，符合以下规则即被接受：**首字符为字母/数字/中文，其后可含字母、数字、
下划线、连字符或中文，长度 1-32**。新增分类无需改代码，`save --category 养生` 直接可用。

以下为**推荐分类**（仅作提示，不构成限制）：

`xiaohongshu` / `weibo` / `douyin` / `zhihu` / `wechat` / `x` / `toutiao` / `general`

`general` 永远合法，保证空库也能建出第一个模板。分类只影响目录归属与筛选，不影响变量机制。

## 输出

### save 操作

```markdown
## 模板已保存
**名称**: {template_name}
**分类**: {category}
**画像**: {profile}
**存储位置**: templates/{category}/{template_name}.md

### 提取的变量
共 {n} 个变量：{var1}, {var2}, ...
```

### use 操作

```markdown
# 套用模板: {template_name}  (第 {usage_count} 次使用)
---
{替换后的正文，未填变量保留 {{占位符}}}
```

未填变量会额外在 stderr 给出 `[warn]` 列表，交付时应主动提醒用户补齐或说明占位原因。

### categories 操作

```markdown
模板根目录: {root}
已有分类 {n} 类:
  wechat           2 个
  general          2 个
```

### list 操作

```markdown
模板库（{root}）：{n} 个

## wechat (2)
  共读营招募落地页        变量72 用  1次  社群/课程招募落地页九段式骨架
  系列连载长文单篇大纲    变量97 用  0次  系列连载长文单篇七段式大纲
```

## 执行步骤

> 模板文件读写、INDEX.json 维护、usage_count 自增、`{{var}}` 提取与替换已固化为
> `scripts/templates.py`（纯 stdlib，argparse 子命令）。**LLM 只做意图路由、内容结构分析
> （把成功内容改写成含 `{{var}}` 占位符的模板正文）和结果呈现，不手写 JSON、不手动
> 增删文件。**

### 操作路由

1. **解析用户意图**，映射到脚本子命令：
   - "保存模板" / "存为模板" → `save`
   - "用模板" / "套用模板" / "复用上次的结构" → `use`
   - "模板列表" / "有哪些模板" / "常用模板" → `list`
   - "有哪些分类" / "分几类" → `categories`
   - "编辑模板" / "改模板" → `edit`
   - "删除模板" → `delete`
   - "预览模板" / "看看模板" → `get`

### LLM 侧职责

2. **save 前**：阅读源内容，识别固定结构与可变区域，把具体值改写成 `{{变量名}}` 占位符
   （产品名 → `{{product_name}}`、痛点 → `{{pain_point}}`），再通过 `--text` / `--file`
   交给脚本。**变量必须是可替换的语义槽位，不要把整段正文当成一个大变量**。
3. **use 前**：根据 topic / Profile 为每个变量推导填充值，通过 `--var` / `--vars` 传入。
   变量较多（>20）时优先用 `--vars` 传 JSON，避免命令行过长。

### 调用脚本

4. 统一入口：

```bash
S=skills/builtin/template-library/scripts/templates.py

# 保存（分类可为任意合法字符串）
python3 $S save 种草对比 --category xiaohongshu --profile 测试幻想 \
        --description "双产品对比" \
        --text "标题：{{title}}；A={{product_a}} vs B={{product_b}}；CTA={{cta}}"

# 查看
python3 $S categories                    # 分类统计
python3 $S categories --json             # 供前端/脚本消费
python3 $S list                          # 全部模板，按分类分组、组内按使用次数降序
python3 $S list --category wechat        # 按分类筛选
python3 $S list --profile 测试幻想        # 按画像筛选
python3 $S list --json                   # 结构化输出
python3 $S get 种草对比                   # 预览正文 + 元信息
python3 $S get 种草对比 --json            # 含 body 字段的完整 JSON

# 套用
python3 $S use 种草对比 --var title=夏日防晒 --var product_a=安耐晒
python3 $S use 种草对比 --vars '{"title":"夏日防晒","cta":"点赞收藏"}'

# 修改与删除
python3 $S edit 种草对比 --category general --description "改描述" --profile shared
python3 $S delete 种草对比               # dry-run，只打印
python3 $S delete 种草对比 --apply       # 真正删除
```

5. **脚本内置保证（无需 LLM 判断）**：
   - `save` 同名默认报错，需 `--force` 覆盖；`edit` 改分类会移动文件并清理旧文件
   - `use` 未填的变量保留 `{{占位符}}` 并在 stderr 警告，不会静默出错
   - `delete` 默认 **dry-run**，加 `--apply` 才真正删并清理索引
   - 所有写操作在文件锁内完成，索引与模板文件原子写入，并发写不会丢条目
   - 模板名与分类名均做安全校验：拒绝路径分隔符、以 `.` 开头、超长名称

6. **结果呈现**：把脚本输出整理成上面「输出」章节的 Markdown 返回给用户。

## Profile 感知

- **有 Profile 上下文时**：
  - save 时通过 `--profile {画像名}` 显式绑定，frontmatter 记录 `profile: {画像名}`
  - list 时用 `--profile {画像名}` 只看本画像模板；不传则显示全部
  - use 时读取画像 `style.md` 做语气适配
- **无 Profile 上下文时**：
  - 模板标记为 `profile: shared`（共享模板）
  - list 显示全部模板；use 不做语气适配，直接输出填充结果

> 自研溯源与参考项目见同目录 `EASEL-META.md`。
