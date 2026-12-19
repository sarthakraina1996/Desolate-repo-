// Runs the Claude agent loop against a local stand-in for the Messages API, to check
// tool calls, tool results, history replay and the request settings.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import Anthropic from '@anthropic-ai/sdk';
import { freshDb } from './helpers.js';
import { setClient } from '../server/services/ai.js';
import { runAgent } from '../server/assistant/agent.js';
import { get, all } from '../server/db.js';

const requests = [];
let replies = [];
let server;

// Turns a complete message into the server-sent events the streaming API sends.
function sse(msg) {
  const ev = [];
  const push = (type, data) => ev.push(`event: ${type}\ndata: ${JSON.stringify({ type, ...data })}\n\n`);
  push('message_start', { message: { ...msg, content: [], stop_reason: null, usage: { input_tokens: 10, output_tokens: 0 } } });
  msg.content.forEach((b, index) => {
    if (b.type === 'text') {
      push('content_block_start', { index, content_block: { type: 'text', text: '' } });
      push('content_block_delta', { index, delta: { type: 'text_delta', text: b.text } });
    } else {
      push('content_block_start', { index, content_block: { ...b, input: {} } });
      push('content_block_delta', { index, delta: { type: 'input_json_delta', partial_json: JSON.stringify(b.input) } });
    }
    push('content_block_stop', { index });
  });
  push('message_delta', { delta: { stop_reason: msg.stop_reason, stop_sequence: null }, usage: { output_tokens: 20 } });
  push('message_stop', {});
  return ev.join('');
}

before(async () => {
  freshDb();
  server = http.createServer((req, res) => {
    let body = '';
    req.on('data', (c) => (body += c));
    req.on('end', () => {
      requests.push({ url: req.url, headers: req.headers, body: JSON.parse(body) });
      const msg = replies.shift();
      res.writeHead(200, { 'Content-Type': 'text/event-stream' });
      res.end(sse({ id: `msg_${requests.length}`, type: 'message', role: 'assistant', model: 'claude-opus-5-5', ...msg }));
    });
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  setClient(new Anthropic({ apiKey: 'test-key', baseURL: `http://127.0.0.1:${server.address().port}`, maxRetries: 0 }));
});
after(() => server.close());

test('agent calls tools, sends results back and saves the conversation', async () => {
  replies = [
    {
      content: [
        { type: 'text', text: 'Let me check the numbers and add that task.' },
        { type: 'tool_use', id: 'toolu_1', name: 'get_business_overview', input: { period_type: 'monthly' } },
        { type: 'tool_use', id: 'toolu_2', name: 'create_task', input: { title: 'Review pricing with CFO', due_date: '2027-01-08', priority: 'High' } },
      ],
      stop_reason: 'tool_use',
    },
    { content: [{ type: 'text', text: 'Done: revenue is on track and the task is on your desk.' }], stop_reason: 'end_turn' },
  ];
  const user = get('SELECT * FROM users WHERE email = ?', 'ceo@meridian.demo');
  const conv = (await import('../server/assistant/agent.js')).startConversation(user.id, 'hi');
  const events = [];
  const out = await runAgent({ user, convId: conv, text: 'How are we doing? Add a task to review pricing with the CFO.', emit: (e) => events.push(e) });

  assert.equal(requests.length, 2);
  const first = requests[0].body;
  assert.equal(first.model, 'claude-opus-5-5');
  assert.equal(first.fallbacks, 'default');
  assert.match(requests[0].headers['anthropic-beta'], /server-side-fallback-2026-07-01/);
  assert.equal(first.thinking, undefined, 'thinking is left to its adaptive default');
  assert.ok(first.tools.some((t) => t.name === 'create_task'));
  assert.ok(first.tools.some((t) => t.type === 'web_search_20260318'));

  // Second request replays the assistant turn unchanged and returns both results together.
  const second = requests[1].body.messages;
  const last = second.at(-1);
  assert.equal(last.role, 'user');
  assert.deepEqual(last.content.map((b) => b.tool_use_id), ['toolu_1', 'toolu_2']);
  assert.ok(!last.content.some((b) => b.is_error));
  assert.match(last.content[0].content, /revenue/i);
  assert.deepEqual(second.at(-2).content.map((b) => b.type), ['text', 'tool_use', 'tool_use']);

  assert.match(out.text, /task is on your desk/);
  assert.equal(out.actions[0].type, 'tasks');
  assert.ok(get("SELECT * FROM tasks WHERE title = 'Review pricing with CFO' AND priority = 'High'"));
  assert.ok(events.some((e) => e.type === 'tool'));
  assert.ok(events.some((e) => e.type === 'done'));
});

test('a follow-up replays the stored history and viewers get no write tools', async () => {
  requests.length = 0;
  replies = [{ content: [{ type: 'text', text: 'You have one new task.' }], stop_reason: 'end_turn' }];
  const user = get('SELECT * FROM users WHERE email = ?', 'ceo@meridian.demo');
  const conv = all('SELECT id FROM conversations ORDER BY id DESC LIMIT 1')[0].id;
  await runAgent({ user, convId: conv, text: 'What did you add?', emit: () => {} });
  const msgs = requests[0].body.messages;
  assert.equal(msgs.length, 5, 'user, assistant, tool results, assistant, new user');
  assert.equal(msgs.at(-1).content, 'What did you add?');

  requests.length = 0;
  replies = [{ content: [{ type: 'text', text: 'Read only.' }], stop_reason: 'end_turn' }];
  const viewer = get('SELECT * FROM users WHERE email = ?', 'board@meridian.demo');
  const vc = (await import('../server/assistant/agent.js')).startConversation(viewer.id, 'x');
  await runAgent({ user: viewer, convId: vc, text: 'Summarise', emit: () => {} });
  assert.ok(!requests[0].body.tools.some((t) => t.name === 'create_task'));
});

test('tool inputs that do not match the schema are refused, not run', async () => {
  requests.length = 0;
  replies = [
    { content: [{ type: 'tool_use', id: 'toolu_9', name: 'create_task', input: { priority: 'Urgent' } }], stop_reason: 'tool_use' },
    { content: [{ type: 'text', text: 'Sorry, let me fix that.' }], stop_reason: 'end_turn' },
  ];
  const user = get('SELECT * FROM users WHERE email = ?', 'ceo@meridian.demo');
  const conv = (await import('../server/assistant/agent.js')).startConversation(user.id, 'x');
  const before = all('SELECT id FROM tasks').length;
  await runAgent({ user, convId: conv, text: 'Add a task', emit: () => {} });
  const result = requests[1].body.messages.at(-1).content[0];
  assert.equal(result.is_error, true);
  assert.match(result.content, /missing required field "title"/);
  assert.equal(all('SELECT id FROM tasks').length, before);
  assert.equal(requests[0].body.tools.find((t) => t.name === 'create_task').eager_input_streaming, true);
});

test('a refusal ends the turn with a clear message', async () => {
  requests.length = 0;
  replies = [{ content: [], stop_reason: 'refusal' }];
  const user = get('SELECT * FROM users WHERE email = ?', 'ceo@meridian.demo');
  const conv = (await import('../server/assistant/agent.js')).startConversation(user.id, 'x');
  const out = await runAgent({ user, convId: conv, text: 'something', emit: () => {} });
  assert.match(out.text, /can't help/);
});
