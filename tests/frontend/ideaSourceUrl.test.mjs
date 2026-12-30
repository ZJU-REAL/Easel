import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { runInNewContext } from './uiContext.mjs';
import { test } from 'node:test';

const require = createRequire(new URL('../../web/frontend/package.json', import.meta.url));
const ts = require('typescript');
const source = readFileSync(new URL('../../web/frontend/src/components/IdeasPage.tsx', import.meta.url), 'utf8');
const { outputText } = ts.transpileModule(source, { compilerOptions: {
  module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX,
} });
const url = 'https://example.com/%61?ref=one&lang=zh#section';
const idea = { id: 'topic', title: '选题', note: '', source: '热点来源', status: 'pending', created: 1, source_url: url };
const settle = () => new Promise(resolve => setImmediate(resolve));

function setup(items = [idea], fail = false) {
  const state = [], calls = [];
  let index = 0, records = items;
  const exports = {};
  const modules = {
    react: {
      useState: initial => {
        const current = index++;
        if (!(current in state)) state[current] = current === 0 ? records : initial;
        return [state[current], value => { state[current] = typeof value === 'function' ? value(state[current]) : value; }];
      }, useEffect() {}, useCallback: fn => fn, useMemo: fn => fn(),
    },
    'react/jsx-runtime': { jsx: (type, props) => ({ type, props }), jsxs: (type, props) => ({ type, props }) },
    '../lib/api': {
      fetchIdeas: async () => records,
      updateIdea: async (id, value) => {
        calls.push({ id, value });
        if (fail) throw new Error('来源链接无效');
        records = records.map(item => item.id === id ? { ...item, ...value } : item);
      },
    }, './icons': {},
  };
  runInNewContext(outputText, { exports, require: name => modules[name], URL, Error, setTimeout: () => 0 });
  return { calls, render() { index = 0; return exports.default({ onUseTopic() {} }); } };
}
function nodes(tree) {
  if (Array.isArray(tree)) return tree.flatMap(nodes);
  if (!tree || typeof tree !== 'object') return [];
  return [tree, ...nodes(tree.props?.children)];
}
function text(tree) {
  if (typeof tree === 'string') return tree;
  if (Array.isArray(tree)) return tree.map(text).join('');
  return text(tree?.props?.children || []);
}

test('来源链接可打开，编辑备注和推进状态仍保留同一地址', async () => {
  const view = setup();
  const link = nodes(view.render()).find(node => node.type === 'a');
  assert.equal(link.props.href, url);
  assert.match(link.props.rel, /noopener/);
  nodes(view.render()).find(node => node.props?.title === '编辑').props.onClick();
  let tree = view.render();
  assert.equal(nodes(tree).find(node => node.props?.type === 'url').props.value, url);
  assert.equal(nodes(tree).find(node => node.props?.type === 'url').props.id,
    nodes(tree).find(node => node.type === 'label' && text(node).startsWith('原始来源链接')).props.htmlFor);
  nodes(tree).find(node => node.type === 'textarea').props.onChange({ target: { value: '补充备注' } });
  tree = view.render();
  await nodes(tree).find(node => node.type === 'button' && text(node) === '保存').props.onClick();
  await settle();
  assert.equal(view.calls[0].value.source_url, url);
  assert.equal(view.calls[0].value.note, '补充备注');
  await nodes(view.render()).find(node => node.props?.title === '推进状态').props.onClick();
  assert.equal(view.calls[1].value.source_url, url);
  assert.equal(view.calls[1].value.status, 'doing');
});

test('旧选题、无链接和非 HTTP 链接不生成来源跳转', () => {
  for (const source_url of [undefined, '', 'javascript:alert(1)', 'https://user:password@example.com/']) {
    assert.equal(nodes(setup([{ ...idea, source_url }]).render()).filter(node => node.type === 'a').length, 0);
  }
});

test('保存链接失败会保留编辑表单并显示错误', async () => {
  const view = setup([idea], true);
  nodes(view.render()).find(node => node.props?.title === '编辑').props.onClick();
  await nodes(view.render()).find(node => node.type === 'button' && text(node) === '保存').props.onClick();
  const tree = view.render();
  assert.ok(nodes(tree).find(node => node.props?.type === 'url'));
  assert.equal(text(nodes(tree).find(node => node.props?.role === 'alert')), '来源链接无效');
});
