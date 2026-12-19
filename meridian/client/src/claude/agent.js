// Browser version of server/assistant/agent.js. Everything but runAgent is the server's
// own code; runAgent asks Claude through the artifact's `sample` capability, which runs
// the tool loop and calls the same tools (tools.js) here in the page.
import { conversationView, systemPrompt, storeOfflineExchange, TOOL_LABEL } from '../../../server/assistant/agent.js';
import { toolsFor, runTool, inputProblem } from '../../../server/assistant/tools.js';
import { offlineAnswer } from '../../../server/assistant/offline.js';
import { getSample, setSample, aiErrorMessage } from './ai.js';

export * from '../../../server/assistant/agent.js';

const MAX_RESULT = 30000;
const HISTORY = 24;

// Earlier turns as plain text, alternating roles, ending before the new message.
function history(convId) {
  const out = [];
  for (const m of conversationView(convId).slice(-HISTORY)) {
    const content = String(m.display || '').trim();
    if (!content) continue;
    const last = out[out.length - 1];
    if (last && last.role === m.role) last.content += `\n\n${content}`;
    else out.push({ role: m.role, content });
  }
  while (out.length && out[0].role !== 'user') out.shift();
  return out;
}

export async function runAgent({ user, convId, text, emit, signal }) {
  const sample = getSample();
  const ctx = { user, actions: [] };
  const messages = [...history(convId)];
  if (messages.length && messages[messages.length - 1].role === 'user') messages.push({ role: 'assistant', content: '(no reply)' });
  messages.push({ role: 'user', content: text });
  const brief = `${systemPrompt(user)}

In this version
- You run inside a Claude artifact and have no web search. For current external facts, say what you know and what should be checked.
- Your tools act on the company's live data. When the user asks for a change, make it with a tool.`;
  messages[0] = { role: 'user', content: `<instructions>\n${brief}\n</instructions>\n\n${messages[0].content}` };

  const tools = toolsFor(user).map((t) => ({
    name: t.name,
    description: t.description,
    inputSchema: t.input_schema,
    execute: async (input) => {
      emit({ type: 'tool', name: t.name, label: TOOL_LABEL[t.name] || t.name });
      const problem = inputProblem(t.name, input);
      if (problem) throw new Error(`Invalid input: ${problem}. Send the complete input again.`);
      const before = ctx.actions.length;
      const out = await runTool(t.name, input, ctx);
      for (const a of ctx.actions.slice(before)) emit({ type: 'action', action: a });
      const json = typeof out === 'string' ? out : JSON.stringify(out);
      return json.length > MAX_RESULT ? `${json.slice(0, MAX_RESULT)}\n...(cut to fit)` : out;
    },
  }));

  let finalText = '';
  try {
    const res = await sample(messages, {
      tools,
      signal,
      cache: false,
      onText: ({ text: whole }) => {
        if (whole && whole !== 'Thinking...') emit({ type: 'text', text: whole });
      },
    });
    finalText = String(res.text || '').trim();
    if (res.truncated) finalText += '\n\n_(The answer was cut off. Ask me to continue.)_';
  } catch (e) {
    if (signal?.aborted) throw e;
    if (e?.code === 'not_granted') {
      // Claude was not allowed here: answer with the built-in assistant instead.
      setSample(null);
      const out = offlineAnswer(text, user);
      const reply = `${out.text}\n\n_Claude was not allowed for this page, so the built-in assistant answered._`;
      storeOfflineExchange(convId, text, reply, out.actions);
      emit({ type: 'done', text: reply, actions: out.actions, offline: true });
      return { text: reply, actions: out.actions };
    }
    throw new Error(aiErrorMessage(e));
  }

  finalText = finalText || 'Done.';
  storeOfflineExchange(convId, text, finalText, ctx.actions);
  emit({ type: 'done', text: finalText, actions: ctx.actions });
  return { text: finalText, actions: ctx.actions };
}
