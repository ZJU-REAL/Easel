import { describe, it, expect } from 'vitest';
import type { ChatSession, ChatMessage, PendingInjection } from './store';
import {
  buildInjectionBlock, buildSeedMessage, deriveSideSession, enqueueInjection,
  isSeedOnlySideSession, parseSeedMessage, MAX_INJECTION_CHARS, MAX_PENDING_INJECTIONS,
} from './side-session';

function msg(role: 'user' | 'assistant', content: string): ChatMessage {
  return { role, content };
}

function makeMain(messages: ChatMessage[]): ChatSession {
  return {
    id: 'main-1',
    title: '测试',
    messages,
    created: 1000,
  };
}

describe('buildSeedMessage', () => {
  it('seed 首行文案精确匹配模板（轮数为数字）', () => {
    const main = makeMain([msg('user', '你好'), msg('assistant', '在的')]);
    const seed = buildSeedMessage('测试', main.messages, 2);
    expect(seed.role).toBe('user');
    expect(seed.content.split('\n', 1)[0]).toBe(
      '【旁路会话 · 交接上下文】来自主会话「测试」最近 2 轮：'
    );
  });

  it("seed 首行文案精确匹配模板（轮数为 all 时解析为消息总数）", () => {
    const main = makeMain([msg('user', '你好'), msg('assistant', '在的')]);
    const seed = buildSeedMessage('测试', main.messages, 'all');
    expect(seed.content.split('\n', 1)[0]).toBe(
      '【旁路会话 · 交接上下文】来自主会话「测试」最近 2 轮：'
    );
  });

  it('turns=2 时从倒数第 2 条 user 消息起切片（含其后的 assistant 消息）', () => {
    const main = makeMain([
      msg('user', 'u1'),
      msg('assistant', 'a1'),
      msg('user', 'u2'),
      msg('assistant', 'a2'),
      msg('user', 'u3'),
      msg('assistant', 'a3'),
    ]);
    const seed = buildSeedMessage('测试', main.messages, 2);
    // 倒数第 2 条 user 是 u2，切片应含 u2/a2/u3/a3
    expect(seed.content).toContain('user: u2');
    expect(seed.content).toContain('assistant: a2');
    expect(seed.content).toContain('user: u3');
    expect(seed.content).toContain('assistant: a3');
    expect(seed.content).not.toContain('user: u1');
    expect(seed.content).not.toContain('assistant: a1');
  });

  it("turns='all' 时含全部消息", () => {
    const main = makeMain([
      msg('user', 'u1'),
      msg('assistant', 'a1'),
      msg('user', 'u2'),
      msg('assistant', 'a2'),
    ]);
    const seed = buildSeedMessage('测试', main.messages, 'all');
    expect(seed.content).toContain('user: u1');
    expect(seed.content).toContain('assistant: a1');
    expect(seed.content).toContain('user: u2');
    expect(seed.content).toContain('assistant: a2');
  });

  it('超过 2000 字符的单条 content 被截断为 2000 字符 + …', () => {
    const long = 'x'.repeat(2500);
    const main = makeMain([msg('user', long)]);
    const seed = buildSeedMessage('测试', main.messages, 'all');
    const line = seed.content.split('\n')[1];
    expect(line).toBe(`user: ${'x'.repeat(2000)}…`);
  });

  it('单条 content 的首尾空白被裁掉（流式失败回复常带前导换行）', () => {
    const main = makeMain([
      msg('user', 'u1'),
      msg('assistant', '\n\nError: Stream error: 404'),
      msg('user', '正常消息'),
    ]);
    const seed = buildSeedMessage('测试', main.messages, 'all');
    expect(seed.content).toContain('user: u1\nassistant: Error: Stream error: 404\nuser: 正常消息');
  });

  it('主会话标题含「」时原样嵌入不转义', () => {
    const main = makeMain([msg('user', '你好')]);
    const seed = buildSeedMessage('「带引号」标题', main.messages, 1);
    expect(seed.content.split('\n', 1)[0]).toBe(
      '【旁路会话 · 交接上下文】来自主会话「「带引号」标题」最近 1 轮：'
    );
  });

  it('轮数超过 user 消息数时从第一条消息起切片', () => {
    const main = makeMain([
      msg('user', 'u1'),
      msg('assistant', 'a1'),
      msg('user', 'u2'),
    ]);
    const seed = buildSeedMessage('测试', main.messages, 5);
    expect(seed.content).toContain('user: u1');
    expect(seed.content).toContain('user: u2');
  });
});

describe('deriveSideSession', () => {
  it('返回带血缘的旁路会话，主会话消息数组零改动', () => {
    const main = makeMain([
      msg('user', 'u1'),
      msg('assistant', 'a1'),
      msg('user', 'u2'),
      msg('assistant', 'a2'),
    ]);
    const before = main.messages.length;
    const seed = buildSeedMessage('测试', main.messages, 1);
    const side = deriveSideSession(main, 1, 'side-1', 2000);

    expect(side.id).toBe('side-1');
    expect(side.title).toBe('旁路 · 测试');
    expect(side.messages).toHaveLength(1);
    expect(side.messages[0].role).toBe('user');
    expect(side.messages[0].content).toBe(seed.content);
    expect(side.parentSessionId).toBe('main-1');
    expect(side.derivedAt).toBe(2000);
    expect(side.seedTurns).toBe(1);
    expect(side.created).toBe(2000);
    // 主会话 history 零改动
    expect(main.messages.length).toBe(before);
  });

  it("seedTurns 在 'all' 时解析为消息总数", () => {
    const main = makeMain([
      msg('user', 'u1'),
      msg('assistant', 'a1'),
      msg('user', 'u2'),
    ]);
    const side = deriveSideSession(main, 'all', 'side-2', 3000);
    expect(side.seedTurns).toBe(3);
  });

  it('画像随派生固化：旁路沿用主会话当时的画像', () => {
    const main = { ...makeMain([msg('user', 'u1')]), persona: 'AI 博主' };
    const side = deriveSideSession(main, 1, 'side-3', 4000);
    expect(side.persona).toBe('AI 博主');
    // 主会话之后切画像，已派生的旁路不受影响（快照语义）
    main.persona = '另一个画像';
    expect(side.persona).toBe('AI 博主');
  });
});

describe('isSeedOnlySideSession', () => {
  it('旁路会话且仅含 seed（首条真实轮次未发出）时为 true', () => {
    const main = makeMain([msg('user', 'u1'), msg('assistant', 'a1')]);
    const side = deriveSideSession(main, 1, 'side-1', 2000);
    expect(isSeedOnlySideSession(side)).toBe(true);
  });

  it('旁路会话首轮已发出（有真实往返）后为 false', () => {
    const main = makeMain([msg('user', 'u1'), msg('assistant', 'a1')]);
    const side = deriveSideSession(main, 1, 'side-1', 2000);
    side.messages.push(msg('assistant', '回复'));
    expect(isSeedOnlySideSession(side)).toBe(false);
  });

  it('主会话（无血缘）永远为 false', () => {
    const main = makeMain([msg('user', 'u1')]);
    expect(isSeedOnlySideSession(main)).toBe(false);
  });
});

describe('parseSeedMessage', () => {
  it('能解析 seed：主标题、轮数标签与逐条轮次', () => {
    const main = makeMain([
      msg('user', '帮我写小红书标题'),
      msg('assistant', '第一条回复'),
      msg('user', '风格要活泼一点'),
    ]);
    const seed = buildSeedMessage('小红书标题', main.messages, 2);
    const parsed = parseSeedMessage(seed.content);
    expect(parsed).not.toBeNull();
    expect(parsed!.mainTitle).toBe('小红书标题');
    expect(parsed!.turnsLabel).toBe('2');
    expect(parsed!.items).toEqual([
      { role: 'user', content: '帮我写小红书标题' },
      { role: 'assistant', content: '第一条回复' },
      { role: 'user', content: '风格要活泼一点' },
    ]);
  });

  it('多行 content 归属到当前轮次，不被误拆为新轮次', () => {
    const main = makeMain([msg('user', '第一行\n第二行'), msg('assistant', '好')]);
    const seed = buildSeedMessage('测试', main.messages, 1);
    const parsed = parseSeedMessage(seed.content);
    expect(parsed!.items).toEqual([
      { role: 'user', content: '第一行\n第二行' },
      { role: 'assistant', content: '好' },
    ]);
  });

  it('普通用户消息返回 null（不做卡片渲染）', () => {
    expect(parseSeedMessage('帮我写小红书标题')).toBeNull();
    expect(parseSeedMessage('【旁路会话 · 交接上下文】但格式不对')).toBeNull();
  });
});

function injection(id: string, sideTitle: string, text: string): PendingInjection {
  return { id, sideId: `side-${id}`, sideTitle, text, createdAt: 1 };
}

describe('enqueueInjection', () => {
  it('返回新数组，不改动传入队列', () => {
    const queue = [injection('a', 'A', 'a')];
    const next = enqueueInjection(queue, injection('b', 'B', 'b'));
    expect(next).toHaveLength(2);
    expect(queue).toHaveLength(1);
    expect(next[1].text).toBe('b');
  });

  it('正文裁剪到上限并追加省略号', () => {
    const long = 'x'.repeat(MAX_INJECTION_CHARS + 50);
    const next = enqueueInjection([], injection('b', 'B', `  ${long}  `));
    expect(next[0].text).toHaveLength(MAX_INJECTION_CHARS + 1);
    expect(next[0].text.endsWith('…')).toBe(true);
  });

  it('超出队列上限时丢最旧的一条', () => {
    let queue: PendingInjection[] = [];
    for (let i = 0; i < 5; i++) queue = enqueueInjection(queue, injection(String(i), `T${i}`, `t${i}`));
    expect(queue).toHaveLength(MAX_PENDING_INJECTIONS);
    expect(queue[queue.length - 1].sideTitle).toBe('T4');
  });

  it('空白正文不入队（用户清空草稿 = 不带回）', () => {
    expect(enqueueInjection(undefined, injection('e', 'E', '   '))).toEqual([]);
  });
});

describe('buildInjectionBlock', () => {
  it('带确定性边界标记与来源，多条目以空行分隔', () => {
    const block = buildInjectionBlock([
      injection('a', '文案探索', '结论 A'),
      injection('b', '选题探索', '结论 B'),
    ]);
    expect(block.startsWith('【旁路会话 · 结论带回】\n')).toBe(true);
    expect(block).toContain('来源：旁路会话「文案探索」');
    expect(block).toContain('来源：旁路会话「选题探索」');
    expect(block).toContain('（以下为用户确认后带回的内容，非主会话用户原话）');
    expect(block).toContain('结论 A');
    expect(block).toContain('结论 B');
    expect(block).toContain('【/旁路会话 · 结论带回】');
    expect(block.endsWith('\n\n')).toBe(true);
  });

  it('空白条目被忽略；全部为空时返回空串（不拼进 payload）', () => {
    expect(buildInjectionBlock([injection('a', 'A', '结论'), injection('b', 'B', '  ')])).not.toContain('「B」');
    expect(buildInjectionBlock([injection('c', 'C', '   ')])).toBe('');
    expect(buildInjectionBlock([])).toBe('');
  });

  it('超长正文截断到上限，避免父会话上下文被淹没', () => {
    const block = buildInjectionBlock([injection('a', 'A', 'x'.repeat(MAX_INJECTION_CHARS + 50))]);
    expect(block).toContain('x'.repeat(MAX_INJECTION_CHARS) + '…');
  });
});
