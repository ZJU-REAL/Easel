import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { runInNewContext } from 'node:vm';
import { test } from 'node:test';

const require = createRequire(new URL('../../web/frontend/package.json', import.meta.url));
const ts = require('typescript');
const read = path => readFileSync(new URL(`../../web/frontend/src/${path}`, import.meta.url), 'utf8');
const compile = source => ts.transpileModule(source, {
  compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX },
}).outputText;

const sideExports = {};
runInNewContext(compile(read('lib/side-session.ts')), { exports: sideExports });

// 从 App.tsx 抽取指定 hook 的源码，在 vm 里以注入的上下文执行（与现有前端测试同一套夹具思路）。
const app = ts.createSourceFile('App.tsx', read('App.tsx'), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
function callback(name) {
  let result;
  function visit(node) {
    if (ts.isVariableDeclaration(node) && node.name.getText(app) === name) result = node;
    ts.forEachChild(node, visit);
  }
  visit(app);
  assert.ok(result, `App.tsx 中找不到 ${name}`);
  return compile(`const ${result.getText(app)}; ${name};`);
}

function injection(id, title, text) {
  return { id, sideId: `side-${id}`, sideTitle: title, text, createdAt: 1 };
}

test('派生旁路会话继承画像、携带快照且不修改主会话', () => {
  const main = {
    id: 'main', title: '选题讨论', persona: 'AI 博主',
    messages: [
      { role: 'user', content: '帮我挑选题' },
      { role: 'assistant', content: '推荐三个' },
    ],
  };
  const snapshot = JSON.stringify(main);
  const side = sideExports.deriveSideSession(main, 'all', 'side-1', 1000);
  assert.equal(side.parentSessionId, 'main');
  assert.equal(side.persona, 'AI 博主');
  assert.equal(side.id, 'side-1');
  assert.equal(side.messages.length, 1);
  assert.equal(side.messages[0].role, 'user');
  assert.match(side.messages[0].content, /【旁路会话 · 交接上下文】来自主会话「选题讨论」最近 2 轮：/);
  assert.equal(JSON.stringify(main), snapshot);
});

test('isSeedOnlySideSession 只在旁路会话仅有 seed 时成立', () => {
  const seedOnly = { id: 's', parentSessionId: 'm', messages: [{ role: 'user', content: 'seed' }] };
  const started = { ...seedOnly, messages: [...seedOnly.messages, { role: 'assistant', content: 'ok' }] };
  const main = { id: 'm', messages: [{ role: 'user', content: 'seed' }] };
  assert.equal(sideExports.isSeedOnlySideSession(seedOnly), true);
  assert.equal(sideExports.isSeedOnlySideSession(started), false);
  assert.equal(sideExports.isSeedOnlySideSession(main), false);
});

test('待带入队列有上限、会裁剪正文且不改动原数组', () => {
  const queue = [injection('a', 'A', 'a')];
  const snapshot = JSON.stringify(queue);
  const longText = 'x'.repeat(sideExports.MAX_INJECTION_CHARS + 50);
  const next = sideExports.enqueueInjection(queue, injection('b', 'B', `  ${longText}  `));
  assert.equal(queue.length, 1);
  assert.equal(JSON.stringify(queue), snapshot);
  assert.equal(next.length, 2);
  assert.equal(next[1].text.length, sideExports.MAX_INJECTION_CHARS + 1);
  assert.ok(next[1].text.endsWith('…'));
  // 超限丢最旧：始终保持最后 MAX_PENDING_INJECTIONS 条
  let capped = [];
  for (let i = 0; i < 5; i++) capped = sideExports.enqueueInjection(capped, injection(String(i), `T${i}`, `t${i}`));
  assert.equal(capped.length, sideExports.MAX_PENDING_INJECTIONS);
  assert.equal(capped[capped.length - 1].sideTitle, 'T4');
  // 空白正文不入队（跨 vm 域数组原型不同，按长度断言）
  assert.equal(sideExports.enqueueInjection(undefined, injection('e', 'E', '   ')).length, 0);
});

test('注入块带确定性边界标记与来源，空内容不产生 payload', () => {
  const block = sideExports.buildInjectionBlock([
    injection('a', '文案探索', '结论 A'),
    injection('b', '选题探索', '   '),
  ]);
  assert.match(block, /^【旁路会话 · 结论带回】/);
  assert.match(block, /来源：旁路会话「文案探索」/);
  assert.match(block, /（以下为用户确认后带回的内容，非主会话用户原话）/);
  assert.match(block, /结论 A/);
  assert.ok(!block.includes('结论 B'));
  assert.match(block, /【\/旁路会话 · 结论带回】\n\n$/);
  assert.equal(sideExports.buildInjectionBlock([injection('c', '空', '  ')]), '');
  assert.equal(sideExports.buildInjectionBlock([]), '');
});

function sendFixture(session) {
  let saved, sent;
  const send = runInNewContext(callback('sendUserAndStream'), {
    useCallback: fn => fn, selectedPersona: '', personas: [], personasLoaded: true,
    availablePersona: (name) => name || '',
    isSeedOnlySideSession: sideExports.isSeedOnlySideSession,
    buildInjectionBlock: sideExports.buildInjectionBlock,
    sessionsRef: { current: [session] }, streamCtl: { current: {} }, streamAcc: { current: {} },
    setSessions: update => { saved = update([session]); }, saveSessions() {}, updateSessionTitle() {},
    startStream: (...args) => { sent = args; },
  });
  return { send, result: () => ({ saved: saved?.[0], sent }) };
}

test('发送时消费待带入队列：payload 含注入块、消息标记来源、队列清空', () => {
  const session = {
    id: 'main', messages: [{ role: 'assistant', content: '历史' }],
    pendingTurnId: 'turn-live',
    pendingInjections: [injection('a', '文案探索', '结论 A'), injection('b', '选题探索', '结论 B')],
  };
  const fx = sendFixture(session);
  fx.send('main', '继续');
  const { saved, sent } = fx.result();
  assert.match(sent[1], /【旁路会话 · 结论带回】/);
  assert.match(sent[1], /结论 A/);
  assert.match(sent[1], /结论 B/);
  assert.equal(sent[2], undefined);  // 未选画像 = 通用模式
  const last = saved.messages[saved.messages.length - 1];
  assert.equal(last.role, 'user');
  assert.equal(last.content, '继续');
  assert.equal(last.agentContent, sent[1]);  // payload 固化，重试可复现
  assert.deepEqual(last.injectedFrom.map((s) => s.sideTitle), ['文案探索', '选题探索']);
  assert.equal(last.injectedFrom[0].text, '结论 A');  // 自动带入也留正文快照，会话里可展开查看
  assert.deepEqual(saved.pendingInjections, []);
  assert.equal(saved.pendingTurnId, 'turn-live');  // 发新消息不动恢复指针
});

test('重试复用已固化 payload 时不重复消费队列', () => {
  const session = {
    id: 'main', messages: [{ role: 'assistant', content: '历史' }],
    pendingInjections: [injection('a', '文案探索', '结论 A')],
  };
  const fx = sendFixture(session);
  fx.send('main', '重发文本', undefined, '【旁路会话 · 结论带回】\n旧 payload');
  const { saved, sent } = fx.result();
  assert.equal(sent[1], '【旁路会话 · 结论带回】\n旧 payload');
  assert.equal(saved.pendingInjections.length, 1);  // 队列原样保留
});

function appendFixture(pendingTurnId, turnId, sessionKey) {
  let saved;
  const append = runInNewContext(callback('appendAssistant'), {
    useCallback: fn => fn,
    setSessions: update => { saved = update([{ id: 's', messages: [], pendingTurnId }]); },
    saveSessions() {},
  });
  append('s', { role: 'assistant', content: '回复' }, sessionKey, turnId);
  return saved[0];
}

test('appendAssistant 只在 turnId 匹配时清除恢复指针', () => {
  // 旧轮收尾（turnId 不匹配）与历史补写（无 turnId）都必须保留指针
  assert.equal(appendFixture('turn-live', 'turn-old').pendingTurnId, 'turn-live');
  assert.equal(appendFixture('turn-live', undefined).pendingTurnId, undefined);
  // 本轮收尾（turnId 匹配）才清除，并写入会话键
  const matched = appendFixture('turn-live', 'turn-live', 'key');
  assert.equal(matched.pendingTurnId, undefined);
  assert.equal(matched.sessionKey, 'key');
});

test('带回结论只入父会话队列，不动父会话消息与恢复指针', () => {
  const parent = { id: 'main', messages: [{ role: 'assistant', content: '历史' }], pendingTurnId: 'turn-live' };
  const side = { id: 'side', parentSessionId: 'main', title: '旁路 · 选题', messages: [] };
  let saved;
  const bringBack = runInNewContext(callback('handleSideBringBack'), {
    useCallback: fn => fn, PendingInjection: Object,
    enqueueInjection: sideExports.enqueueInjection,
    sessionsRef: { current: [parent, side] },
    setSessions: update => { saved = update([parent, side]); },
    saveSessions() {},
  });
  bringBack('side', '旁路结论 X');
  assert.equal(saved[0].messages.length, 1);          // 不本地追加消息
  assert.equal(saved[0].pendingTurnId, 'turn-live');  // 不误清恢复指针
  assert.equal(saved[0].pendingInjections.length, 1);
  assert.equal(saved[0].pendingInjections[0].sideTitle, '旁路 · 选题');
  assert.equal(saved[0].pendingInjections[0].text, '旁路结论 X');
  assert.equal(saved[1].pendingInjections, undefined);
  // 空白带回不入队
  let saved2;
  const bringBack2 = runInNewContext(callback('handleSideBringBack'), {
    useCallback: fn => fn, PendingInjection: Object,
    enqueueInjection: sideExports.enqueueInjection,
    sessionsRef: { current: [parent, side] },
    setSessions: update => { saved2 = update([parent, side]); },
    saveSessions() {},
  });
  bringBack2('side', '   ');
  assert.equal(saved2, undefined);  // 提前返回，未写状态
});

test('主会话流式中「立即发送」不消费队列（避免结论静默丢失）', () => {
  const parent = { id: 'main', messages: [], pendingInjections: [injection('a', 'A', '结论 A')] };
  let saved, sent;
  const sendNow = runInNewContext(callback('handleSendInjectionNow'), {
    useCallback: fn => fn, buildInjectionBlock: sideExports.buildInjectionBlock,
    sessionsRef: { current: [parent] },
    streamCtl: { current: { main: {} } }, streamAcc: { current: {} },
    setSessions: update => { saved = update([parent]); }, saveSessions() {},
    sendUserAndStream: (...args) => { sent = args; },
  });
  sendNow('main');
  assert.equal(saved, undefined);
  assert.equal(sent, undefined);

  // 空闲时才真正消费队列并作为一轮真实请求发出
  let saved2, sent2;
  const sendNow2 = runInNewContext(callback('handleSendInjectionNow'), {
    useCallback: fn => fn, buildInjectionBlock: sideExports.buildInjectionBlock,
    sessionsRef: { current: [parent] },
    streamCtl: { current: {} }, streamAcc: { current: {} },
    setSessions: update => { saved2 = update([parent]); }, saveSessions() {},
    sendUserAndStream: (...args) => { sent2 = args; },
  });
  sendNow2('main');
  assert.equal(saved2[0].pendingInjections.length, 0);
  assert.equal(sent2[0], 'main');
  assert.match(sent2[1], /【旁路会话 · 结论带回】/);      // 气泡正文 = 带回内容，用户能读到
  assert.match(sent2[1], /结论 A/);
  assert.match(sent2[3], /【旁路会话 · 结论带回】/);      // 注入正文经 agentContent 送达
  assert.match(sent2[3], /结论 A/);
  assert.deepEqual(sent2[5].injectedFrom.map((s) => s.sideTitle), ['A']);
  assert.equal(sent2[5].injectedFrom[0].text, '结论 A');  // 来源快照带正文，会话里可展开查看
});

test('general-mode side sessions keep general mode when another profile is selected', () => {
  let sent;
  const session = { id: 'side-general', parentSessionId: 'main', persona: '', messages: [{role:'user',content:'seed'}] };
  const send = runInNewContext(callback('sendUserAndStream'), {
    useCallback: fn => fn, selectedPersona: '另一画像', personas: [], personasLoaded: false,
    availablePersona: name => name || '',
    isSeedOnlySideSession: sideExports.isSeedOnlySideSession, buildInjectionBlock: sideExports.buildInjectionBlock,
    sessionsRef: { current: [session] }, streamCtl: { current: {} }, streamAcc: { current: {} },
    setSessions: update => update([session]), saveSessions() {}, updateSessionTitle() {},
    startStream: (...args) => { sent = args; },
  });
  send(session.id, '继续支线');
  assert.equal(sent[2], undefined);
});

test('opening the side drawer reconnects its pending turn without dispatching a new prompt', () => {
  let effect;
  function visit(node) {
    if (ts.isCallExpression(node) && node.expression.getText(app) === 'useEffect'
        && node.arguments[1]?.getText(app).includes('panelSideId')) effect = node;
    ts.forEachChild(node, visit);
  }
  visit(app);
  assert.ok(effect, 'the side drawer must have its own resume effect');
  for (const [panelOpen, panelSideId, expected] of [[true, 'side', ['side']], [false, 'side', []], [true, null, []]]) {
    const resumed = [];
    runInNewContext(compile(effect.getText(app)), {
      useEffect: fn => fn(), panelOpen, panelSideId,
      resumePendingTurn: id => resumed.push(id),
    });
    assert.deepEqual(resumed, expected);
  }
});
