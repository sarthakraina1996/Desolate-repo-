// The built-in AI in the panel: loads the small trained model (shared/brain) the first time something is typed,
// says what was asked for, and answers what it can on its own: sums, tables, school words and elements.
// All of it runs on this device; nothing typed here is sent or kept.
import { layerOf } from '@shared/board-model.js';

let ready = null;
export const loadBrain = () => (ready ||= Promise.all([import('@shared/brain/brain.js'), import('@shared/brain/model.js'), import('@shared/brain/plan.js')])
  .then(([b, m, p]) => { const understand = b.makeBrain(m.default); return (text) => p.planFor(text, understand); }).catch((e) => { ready = null; throw e; }));

const card = (board, activePane, text) => {
  const pane = activePane?.type === 'board' ? activePane : board.panes.find((p) => p.type === 'board');
  return pane && layerOf(pane, pane.page) ? [{ tool: 'insert_text', pane: pane.id, text }] : [];
};
// An answer in the same form as Astra's others, so that it is shown, previewed and undone the same way.
const told = (answer, extra = {}) => ({ mode: 'own', answer, cited: [], sources: [], actions: [], notes: [], ...extra });

export async function workOut(d, { board, activePane }) {
  if (d.table) {
    const text = Array.from({ length: 10 }, (_, i) => `${d.table} × ${i + 1} = ${d.table * (i + 1)}`).join('\n');
    return told(text, { actions: card(board, activePane, text) });
  }
  const [{ ensureMaths, mathsEngine }] = await Promise.all([import('../maths/render.js')]);
  await ensureMaths();
  const r = mathsEngine().calculate(d.sum), text = r.text.replace(/\*/g, '×').replace(/sqrt\(([\d.]+)\)/g, '√$1');
  return told(text, { actions: card(board, activePane, text) });
}
export async function meaning(d, ctx) {
  if (d.element) {
    const e = d.element, text = `${e.name}: symbol ${e.symbol}, atomic number ${e.z}, atomic mass ${e.mass}.`;
    return told(text, { actions: card(ctx.board, ctx.activePane, text), more: [{ kind: 'sim', d: { sim: 'elements' }, label: 'Open the periodic table' }] });
  }
  const { meaningOf } = await import('@shared/brain/glossary.js'), g = meaningOf(d.topic || '');
  if (!g) return null;
  const { KINDS } = await import('@shared/brain/plan.js'), text = `${g.word} (${g.hindi})\n${g.meaning}`;
  return told(text, { actions: card(ctx.board, ctx.activePane, text), notes: [], from: 'From Bright Board’s own word list. Check it against your textbook.',
    more: [...(g.sim ? [{ kind: 'sim', d: { sim: g.sim }, label: KINDS.sim.label({ sim: g.sim }) }] : []), { kind: 'google', d: { words: g.word }, label: 'Look on Google' }] });
}
export const TALK = {
  hello: 'Hello! Tell me what you need, for example “start a 5 minute timer” or “what is osmosis”.',
  about: 'I am Astra, the assistant in Bright Board. I can open any tool, start a timer, make groups, show an experiment, work out sums and equations, tell you what a school word means, find words on your page, and make a summary or a quiz from it. You can write in English, Hindi or Hinglish. I open the screens for recording, live classes and homework, but you press Start or Send yourself.',
  none: 'That is not something I can do in Bright Board. I can open its tools, work out maths, explain school words, and make a summary or a quiz from your page.',
};
