#!/usr/bin/env python3
"""Easel 场景库 — 短内容爆款形态的确定性管理 + 骨架渲染。

区别（这是本技能存在的理由）:
  post-formatter   管「论证逻辑」——PAS / AIDA / BAB 这类通用说服框架
  template-library 管「用户自己沉淀的成稿结构」——带 {{var}} 的可复用正文
  scene-library    管「爆款形态」——同一主题在不同内容形态下该怎么开场、埋什么钩子、
                   用什么节奏收尾、语气到什么程度。产物是「创作指令」，不是成稿。

场景资产 = 结构骨架 + 多条钩子路线 + 语气规范 + 五个旋钮的默认值。
旋钮（hook / emotion / pace / ending / oral）在渲染时可临时覆盖，不改资产本身。

子命令:
  list        列出场景（可按 --category / --platform 筛选，--json 输出）
  categories  列出分类与数量（--json 输出）
  get         查看单个场景的完整定义（--json 输出）
  apply       按场景渲染创作指令（可覆盖旋钮，--json 输出）
  add         新增场景（--file / --text 提供 Markdown，需带 frontmatter）
  remove      删除场景（默认 dry-run，--apply 才真正删）

存储:
  <项目根>/scenes/{category}/{id}.md   场景资产（frontmatter + 正文）
  <项目根>/scenes/INDEX.json           索引

根目录解析: --root > EASEL_SCENES_DIR > <项目根>/scenes。
纯 stdlib，python3.11。
"""
import argparse
import contextlib
import json
import os
import re
import sys
import tempfile
from datetime import datetime

try:
    import fcntl
except ImportError:
    fcntl = None

SLUG_RE = re.compile(r'^[0-9A-Za-z][0-9A-Za-z_-]{0,63}$')
CN_SLUG_RE = re.compile(r'^[0-9A-Za-z一-鿿][0-9A-Za-z_一-鿿-]{0,63}$')

# 五个旋钮的合法档位。选错档位自动回落到 safe 默认值，不报错中断创作。
KNOBS = {
    'hook': {
        'options': ['question', 'counterintuitive', 'number', 'scene', 'conflict'],
        'default': 'counterintuitive',
        'desc': '开头钩子：提问 / 反常识 / 数字 / 场景 / 冲突',
    },
    'emotion': {
        'options': ['low', 'mid', 'high'],
        'default': 'mid',
        'desc': '情绪强度：克制 / 中等 / 强烈',
    },
    'pace': {
        'options': ['slow', 'normal', 'fast'],
        'default': 'normal',
        'desc': '节奏快慢',
    },
    'ending': {
        'options': ['question', 'cta', 'quote', 'cliffhanger'],
        'default': 'question',
        'desc': '收尾方式：提问 / 行动号召 / 金句 / 悬念',
    },
    'oral': {
        'options': ['low', 'mid', 'high'],
        'default': 'mid',
        'desc': '口语化程度',
    },
}

HOOK_LABEL = {
    'question': '提问式钩子',
    'counterintuitive': '反常识钩子',
    'number': '数字锚点钩子',
    'scene': '场景代入钩子',
    'conflict': '冲突对立钩子',
}

EMOTION_LABEL = {'low': '克制，不煽动', 'mid': '适度共情，不夸张', 'high': '强烈，允许情绪高点'}
PACE_LABEL = {'slow': '铺陈慢，细节多', 'normal': '常规推进', 'fast': '短句快切，信息密度高'}
ENDING_LABEL = {'question': '留一个问题给读者', 'cta': '给明确行动指令', 'quote': '收在一句金句', 'cliffhanger': '留悬念引下一篇'}
ORAL_LABEL = {'low': '书面语，少用语气词', 'mid': '口语与书面混合', 'high': '贴近说话，允许口头禅'}


def eprint(*a):
    print(*a, file=sys.stderr)


def project_root():
    here = os.path.dirname(os.path.abspath(__file__))
    return os.path.abspath(os.path.join(here, '..', '..', '..', '..'))


def resolve_root(root=None):
    if root:
        return os.path.abspath(os.path.expanduser(root))
    env = os.environ.get('EASEL_SCENES_DIR')
    if env:
        return os.path.abspath(os.path.expanduser(env))
    return os.path.join(project_root(), 'scenes')


def slug_arg(value):
    if not CN_SLUG_RE.match(value or ''):
        raise argparse.ArgumentTypeError(
            '非法名称 {0!r}：只能含字母/数字/中文/下划线/连字符，长度 1-64'.format(value))
    return value


def knob_arg(pair):
    if '=' not in pair:
        raise argparse.ArgumentTypeError('旋钮需 key=value 格式: {0}'.format(pair))
    k, v = pair.split('=', 1)
    k, v = k.strip(), v.strip()
    if k not in KNOBS:
        raise argparse.ArgumentTypeError(
            '未知旋钮 {0!r}，可用: {1}'.format(k, ', '.join(KNOBS)))
    if v not in KNOBS[k]['options']:
        raise argparse.ArgumentTypeError(
            '旋钮 {0} 的取值 {1!r} 不合法，可用: {2}'.format(
                k, v, ', '.join(KNOBS[k]['options'])))
    return (k, v)


def atomic_write(path, text):
    d = os.path.dirname(path) or '.'
    os.makedirs(d, exist_ok=True)
    fd, tmp = tempfile.mkstemp(dir=d, suffix='.tmp')
    try:
        with os.fdopen(fd, 'w', encoding='utf-8') as f:
            f.write(text)
        os.replace(tmp, path)
    except BaseException:
        if os.path.exists(tmp):
            os.remove(tmp)
        raise


def atomic_write_json(path, data):
    atomic_write(path, json.dumps(data, ensure_ascii=False, indent=2))


def load_json(path, default):
    if not os.path.exists(path):
        return default
    try:
        with open(path, encoding='utf-8') as f:
            return json.load(f)
    except (json.JSONDecodeError, OSError) as e:
        eprint('[warn] 读取 {0} 失败（{1}），使用默认值'.format(path, e))
        return default


def index_path(root):
    return os.path.join(root, 'INDEX.json')


def load_index(root):
    idx = load_json(index_path(root), {'version': 1, 'scenes': []})
    if not isinstance(idx, dict) or not isinstance(idx.get('scenes'), list):
        return {'version': 1, 'scenes': []}
    return idx


def save_index(root, idx):
    idx['version'] = idx.get('version', 1)
    idx['updated'] = datetime.now().isoformat(timespec='seconds')
    idx['count'] = len(idx['scenes'])
    atomic_write_json(index_path(root), idx)


@contextlib.contextmanager
def index_lock(root):
    os.makedirs(root, exist_ok=True)
    f = open(os.path.join(root, '.lock'), 'a+')
    try:
        if fcntl is not None:
            fcntl.flock(f.fileno(), fcntl.LOCK_EX)
        yield
    finally:
        try:
            if fcntl is not None:
                fcntl.flock(f.fileno(), fcntl.LOCK_UN)
        finally:
            f.close()


def find_scene(idx, sid):
    for s in idx['scenes']:
        if s.get('id') == sid:
            return s
    return None


def scene_file(root, category, sid):
    return os.path.join(root, category, '{0}.md'.format(sid))


def parse_frontmatter(text):
    """极简 frontmatter 解析：只支持 key: value 与 key: [a, b]。"""
    if not text.startswith('---'):
        return {}, text
    parts = text.split('---', 2)
    if len(parts) != 3:
        return {}, text
    meta = {}
    for line in parts[1].strip().splitlines():
        if ':' not in line:
            continue
        k, v = line.split(':', 1)
        k, v = k.strip(), v.strip()
        if v.startswith('[') and v.endswith(']'):
            meta[k] = [x.strip() for x in v[1:-1].split(',') if x.strip()]
        else:
            meta[k] = v
    return meta, parts[2].lstrip('\n')


def render_frontmatter(meta):
    lines = ['---']
    for k in ('id', 'name', 'category', 'platform', 'description', 'tone'):
        if meta.get(k):
            lines.append('{0}: {1}'.format(k, meta[k]))
    hooks = meta.get('hooks') or []
    lines.append('hooks: [{0}]'.format(', '.join(hooks)))
    default_knobs = meta.get('knobs') or {}
    for k in KNOBS:
        v = default_knobs.get(k) or KNOBS[k]['default']
        lines.append('knob_{0}: {1}'.format(k, v))
    if meta.get('created'):
        lines.append('created: {0}'.format(meta['created']))
    lines.append('---')
    return '\n'.join(lines)


def entry_from_meta(meta, rel_path):
    knobs = {}
    for k in KNOBS:
        v = meta.get('knob_{0}'.format(k)) or KNOBS[k]['default']
        if v not in KNOBS[k]['options']:
            v = KNOBS[k]['default']
        knobs[k] = v
    return {
        'id': meta.get('id', ''),
        'name': meta.get('name', ''),
        'category': meta.get('category', 'general'),
        'platform': meta.get('platform', ''),
        'description': meta.get('description', ''),
        'tone': meta.get('tone', ''),
        'hooks': meta.get('hooks') or [],
        'knobs': knobs,
        'created': meta.get('created', ''),
        'path': rel_path,
    }


def rebuild_index(root):
    """按磁盘上的场景文件重建索引。

    INDEX.json 被 .gitignore 排除（它含 updated 时间戳等运行时信息），
    因此仓库克隆后首次调用必须能自愈：否则场景文件在、索引不在，
    list 会显示空库，看起来像功能坏了。
    """
    scenes = []
    if os.path.isdir(root):
        for cat in sorted(os.listdir(root)):
            cdir = os.path.join(root, cat)
            if not os.path.isdir(cdir) or cat.startswith('.'):
                continue
            for fn in sorted(os.listdir(cdir)):
                if not fn.endswith('.md'):
                    continue
                fp = os.path.join(cdir, fn)
                try:
                    with open(fp, encoding='utf-8') as f:
                        meta, _ = parse_frontmatter(f.read())
                except OSError as e:
                    eprint('[warn] 读取场景失败 {0}: {1}'.format(fp, e))
                    continue
                meta.setdefault('id', fn[:-3])
                meta.setdefault('name', meta['id'])
                meta.setdefault('category', cat)
                rel = os.path.relpath(fp, root).replace(os.sep, '/')
                scenes.append(entry_from_meta(meta, rel))
    idx = {'version': 1, 'scenes': scenes}
    save_index(root, idx)
    return idx


# ---- reindex ----------------------------------------------------------------
def cmd_reindex(args):
    root = args.root
    idx = rebuild_index(root)
    print('已按磁盘场景文件重建索引：{0} 个场景'.format(len(idx['scenes'])))
    print('根目录: {0}'.format(root))
    return 0


# ---- list -------------------------------------------------------------------
def cmd_list(args):
    root = args.root
    idx = load_index(root)
    ss = idx['scenes']
    if getattr(args, 'category', None):
        ss = [s for s in ss if s.get('category') == args.category]
    if getattr(args, 'platform', None):
        ss = [s for s in ss if s.get('platform') == args.platform]
    if getattr(args, 'json', False):
        print(json.dumps({'root': root, 'count': len(ss), 'scenes': ss},
                         ensure_ascii=False, indent=2))
        return 0
    if not ss:
        print('（无场景）根目录: {0}'.format(root))
        return 0
    print('场景库（{0}）：{1} 个'.format(root, len(ss)))
    bycat = {}
    for s in ss:
        bycat.setdefault(s.get('category', 'general'), []).append(s)
    for cat in sorted(bycat):
        print('\n## {0} ({1})'.format(cat, len(bycat[cat])))
        for s in sorted(bycat[cat], key=lambda x: x.get('name', '')):
            print('  {0:<22} {1:<6} 钩子{2}  {3}'.format(
                s.get('name', ''), s.get('platform', ''),
                len(s.get('hooks', [])), s.get('description', '')))
    return 0


# ---- categories -------------------------------------------------------------
def cmd_categories(args):
    root = args.root
    idx = load_index(root)
    counts = {}
    for s in idx['scenes']:
        c = s.get('category', 'general')
        counts[c] = counts.get(c, 0) + 1
    if getattr(args, 'json', False):
        print(json.dumps({
            'root': root,
            'categories': [{'category': k, 'count': v} for k, v in sorted(counts.items())],
        }, ensure_ascii=False, indent=2))
        return 0
    print('场景根目录: {0}'.format(root))
    if not counts:
        print('（暂无分类）')
        return 0
    print('已有分类 {0} 类:'.format(len(counts)))
    for k, v in sorted(counts.items()):
        print('  {0:<16} {1} 个'.format(k, v))
    return 0


# ---- get --------------------------------------------------------------------
def cmd_get(args):
    root = args.root
    idx = load_index(root)
    s = find_scene(idx, args.id)
    if not s:
        eprint('[error] 场景不存在: {0}'.format(args.id))
        return 1
    path = os.path.join(root, s['path'])
    if not os.path.exists(path):
        eprint('[error] 场景文件丢失: {0}'.format(path))
        return 1
    with open(path, encoding='utf-8') as f:
        meta, body = parse_frontmatter(f.read())
    if getattr(args, 'json', False):
        data = dict(s)
        data['body'] = body
        print(json.dumps(data, ensure_ascii=False, indent=2))
        return 0
    print('# 场景: {0}  [{1}]'.format(s.get('name'), s.get('category')))
    print('平台: {0}'.format(s.get('platform') or '通用'))
    print('描述: {0}'.format(s.get('description', '')))
    print('语气: {0}'.format(s.get('tone') or '（未指定）'))
    print('钩子路线: {0}'.format(', '.join(HOOK_LABEL.get(h, h) for h in s.get('hooks', [])) or '（无）'))
    print('旋钮默认值:')
    for k, v in s.get('knobs', {}).items():
        print('  {0:<8} {1:<16} {2}'.format(k, v, _knob_desc(k, v)))
    print('---')
    print(body)
    return 0


def _knob_desc(k, v):
    if k == 'hook':
        return HOOK_LABEL.get(v, v)
    if k == 'emotion':
        return EMOTION_LABEL.get(v, v)
    if k == 'pace':
        return PACE_LABEL.get(v, v)
    if k == 'ending':
        return ENDING_LABEL.get(v, v)
    if k == 'oral':
        return ORAL_LABEL.get(v, v)
    return v


# ---- apply ------------------------------------------------------------------
def cmd_apply(args):
    root = args.root
    idx = load_index(root)
    s = find_scene(idx, args.id)
    if not s:
        eprint('[error] 场景不存在: {0}'.format(args.id))
        return 1
    path = os.path.join(root, s['path'])
    if not os.path.exists(path):
        eprint('[error] 场景文件丢失: {0}'.format(path))
        return 1
    with open(path, encoding='utf-8') as f:
        meta, body = parse_frontmatter(f.read())

    knobs = dict(s.get('knobs') or {})
    overrides = {}
    for k, v in (args.knob or []):
        knobs[k] = v
        overrides[k] = v

    hook = knobs.get('hook', KNOBS['hook']['default'])
    if hook not in (s.get('hooks') or []) and s.get('hooks'):
        knobs['hook'] = s['hooks'][0]
        hook = s['hooks'][0]

    payload = {
        'scene': s.get('name'),
        'id': s.get('id'),
        'category': s.get('category'),
        'platform': s.get('platform'),
        'topic': args.topic or '',
        'knobs': knobs,
        'knob_overrides': overrides,
        'tone': s.get('tone', ''),
        'skeleton': body.strip(),
    }
    if getattr(args, 'json', False):
        print(json.dumps(payload, ensure_ascii=False, indent=2))
        return 0

    print('# 场景指令: {0}'.format(s.get('name')))
    if args.topic:
        print('主题: {0}'.format(args.topic))
    print('平台: {0}'.format(s.get('platform') or '通用'))
    print('分类: {0}'.format(s.get('category')))
    if overrides:
        print('旋钮（本次覆盖）: {0}'.format(
            ', '.join('{0}={1}'.format(k, v) for k, v in overrides.items())))
    else:
        print('旋钮（场景默认）: {0}'.format(
            ', '.join('{0}={1}'.format(k, v) for k, v in knobs.items())))
    print('\n## 本次创作要求')
    print('- 开头钩子：{0}'.format(_knob_desc('hook', hook)))
    print('- 情绪强度：{0}'.format(_knob_desc('emotion', knobs.get('emotion'))))
    print('- 节奏：{0}'.format(_knob_desc('pace', knobs.get('pace'))))
    print('- 收尾：{0}'.format(_knob_desc('ending', knobs.get('ending'))))
    print('- 口语化：{0}'.format(_knob_desc('oral', knobs.get('oral'))))
    if s.get('tone'):
        print('- 语气基调：{0}'.format(s.get('tone')))
    print('\n## 结构骨架')
    print(body.strip())
    return 0


# ---- add --------------------------------------------------------------------
def cmd_add(args):
    root = args.root
    if args.file:
        if not os.path.exists(args.file):
            eprint('[error] 源文件不存在: {0}'.format(args.file))
            return 1
        with open(args.file, encoding='utf-8') as f:
            raw = f.read()
    else:
        raw = args.text or ''
    if not raw.strip():
        eprint('[error] 需提供 --file 或 --text')
        return 1
    meta, body = parse_frontmatter(raw)
    sid = args.id or meta.get('id') or ''
    if not sid or not CN_SLUG_RE.match(sid):
        eprint('[error] 场景 id 缺失或非法（字母/数字/中文/下划线/连字符，1-64）')
        return 1
    category = args.category or meta.get('category') or 'general'
    if not CN_SLUG_RE.match(category):
        eprint('[error] 分类非法: {0}'.format(category))
        return 1
    if not meta.get('name'):
        eprint('[error] frontmatter 缺少 name')
        return 1
    meta['id'] = sid
    meta['category'] = category
    meta.setdefault('created', datetime.now().strftime('%Y-%m-%d'))

    idx = load_index(root)
    if find_scene(idx, sid) and not args.force:
        eprint('[error] 场景已存在: {0}（用 --force 覆盖）'.format(sid))
        return 1

    path = scene_file(root, category, sid)
    atomic_write(path, render_frontmatter(meta) + '\n\n' + body.strip() + '\n')
    rel = os.path.relpath(path, root).replace(os.sep, '/')
    entry = entry_from_meta(meta, rel)
    old = find_scene(idx, sid)
    if old:
        idx['scenes'].remove(old)
    idx['scenes'].append(entry)
    save_index(root, idx)
    print("已保存场景 '{0}' -> {1}".format(sid, rel))
    print('分类: {0}  平台: {1}  钩子路线: {2}'.format(
        category, entry['platform'] or '通用', ', '.join(entry['hooks']) or '（无）'))
    return 0


# ---- remove -----------------------------------------------------------------
def cmd_remove(args):
    root = args.root
    idx = load_index(root)
    s = find_scene(idx, args.id)
    if not s:
        eprint('[error] 场景不存在: {0}'.format(args.id))
        return 1
    path = os.path.join(root, s['path'])
    mode = 'APPLY' if args.apply else 'DRY-RUN'
    print("[{0}] 将删除场景 '{1}' -> {2}".format(mode, args.id, s['path']))
    if not args.apply:
        print('确认后加 --apply 执行。')
        return 0
    if os.path.exists(path):
        os.remove(path)
    idx['scenes'].remove(s)
    save_index(root, idx)
    print("已删除场景 '{0}'".format(args.id))
    return 0


# ---- CLI --------------------------------------------------------------------
def build_parser():
    p = argparse.ArgumentParser(
        prog='scenes.py',
        description='Easel 场景库：list/categories/get/apply/add/remove。',
    )
    p.add_argument('--root', default=None,
                   help='场景根目录（缺省取 EASEL_SCENES_DIR，再缺省 <项目根>/scenes）')
    sub = p.add_subparsers(dest='cmd', required=True)

    sp = sub.add_parser('list', help='列出场景')
    sp.add_argument('--category', help='按分类筛选')
    sp.add_argument('--platform', help='按平台筛选')
    sp.add_argument('--json', action='store_true', help='输出 JSON')

    sp = sub.add_parser('categories', help='列出分类与数量')
    sp.add_argument('--json', action='store_true', help='输出 JSON')

    sp = sub.add_parser('get', help='查看场景定义')
    sp.add_argument('id', type=slug_arg)
    sp.add_argument('--json', action='store_true', help='输出 JSON')

    sp = sub.add_parser('apply', help='渲染场景创作指令')
    sp.add_argument('id', type=slug_arg)
    sp.add_argument('--topic', help='本次主题')
    sp.add_argument('--knob', action='append', type=knob_arg,
                    help='覆盖旋钮 key=value（可重复），如 --knob pace=fast')
    sp.add_argument('--json', action='store_true', help='输出 JSON')

    sp = sub.add_parser('add', help='新增场景')
    sp.add_argument('--id', type=slug_arg, help='场景 id（缺省取 frontmatter 的 id）')
    sp.add_argument('--category', help='分类（缺省取 frontmatter，再缺省 general）')
    src = sp.add_mutually_exclusive_group()
    src.add_argument('--file', help='源文件路径')
    src.add_argument('--text', help='源文本')
    sp.add_argument('--force', action='store_true', help='同 id 则覆盖')

    sp = sub.add_parser('reindex', help='按磁盘场景文件重建索引')

    sp = sub.add_parser('remove', help='删除场景（默认 dry-run）')
    sp.add_argument('id', type=slug_arg)
    sp.add_argument('--apply', action='store_true', help='真正删除')
    return p


WRITE_CMDS = ('add', 'remove')


def main(argv=None):
    args = build_parser().parse_args(argv)
    args.root = resolve_root(getattr(args, 'root', None))
    dispatch = {
        'list': cmd_list, 'categories': cmd_categories, 'get': cmd_get,
        'apply': cmd_apply, 'add': cmd_add, 'remove': cmd_remove,
        'reindex': cmd_reindex,
    }
    # 索引缺失时先从磁盘重建，避免克隆环境出现「有场景文件但库是空的」
    if args.cmd != 'reindex' and not os.path.exists(index_path(args.root)):
        eprint('[info] 未找到 INDEX.json，按磁盘场景文件重建')
        rebuild_index(args.root)
    fn = dispatch[args.cmd]
    if args.cmd in WRITE_CMDS:
        with index_lock(args.root):
            return fn(args)
    return fn(args)


if __name__ == '__main__':
    sys.exit(main())
