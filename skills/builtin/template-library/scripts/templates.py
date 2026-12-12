#!/usr/bin/env python3
"""Easel 模板库 — 内容模板的确定性 CRUD + 变量提取 / 替换。

把模板文件读写、INDEX.json 维护、usage_count 自增、{{var}} 提取替换
从 LLM 手动操作固化为代码。LLM 只做意图路由与内容分析。

子命令:
  save         保存模板（--file / --text 提供内容，含 {{var}} 占位符）
  list         列出模板（可按 --category / --profile 筛选，--json 输出）
  categories   列出已有分类与数量（--json 输出）
  get          打印模板内容与元信息（--json 输出）
  edit         修改模板内容 / 分类 / 描述 / 画像
  delete       删除模板（默认 dry-run，--apply 才真正删）
  use          套用模板：替换 {{var}} 并将 usage_count 自增

存储:
  <项目根>/templates/{category}/{name}.md   模板文件（带 frontmatter）
  <项目根>/templates/INDEX.json             索引（原子写入：临时文件 + os.replace）

根目录解析: --root > 环境变量 EASEL_TEMPLATES_DIR > <项目根>/templates。
项目根为本文件上溯四级，因此从任意 cwd 调用都落在同一处，不会分裂出多个 INDEX.json。

分类是自由字符串，不再硬编码枚举：符合「首字符为字母/数字/中文，其后可含下划线/连字符，
长度 1-32」即接受，新增分类无需改代码。CATEGORIES 仅作推荐值与文档用途。
'general' 永远合法，保证空库时也能建出第一个模板。

变量占位符统一用 {{var_name}}。纯 stdlib，python3.11。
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
except ImportError:  # 非 POSIX 平台退化为无锁
    fcntl = None

VAR_RE = re.compile(r'\{\{\s*([a-zA-Z0-9_一-鿿]+)\s*\}\}')
CATEGORY_RE = re.compile(r'^[0-9A-Za-z一-鿿][0-9A-Za-z_一-鿿-]{0,31}$')

# 推荐分类：仅用于提示与文档，不再作为硬性校验
CATEGORIES = ['xiaohongshu', 'weibo', 'douyin', 'zhihu', 'wechat', 'x', 'toutiao', 'general']

# 模板名会直接作为文件名：禁止路径分隔符与保留字符（chr(92) 为反斜杠）
_BAD_NAME_CHARS = set('/' + chr(92) + ':*?"<>|')


def eprint(*a):
    print(*a, file=sys.stderr)


def project_root():
    here = os.path.dirname(os.path.abspath(__file__))
    return os.path.abspath(os.path.join(here, '..', '..', '..', '..'))


def resolve_root(root=None):
    if root:
        return os.path.abspath(os.path.expanduser(root))
    env = os.environ.get('EASEL_TEMPLATES_DIR')
    if env:
        return os.path.abspath(os.path.expanduser(env))
    return os.path.join(project_root(), 'templates')


def valid_category(cat):
    return bool(cat) and bool(CATEGORY_RE.match(cat))


def valid_name(name):
    if not name or len(name) > 128:
        return False
    if name in ('.', '..') or name.startswith('.'):
        return False
    return not any(c in _BAD_NAME_CHARS for c in name)


def category_arg(value):
    if not valid_category(value):
        raise argparse.ArgumentTypeError(
            '非法分类 {0!r}：首字符需为字母/数字/中文，可含下划线或连字符，长度 1-32'.format(value))
    return value


def name_arg(value):
    if not valid_name(value):
        raise argparse.ArgumentTypeError(
            '非法模板名 {0!r}：不能为空、不能以 . 开头、不能含路径分隔符'.format(value))
    return value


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
    idx = load_json(index_path(root), {'version': 1, 'templates': []})
    if not isinstance(idx, dict) or not isinstance(idx.get('templates'), list):
        eprint('[warn] INDEX.json 结构异常，按空索引处理')
        return {'version': 1, 'templates': []}
    return idx


def save_index(root, idx):
    idx['version'] = idx.get('version', 1)
    idx['updated'] = datetime.now().isoformat(timespec='seconds')
    idx['count'] = len(idx['templates'])
    atomic_write_json(index_path(root), idx)


@contextlib.contextmanager
def index_lock(root):
    """索引写锁：多会话并发写时串行化，避免 last-write-wins 丢条目。"""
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


def extract_vars(body):
    seen = []
    for m in VAR_RE.finditer(body):
        v = m.group(1)
        if v not in seen:
            seen.append(v)
    return seen


def render_frontmatter(meta):
    lines = ['---']
    for k in ('name', 'category', 'description', 'profile', 'created', 'usage_count'):
        if k in meta and meta[k] is not None:
            lines.append('{0}: {1}'.format(k, meta[k]))
    lines.append('variables: [' + ', '.join(meta.get('variables', [])) + ']')
    lines.append('---')
    return '\n'.join(lines)


def template_file(root, category, name):
    return os.path.join(root, category, '{0}.md'.format(name))


def find_entry(idx, name):
    for e in idx['templates']:
        if e.get('name') == name:
            return e
    return None


def read_body(path):
    """读取模板文件，剥掉 frontmatter，返回正文。"""
    with open(path, encoding='utf-8') as f:
        text = f.read()
    if text.startswith('---'):
        parts = text.split('---', 2)
        if len(parts) == 3:
            return parts[2].lstrip('\n')
    return text


# ---- save -------------------------------------------------------------------
def _get_content(args):
    if args.file:
        if not os.path.exists(args.file):
            eprint('[error] 源文件不存在: {0}'.format(args.file))
            return None
        with open(args.file, encoding='utf-8') as f:
            return f.read()
    if args.text is not None:
        return args.text
    eprint('[error] 需提供 --file 或 --text')
    return None


def cmd_save(args):
    root = args.root
    body = _get_content(args)
    if body is None:
        return 1
    idx = load_index(root)
    if find_entry(idx, args.name) and not args.force:
        eprint('[error] 模板已存在: {0}（用 edit 修改，或 save --force 覆盖）'.format(args.name))
        return 1
    variables = extract_vars(body)
    meta = {
        'name': args.name,
        'category': args.category,
        'description': args.description or '',
        'profile': args.profile or 'shared',
        'created': datetime.now().strftime('%Y-%m-%d'),
        'usage_count': 0,
        'variables': variables,
    }
    path = template_file(root, args.category, args.name)
    atomic_write(path, render_frontmatter(meta) + '\n\n' + body.strip() + '\n')
    entry = {
        'name': args.name, 'category': args.category,
        'description': meta['description'], 'profile': meta['profile'],
        'created': meta['created'], 'usage_count': 0,
        'variables': variables,
        'path': os.path.relpath(path, root).replace(os.sep, '/'),
    }
    old = find_entry(idx, args.name)
    if old:
        idx['templates'].remove(old)
    idx['templates'].append(entry)
    save_index(root, idx)
    print("已保存模板 '{0}' -> {1}".format(args.name, entry['path']))
    print('分类: {0}  画像: {1}  变量({2}): {3}'.format(
        args.category, meta['profile'], len(variables),
        ', '.join(variables) or '（无）'))
    return 0


# ---- list -------------------------------------------------------------------
def cmd_list(args):
    root = args.root
    idx = load_index(root)
    ts = idx['templates']
    if getattr(args, 'category', None):
        ts = [t for t in ts if t.get('category') == args.category]
    if getattr(args, 'profile', None):
        ts = [t for t in ts if t.get('profile') == args.profile]
    if getattr(args, 'json', False):
        print(json.dumps({'root': root, 'count': len(ts), 'templates': ts},
                         ensure_ascii=False, indent=2))
        return 0
    if not ts:
        print('（无模板）根目录: {0}'.format(root))
        return 0
    print('模板库（{0}）：{1} 个'.format(root, len(ts)))
    bycat = {}
    for t in ts:
        bycat.setdefault(t.get('category', 'general'), []).append(t)
    for cat in sorted(bycat):
        rows = sorted(bycat[cat], key=lambda x: -x.get('usage_count', 0))
        print('\n## {0} ({1})'.format(cat, len(rows)))
        for t in rows:
            print('  {0:<20} 变量{1:>2} 用{2:>3}次  {3}'.format(
                t.get('name', ''), len(t.get('variables', [])),
                t.get('usage_count', 0), t.get('description', '')))
    return 0


# ---- categories -------------------------------------------------------------
def cmd_categories(args):
    root = args.root
    idx = load_index(root)
    counts = {}
    for t in idx['templates']:
        c = t.get('category', 'general')
        counts[c] = counts.get(c, 0) + 1
    if getattr(args, 'json', False):
        print(json.dumps({
            'root': root,
            'recommended': CATEGORIES,
            'categories': [{'category': k, 'count': v} for k, v in sorted(counts.items())],
        }, ensure_ascii=False, indent=2))
        return 0
    print('模板根目录: {0}'.format(root))
    if not counts:
        print('（暂无分类）推荐分类: {0}'.format(', '.join(CATEGORIES)))
        return 0
    print('已有分类 {0} 类:'.format(len(counts)))
    for k, v in sorted(counts.items()):
        print('  {0:<16} {1} 个'.format(k, v))
    return 0


# ---- get --------------------------------------------------------------------
def cmd_get(args):
    root = args.root
    idx = load_index(root)
    e = find_entry(idx, args.name)
    if not e:
        eprint('[error] 模板不存在: {0}'.format(args.name))
        return 1
    path = os.path.join(root, e['path'])
    if not os.path.exists(path):
        eprint('[error] 模板文件丢失: {0}（索引存在但文件缺失）'.format(path))
        return 1
    body = read_body(path)
    if getattr(args, 'json', False):
        print(json.dumps({
            'name': e.get('name'), 'category': e.get('category'),
            'profile': e.get('profile', 'shared'),
            'description': e.get('description', ''),
            'variables': e.get('variables', []),
            'usage_count': e.get('usage_count', 0),
            'created': e.get('created', ''),
            'path': e['path'], 'body': body,
        }, ensure_ascii=False, indent=2))
        return 0
    print('# 模板: {0}  [{1}]  用{2}次'.format(
        e.get('name'), e.get('category'), e.get('usage_count', 0)))
    print('画像: {0}'.format(e.get('profile', 'shared')))
    print('变量({0}): {1}'.format(
        len(e.get('variables', [])), ', '.join(e.get('variables', [])) or '（无）'))
    print('描述: {0}\n---'.format(e.get('description', '')))
    print(body)
    return 0


# ---- edit -------------------------------------------------------------------
def cmd_edit(args):
    root = args.root
    idx = load_index(root)
    e = find_entry(idx, args.name)
    if not e:
        eprint('[error] 模板不存在: {0}'.format(args.name))
        return 1
    old_path = os.path.join(root, e['path'])
    body = read_body(old_path) if os.path.exists(old_path) else ''
    if args.file or args.text is not None:
        new = _get_content(args)
        if new is None:
            return 1
        body = new
    if args.description is not None:
        e['description'] = args.description
    if getattr(args, 'profile', None) is not None:
        e['profile'] = args.profile
    new_cat = args.category or e.get('category', 'general')
    variables = extract_vars(body)
    e['category'] = new_cat
    e['variables'] = variables
    meta = {
        'name': e['name'], 'category': new_cat,
        'description': e.get('description', ''),
        'profile': e.get('profile', 'shared'),
        'created': e.get('created', datetime.now().strftime('%Y-%m-%d')),
        'usage_count': e.get('usage_count', 0), 'variables': variables,
    }
    new_path = template_file(root, new_cat, e['name'])
    atomic_write(new_path, render_frontmatter(meta) + '\n\n' + body.strip() + '\n')
    if os.path.abspath(new_path) != os.path.abspath(old_path) and os.path.exists(old_path):
        os.remove(old_path)
    e['path'] = os.path.relpath(new_path, root).replace(os.sep, '/')
    save_index(root, idx)
    print("已更新模板 '{0}'  分类={1}  变量({2}): {3}".format(
        e['name'], new_cat, len(variables), ', '.join(variables) or '（无）'))
    return 0


# ---- delete -----------------------------------------------------------------
def cmd_delete(args):
    root = args.root
    idx = load_index(root)
    e = find_entry(idx, args.name)
    if not e:
        eprint('[error] 模板不存在: {0}'.format(args.name))
        return 1
    path = os.path.join(root, e['path'])
    mode = 'APPLY' if args.apply else 'DRY-RUN'
    print("[{0}] 将删除模板 '{1}' -> {2}".format(mode, args.name, e['path']))
    if not args.apply:
        print('确认后加 --apply 执行。')
        return 0
    if os.path.exists(path):
        os.remove(path)
    idx['templates'].remove(e)
    save_index(root, idx)
    print("已删除模板 '{0}'".format(args.name))
    return 0


# ---- use --------------------------------------------------------------------
def _collect_values(args):
    values = {}
    if args.vars:
        try:
            values.update(json.loads(args.vars))
        except json.JSONDecodeError as ex:
            eprint('[error] --vars 不是合法 JSON: {0}'.format(ex))
            return None
    for kv in args.var or []:
        if '=' not in kv:
            eprint('[error] --var 需 name=value 格式: {0}'.format(kv))
            return None
        k, v = kv.split('=', 1)
        values[k.strip()] = v
    return values


def cmd_use(args):
    root = args.root
    idx = load_index(root)
    e = find_entry(idx, args.name)
    if not e:
        eprint('[error] 模板不存在: {0}'.format(args.name))
        return 1
    path = os.path.join(root, e['path'])
    if not os.path.exists(path):
        eprint('[error] 模板文件丢失: {0}'.format(path))
        return 1
    values = _collect_values(args)
    if values is None:
        return 1
    body = read_body(path)
    missing = []

    def repl(m):
        name = m.group(1)
        if name in values:
            return str(values[name])
        missing.append(name)
        return m.group(0)

    filled = VAR_RE.sub(repl, body)
    missing = sorted(set(missing))
    e['usage_count'] = e.get('usage_count', 0) + 1
    save_index(root, idx)
    print('# 套用模板: {0}  (第 {1} 次使用)'.format(e['name'], e['usage_count']))
    if missing:
        eprint('[warn] 未填变量（保留占位符）: {0}'.format(', '.join(missing)))
    print('---')
    print(filled.rstrip())
    return 0


# ---- CLI --------------------------------------------------------------------
def build_parser():
    p = argparse.ArgumentParser(
        prog='templates.py',
        description='Easel 模板库：save/list/categories/get/edit/delete/use。',
    )
    p.add_argument('--root', default=None,
                   help='模板根目录（缺省取 EASEL_TEMPLATES_DIR，再缺省 <项目根>/templates）')
    sub = p.add_subparsers(dest='cmd', required=True)

    sp = sub.add_parser('save', help='保存模板')
    sp.add_argument('name', type=name_arg, help='模板名')
    sp.add_argument('--category', type=category_arg, default='general',
                    help='分类，自由字符串（缺省 general）')
    src = sp.add_mutually_exclusive_group()
    src.add_argument('--file', help='源文件路径')
    src.add_argument('--text', help='源文本（含 {{var}} 占位符）')
    sp.add_argument('--description', help='一句话描述')
    sp.add_argument('--profile', help='绑定画像名（缺省 shared）')
    sp.add_argument('--force', action='store_true', help='同名则覆盖')

    sp = sub.add_parser('list', help='列出模板')
    sp.add_argument('--category', type=category_arg, help='按分类筛选')
    sp.add_argument('--profile', help='按画像筛选')
    sp.add_argument('--json', action='store_true', help='输出 JSON')

    sp = sub.add_parser('categories', help='列出分类与数量')
    sp.add_argument('--json', action='store_true', help='输出 JSON')

    sp = sub.add_parser('get', help='打印模板内容')
    sp.add_argument('name', type=name_arg)
    sp.add_argument('--json', action='store_true', help='输出 JSON')

    sp = sub.add_parser('edit', help='修改模板')
    sp.add_argument('name', type=name_arg)
    sp.add_argument('--category', type=category_arg, help='改分类（会移动文件）')
    srcm = sp.add_mutually_exclusive_group()
    srcm.add_argument('--file', help='用文件替换正文')
    srcm.add_argument('--text', help='用文本替换正文')
    sp.add_argument('--description', help='改描述')
    sp.add_argument('--profile', help='改绑定画像')

    sp = sub.add_parser('delete', help='删除模板（默认 dry-run）')
    sp.add_argument('name', type=name_arg)
    sp.add_argument('--apply', action='store_true', help='真正删除')

    sp = sub.add_parser('use', help='套用模板并 usage_count 自增')
    sp.add_argument('name', type=name_arg)
    sp.add_argument('--var', action='append', help='变量赋值 name=value（可重复）')
    sp.add_argument('--vars', help='变量赋值 JSON')
    return p


WRITE_CMDS = ('save', 'edit', 'delete', 'use')


def main(argv=None):
    args = build_parser().parse_args(argv)
    args.root = resolve_root(getattr(args, 'root', None))
    dispatch = {
        'save': cmd_save, 'list': cmd_list, 'categories': cmd_categories,
        'get': cmd_get, 'edit': cmd_edit, 'delete': cmd_delete, 'use': cmd_use,
    }
    fn = dispatch[args.cmd]
    if args.cmd in WRITE_CMDS:
        with index_lock(args.root):
            return fn(args)
    return fn(args)


if __name__ == '__main__':
    sys.exit(main())
