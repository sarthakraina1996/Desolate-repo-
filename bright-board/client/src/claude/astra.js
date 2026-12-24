// Astra in the Claude edition. The passages, prompt and every check are the ones the server
// uses (shared/astra); only the model differs: Claude, on the viewer's own Claude account, which
// asks for their agreement the first time.
import manualText from '../../../docs/astra-manual.md?raw';
import { COMMANDS, LANGUAGES } from '@shared/astra/registry.js';
import { createAsk, manualPassages, clean } from '@shared/astra/ask.js';
import { sanitiseQuery, googleSearchUrl } from '@shared/astra/query.js';
import { sourcedAnswer } from './sources.js';
import { cap, soon } from './host.js';
import { DEVICE } from '../edition.js';

export const fail = (status, code, message, extra) => { throw Object.assign(new Error(message), { status, code, extra }); };
const HERE = DEVICE ? `# This edition
Bright Board is running on this device alone, without an account or a server. Boards are kept only on this device, so save a copy of the ones you need: a lost or reset device takes them with it.
Writing, shapes, text, templates, equations, graphs, the calculator, ruler, protractor and compass, 3D models, simulations, opening files and reading text from pictures all work here without a connection.
Choose Save to keep a .brightboard copy in Downloads, or a page as PNG or SVG. Open it again with Open a file.
Astra's built-in AI works here: it opens tools, solves maths, gives the meaning of school words, and makes short summaries and quizzes from your page. Translating and rewriting need a model on an organisation's server. Nothing you ask leaves this device.
Live classes, recordings, attendance, breakout groups, people and permissions, shared boards, Google Drive and OneDrive, class lists and webhooks come with an organisation's Bright Board server: choose Connect or Sign in on the home page.
` : `# This edition
Bright Board is running inside Claude, without a Bright Board server. Boards are kept on this device and, when Claude's storage is available, in this page's private storage, which other people who open the page cannot read.
Writing, shapes, text, templates, equations, graphs, the calculator, ruler, protractor and compass, 3D models, simulations, opening files and reading text from pictures all work here on the device.
Choose Save to keep a copy as a file, or a page as PNG or SVG; Claude asks before a file is saved. A copy ends in .brightboard.zip and opens again with Open a file. Versions of a board are listed under Save.
Astra's answers come from Claude and use the person's own Claude plan. Only the scope they choose is sent. Web lookup sends only the words they approve. Anything Astra adds to the board is shown first and can be undone.
The microphone button by the question appears where Claude offers dictation; Claude turns the speech into words and this page never receives the sound.
Live classes, recordings, captions for a class, attendance, breakout groups, people and permissions, Google Drive and OneDrive, class lists and webhooks need the full Bright Board server and are not in this edition.
`;
// Sections about things this edition does not have would only mislead here.
const ELSEWHERE = ['Live sessions', 'Breakout groups', 'Connections to other systems', 'Camera, microphone and screen', 'Attendance', 'Recording', 'Sharing recordings', 'Voice typing and captions', 'Save and open boards', 'Review a session and prepare the next one', 'Astra and privacy'];
const help = manualText.split(/^(?=## )/m).filter((s) => !ELSEWHERE.some((t) => s.startsWith(`## ${t}\n`))).join('');
const NEEDS = 'Searching all saved boards needs the full Bright Board server.';
const MODEL = { state: 'ready', locality: 'claude', where: 'Claude' };
const gone = new Map(); // why Claude cannot be asked for the rest of this visit
const GONE = { not_granted: 'You have not allowed this page to ask Claude. Reload the page to be asked again.', sampling_disabled: 'Claude is not available to pages on this account.', not_declared: 'This page may not ask Claude.', capability_disabled: 'Claude cannot be asked from here.', capability_removed: 'Claude cannot be asked from here.' };
const SAY = { rate_limited: 'Claude has too many requests or your usage limit is reached. Try again later.', refused: 'Claude declined this request.', session_expired: 'Sign in to Claude again, then retry.', prompt_too_large: 'That is too much to send at once. Choose a page or a selection.' };

async function modelStatus() {
  if (DEVICE) return { state: 'off', message: 'On this device Astra’s built-in AI opens tools, solves maths, gives the meaning of school words and makes short summaries and quizzes from your page. Translating and rewriting need a model on your organisation’s server.' };
  if (gone.size) return { state: 'unavailable', message: [...gone.values()][0] };
  return (await soon('sample', 8000)) ? MODEL : { state: 'off', message: 'Claude cannot be asked from this view, so Astra uses its built-in AI: it opens tools, solves maths, gives the meaning of school words and makes short summaries and quizzes from your page.' };
}
async function sampleOnce(input, opts) {
  const sample = await cap('sample');
  try { return await sample(input, opts); } catch (e) {
    if (GONE[e.code]) gone.set(e.code, GONE[e.code]);
    throw Object.assign(new Error(GONE[e.code] || SAY[e.code] || 'Claude could not answer just now.'), { code: e.code, say: true });
  }
}

const ask = createAsk({
  manual: manualPassages(`${HERE}\n${help}`), fail, contextChars: 40_000, maxTokens: 2000, maxPassages: 60, readAll: true,
  // The model has no grammar to hold it to the schema here, so the schema goes in the request; the reply
  // is checked against it either way.
  async chat({ messages, schema }) {
    const t0 = Date.now();
    const rules = `${messages[0].content}\n\nThe JSON must match this JSON Schema exactly:\n${JSON.stringify(schema)}`;
    const r = await sampleOnce([{ role: 'user', content: rules }, { role: 'user', content: messages[1].content }], { cache: false });
    return { text: r.text, locality: 'claude', where: 'Claude', model: null, ms: Date.now() - t0 };
  },
});

async function webStatus() {
  if (DEVICE) return { live: false, reason: 'not_configured', message: 'Astra does not search the web from here. You can open a Google search yourself.' };
  const sample = await soon('sample', 8000);
  const limits = sample && !gone.size ? await sample.limits().catch(() => null) : null;
  return limits?.webSearch ? { live: true, message: 'Claude searches the web for the words you approve. Nothing from your board is sent.' }
    : { live: false, reason: 'not_configured', message: 'Claude cannot search the web from this view. You can still open a Google search yourself.' };
}

export const astra = {
  async status() {
    return {
      model: await modelStatus(), languages: LANGUAGES, manualVersion: 'claude',
      commands: Object.fromEntries(Object.entries(COMMANDS).map(([k, c]) => [k, { label: c.label, needsModel: c.model }])),
      library: { available: false, boards: 0, message: NEEDS }, web: await webStatus(),
    };
  },
  ask: (body) => ask(body, { status: modelStatus, searchLibrary: () => fail(400, 'no_library', NEEDS) }),
  async webPrepare(body) {
    const prompt = clean(body?.prompt, 2000).trim();
    if (!prompt) fail(400, 'no_prompt', 'Type what you want to look up.');
    const { query, removed } = sanitiseQuery(prompt);
    if (!query) fail(400, 'nothing_public', 'Nothing in that request can be searched publicly. Write the question without names, figures or contact details.');
    return { query, removed, openUrl: googleSearchUrl(query), ...await webStatus() };
  },
  async webSearch(body) {
    const query = clean(body?.query, 400).trim();
    const { query: safe, removed } = sanitiseQuery(query);
    if (!query || safe !== query) fail(400, 'query_not_public', `This query still contains ${removed.join(', ') || 'something that cannot be sent'}. Approve the suggested query instead.`, { suggestion: safe });
    const base = { query, openUrl: googleSearchUrl(query), retrievedAt: new Date().toISOString() };
    const st = await webStatus();
    if (!st.live) return { ...base, mode: 'unavailable', answer: `Live lookup was not available. ${st.message}`, sources: [], notes: [] };
    const t0 = Date.now();
    let r;
    try {
      r = await sampleOnce(`Search the web and answer this in ${LANGUAGES[body.language] || 'English'}, in at most 150 words of plain text without headings or lists:\n\n${query}\n\nPut the address of the page each sentence rests on straight after that sentence, in round brackets. Use only pages you found in this search. If you found nothing reliable, say so.`, { webSearch: true, cache: false });
    } catch (e) { return { ...base, mode: 'unavailable', answer: `Live lookup was not available. ${e.message}`, sources: [], notes: [] }; }
    const { answer, sources, lost, cited } = sourcedAnswer(r.text, r.sources, base.retrievedAt);
    const notes = [];
    if (lost) notes.push('A link that was not one of the search results was removed.');
    if (!sources.length) notes.push('The search returned no sources, so this is not shown as a researched answer.');
    else if (!cited.length) notes.push('No sentence of this answer was linked to a source. Check the sources before using it.');
    return { ...base, mode: sources.length ? 'live' : 'unsupported', answer: sources.length ? answer : '', sources, cited, notes, model: { where: 'Claude, with web search', ms: Date.now() - t0 } };
  },
};
