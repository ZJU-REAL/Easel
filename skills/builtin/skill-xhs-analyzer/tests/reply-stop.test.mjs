import assert from "node:assert/strict";
import test from "node:test";
import { XhsClient } from "../dist/lib/client.js";
import { executeReplies } from "../dist/lib/reply-strategy.js";

const client = new XhsClient({ a1: "test", web_session: "test", webId: "test" });
const candidates = ["first", "second"].map(commentId => ({ commentId, author: "test" }));

for (const code of [300012, "300012"]) {
  test(`stop batch on ${typeof code} code 300012 without exposing the response`, async t => {
    const api = t.mock.method(globalThis, "fetch", async () =>
      Response.json({ success: false, code, msg: "private details" }));
    await assert.rejects(client.getSelfInfo(), err =>
      err.code === code && !err.message.includes("private details"));
    api.mock.resetCalls();
    const timer = t.mock.method(globalThis, "setTimeout", fn => fn());
    const results = await executeReplies(client, "note", candidates, "reply", 0, {});
    assert.equal(api.mock.callCount(), 1);
    assert.equal(timer.mock.callCount(), 0);
    assert.equal(results.length, 1);
    assert.equal(results[0].success, false);
    assert.match(results[0].error, /300012/);
    assert.doesNotMatch(results[0].error, /private details/);
  });
}

test("an ordinary comment error still allows the next reply", async t => {
  t.mock.method(globalThis, "setTimeout", fn => fn());
  const replyComment = t.mock.fn(async (_, id) => {
    if (id === "first") throw new Error("comment removed");
  });
  const results = await executeReplies({ replyComment }, "note", candidates, "reply", 0, {});
  assert.deepEqual(results.map(r => r.success), [false, true]);
});

test("captcha still stops the batch immediately", async t => {
  const api = t.mock.method(globalThis, "fetch", async () => new Response(null, { status: 461 }));
  t.mock.method(globalThis, "setTimeout", fn => fn());
  const results = await executeReplies(client, "note", candidates, "reply", 0, {});
  assert.equal(api.mock.callCount(), 1);
  assert.match(results[0].error, /Captcha/);
});
