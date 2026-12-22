// Ready-made pages for lessons and meetings. Each one is built from ordinary board objects, so
// everything can be moved, rewritten, voted on or deleted. The words are prompts to fill in,
// never invented results.
import { uid } from './board-model.js';
import { fitCard, route, ZONE_HEAD } from './cards.js';

const zone = (x, y, w, h, title, tint = 'grey', flow = false) => ({ id: uid('z'), type: 'zone', x, y, w, h, title, tint, flow });
const card = (x, y, w, text, o = {}) => fitCard({ id: uid('c'), type: 'card', kind: 'note', x, y, w, h: 0, text, tint: 'white', size: 18, ...o }, o.h || 56);
const node = (x, y, w, text, o = {}) => card(x, y, w, text, { kind: 'node', h: 64, tint: 'blue', ...o });
const link = (a, b, o = {}) => route({ id: uid('l'), type: 'link', from: a.id, to: b.id, side: 'v', x1: 0, y1: 0, x2: 0, y2: 0, color: '#8FA3CC', width: 2.5, arrow: false, ...o }, a, b);
const text = (x, y, t, size = 40, o = {}) => ({ id: uid('t'), type: 'text', x, y, text: t, size, color: '#223F86', font: 'sans', ...o });
const shape = (s, color = '#223F86', width = 3) => ({ id: uid('sh'), type: 'shape', shape: s, color, width });
const line = (x1, y1, x2, y2, c, w, kind = 'line') => shape({ kind, x1, y1, x2, y2, ...(kind === 'arrow' ? { head: 'end' } : {}) }, c, w);
const X = 60, Y = 60, TOP = 130;

// Columns that restack themselves, each with starter cards.
function columns(title, cols, { w = 270, h = 470, kind = 'note' } = {}) {
  const out = [text(X, Y + 34, title)];
  cols.forEach(([name, tint, cards], i) => {
    const x = X + i * (w + 18);
    out.push(zone(x, TOP, w, h, name, tint, true));
    let y = TOP + ZONE_HEAD + 12;
    for (const c of cards || []) { const o = card(x + 12, y, w - 24, c, { kind }); out.push(o); y += o.h + 12; }
  });
  return out;
}
// A block of zones, each with a prompt.
function grid(title, cells, cols, { w = 440, h = 260 } = {}) {
  const out = [text(X, Y + 34, title)];
  cells.forEach(([name, tint, prompt], i) => {
    const x = X + (i % cols) * (w + 18), y = TOP + Math.floor(i / cols) * (h + 18);
    out.push(zone(x, y, w, h, name, tint));
    if (prompt) out.push(card(x + 14, y + ZONE_HEAD + 8, Math.min(280, w - 28), prompt, { tint: 'white', size: 16 }));
  });
  return out;
}
function tree(title, root, kids, { gap = 24, w = 200 } = {}) {
  const leaves = kids.reduce((n, k) => n + Math.max(1, k[1].length), 0);
  const total = leaves * w + (leaves - 1) * gap;
  const top = node(X + total / 2 - 120, TOP, 240, root, { tint: 'navy' });
  const out = [text(X, Y + 34, title), top];
  let at = X;
  for (const [name, below] of kids) {
    const n = Math.max(1, below.length), span = n * w + (n - 1) * gap;
    const k = node(at + span / 2 - w / 2, TOP + 150, w, name);
    out.push(k, link(top, k, { tree: true }));
    below.forEach((b, i) => { const c = node(at + i * (w + gap), TOP + 300, w, b, { tint: 'white' }); out.push(c, link(k, c, { tree: true })); });
    at += span + gap;
  }
  return out;
}
function agenda(title, items) {
  const out = [text(X, Y + 34, title)];
  let y = TOP;
  for (const [mins, what, how] of items) {
    const a = card(X + 130, y, 420, what, { size: 20 });
    out.push(node(X, y + (a.h - 52) / 2, 110, mins, { h: 52, size: 17, tint: 'navy' }), a, card(X + 568, y, 340, how, { tint: 'yellow', size: 16, h: a.h }));
    y += Math.max(a.h, out[out.length - 1].h) + 16;
  }
  return out;
}

export const TEMPLATES = [
  // ---------- corporate ----------
  { id: 'kanban', name: 'Kanban', group: 'corporate', about: 'Four columns that restack as you move cards. Give cards an owner and a due date.',
    build: () => columns('Kanban', [['To do', 'grey', ['Write a task', 'One card for each task']], ['Doing', 'blue', ['Keep this column short']], ['Review', 'yellow', []], ['Done', 'green', []]], { kind: 'task' }) },
  { id: 'swot', name: 'SWOT', group: 'corporate', about: 'Strengths, weaknesses, opportunities and threats.',
    build: () => grid('SWOT', [['Strengths', 'green', 'What do we do better than others?'], ['Weaknesses', 'red', 'Where do we lose time or customers?'], ['Opportunities', 'blue', 'What is changing in our favour?'], ['Threats', 'yellow', 'What could stop us?']], 2) },
  { id: 'timeline', name: 'Timeline', group: 'corporate', about: 'Milestones along a line, above and below.',
    build: () => {
      const y = 380, out = [text(X, Y + 34, 'Timeline'), line(X, y, X + 1060, y, '#223F86', 5, 'arrow')];
      ['Start', 'First milestone', 'Review', 'Second milestone', 'Finish'].forEach((t, i) => {
        const cx = X + 100 + i * 205, c = card(cx - 92, i % 2 ? y + 70 : 0, 184, t, { kind: 'task', tint: i % 2 ? 'blue' : 'white' });
        if (!(i % 2)) c.y = y - 70 - c.h;
        out.push(line(cx, y, cx, i % 2 ? c.y : c.y + c.h, '#8FA3CC', 2.5), shape({ kind: 'ellipse', cx, cy: y, rx: 9, ry: 9, rotation: 0 }, '#C92026', 6), c);
      });
      return out;
    } },
  { id: 'agenda', name: 'Meeting agenda', group: 'corporate', about: 'Timed items with who leads and what you need from each.',
    build: () => agenda('Agenda', [['5 min', 'Welcome and purpose', 'Outcome we need today'], ['10 min', 'Open actions from last time', 'Owner of each action'], ['25 min', 'Main topic', 'Decision needed? Who decides?'], ['15 min', 'Second topic', 'Led by'], ['5 min', 'Actions, owners and dates', 'Next meeting']]) },
  { id: 'actions', name: 'Decisions and actions', group: 'corporate', about: 'Record what was decided and who does what by when.',
    build: () => columns('Decisions and actions', [['Decisions', 'navy', ['We decided to…']], ['Actions', 'blue', ['Task, owner and due date']], ['Parked for later', 'grey', []]], { w: 340, kind: 'task' }) },
  { id: 'mindmap', name: 'Mind map', group: 'both', about: 'Branches from one idea. Lines follow the boxes.',
    build: () => {
      const m = node(X + 420, 330, 240, 'Main idea', { tint: 'navy', size: 24, h: 84 }), out = [m];
      [[X, 130, 'First branch', 'green'], [X, 350, 'Second branch', 'yellow'], [X, 570, 'Third branch', 'violet'], [X + 850, 130, 'Fourth branch', 'blue'], [X + 850, 350, 'Fifth branch', 'red'], [X + 850, 570, 'Sixth branch', 'grey']].forEach(([x, y, t, tint]) => { const n = node(x, y, 220, t, { tint }); out.push(n, link(m, n)); });
      return out;
    } },
  { id: 'brainstorm', name: 'Brainstorm', group: 'both', about: 'Collect notes, group them, then vote.',
    build: () => {
      const out = [text(X, Y + 34, 'How might we…?')];
      const tints = ['yellow', 'blue', 'green', 'violet', 'red'];
      for (let i = 0; i < 10; i++) out.push(card(X + (i % 5) * 216, TOP + Math.floor(i / 5) * 176, 198, i ? 'Idea' : 'Write one idea on each note', { tint: tints[i % 5], h: 156 }));
      return out;
    } },
  { id: 'orgchart', name: 'Org chart', group: 'corporate', about: 'Teams and who they report to.',
    build: () => tree('Organisation', 'Head\nName', [['Team lead\nName', ['Name\nRole', 'Name\nRole']], ['Team lead\nName', ['Name\nRole', 'Name\nRole']], ['Team lead\nName', ['Name\nRole']]], { w: 190 }) },
  { id: 'process', name: 'Process map', group: 'both', about: 'Steps in order with a decision.',
    build: () => {
      const s = ['Start', 'First step', 'Check'].map((t, i) => node(X + i * 270, 260, 200, t, { tint: i ? 'white' : 'navy' }));
      const yes = node(X + 810, 160, 200, 'Yes: next step', { tint: 'green' }), no = node(X + 810, 360, 200, 'No: fix it', { tint: 'red' }), end = node(X + 1080, 160, 160, 'Finish', { tint: 'navy' });
      const a = { arrow: true };
      return [text(X, Y + 34, 'Process'), ...s, yes, no, end, link(s[0], s[1], a), link(s[1], s[2], a), link(s[2], yes, a), link(s[2], no, a), link(yes, end, a)];
    } },
  { id: 'retro', name: 'Retrospective', group: 'corporate', about: 'What went well, what did not, what to try.',
    build: () => columns('Retrospective', [['Went well', 'green', ['Keep doing…']], ['Did not go well', 'red', ['It slowed us when…']], ['Try next', 'blue', ['Next time we…']], ['Thank you', 'yellow', []]]) },
  { id: 'matrix', name: 'Effort and impact', group: 'corporate', about: 'Place ideas on two axes to choose what to do first.',
    build: () => [...grid('Effort and impact', [['Do first: high impact, low effort', 'green', 'Place an idea here'], ['Plan: high impact, high effort', 'blue'], ['Fill in: low impact, low effort', 'grey'], ['Skip: low impact, high effort', 'red']], 2), line(X, 700, X + 898, 700, '#182742', 3, 'arrow'), text(X + 380, 736, 'More effort', 22, { color: '#182742' })] },
  { id: 'raci', name: 'Who does what (RACI)', group: 'corporate', about: 'Responsible, accountable, consulted, informed.',
    build: () => columns('Who does what', [['Responsible: does it', 'blue', ['Name']], ['Accountable: signs it off', 'red', ['One name only']], ['Consulted: gives advice', 'yellow', ['Name']], ['Informed: is told', 'grey', ['Name']]]) },
  { id: 'retail', name: 'Retail launch review', group: 'corporate', about: 'Readiness for a store or product launch.',
    build: () => columns('Retail launch review', [['Stock', 'blue', ['Units in store by launch day', 'Sizes or colours at risk']], ['Store and display', 'yellow', ['Window and shelf plan agreed', 'Price tags and tills tested']], ['People', 'green', ['Staff trained on the product', 'Rota for launch week']], ['Risks', 'red', ['What could delay us?']]], { kind: 'task' }) },
  { id: 'training', name: 'Training plan', group: 'corporate', about: 'Skills, sessions, practice and sign-off.',
    build: () => columns('Training plan', [['Skills needed', 'grey', ['After this, people can…']], ['Sessions', 'blue', ['Session 1: topic, date']], ['Practice', 'yellow', ['Task to try at work']], ['Completed', 'green', ['Record who passed and how']]], { kind: 'task' }) },
  { id: 'sales', name: 'Sales pipeline', group: 'corporate', about: 'Accounts by stage with next steps.',
    build: () => columns('Sales pipeline', [['Lead', 'grey', ['Account, contact, next step']], ['Meeting held', 'blue', []], ['Proposal sent', 'yellow', []], ['Won', 'green', []], ['Lost: why?', 'red', []]], { w: 230, kind: 'task' }) },
  // ---------- education ----------
  { id: 'lesson', name: 'Lesson plan', group: 'education', about: 'Starter, teaching, practice and a check.',
    build: () => agenda('Lesson plan', [['5 min', 'Starter: recall last lesson', 'Question to ask'], ['15 min', 'New idea with a worked example', 'Pages, model or simulation'], ['15 min', 'Practice in pairs', 'Task and support'], ['5 min', 'Exit question', 'What shows they understood?']]) },
  { id: 'kwl', name: 'Know, want, learned', group: 'education', about: 'Start with what students know; finish with what they learned.',
    build: () => columns('Topic', [['What we know', 'green', ['Add a fact']], ['What we want to know', 'yellow', ['Add a question']], ['What we learned', 'blue', []]], { w: 340 }) },
  { id: 'cornell', name: 'Cornell notes', group: 'education', about: 'Notes, cue questions and a summary.',
    build: () => [text(X, Y + 34, 'Topic and date'), zone(X, TOP, 280, 420, 'Questions and key words', 'yellow'), zone(X + 298, TOP, 700, 420, 'Notes', 'white'), zone(X, TOP + 438, 998, 150, 'Summary in your own words', 'blue')] },
  { id: 'venn', name: 'Compare (Venn)', group: 'education', about: 'What is different and what is shared.',
    build: () => [text(X, Y + 34, 'Compare'), shape({ kind: 'ellipse', cx: 380, cy: 380, rx: 290, ry: 230, rotation: 0 }, '#223F86', 4), shape({ kind: 'ellipse', cx: 720, cy: 380, rx: 290, ry: 230, rotation: 0 }, '#C92026', 4),
      text(170, 230, 'First', 28), text(840, 230, 'Second', 28, { color: '#C92026' }), text(505, 215, 'Both', 28, { color: '#182742' }), card(130, 330, 200, 'Only the first'), card(470, 330, 160, 'Shared', { tint: 'yellow' }), card(770, 330, 200, 'Only the second')] },
  { id: 'story', name: 'Story map', group: 'education', about: 'Setting, problem, events and ending.',
    build: () => { const n = ['Setting and characters', 'Problem', 'Event 1', 'Event 2', 'Ending'].map((t, i) => node(X + i * 230, [420, 330, 240, 330, 420][i], 190, t, { tint: ['green', 'red', 'yellow', 'yellow', 'blue'][i] })); return [text(X, Y + 34, 'Story map'), ...n, ...n.slice(1).map((b, i) => link(n[i], b, { arrow: true }))]; } },
  { id: 'lab', name: 'Lab report', group: 'education', about: 'Aim, method, results and conclusion.',
    build: () => grid('Experiment', [['Aim', 'blue', 'What are we testing?'], ['Prediction', 'yellow', 'I think… because…'], ['Method', 'white', 'Steps and safety'], ['Results', 'white', 'Table or drawing'], ['Conclusion', 'green', 'What the results show'], ['Mistakes and next time', 'red', 'What would you change?']], 3, { w: 330 }) },
  { id: 'optics', name: 'Convex lens (Class 10)', group: 'education', about: 'Object beyond 2F with its two rays and image, drawn to scale.',
    build: () => {
      // f = 120, object at u = 300: v = 1/(1/120 − 1/300) = 200, magnification −200/300 = −2/3.
      const L = 520, a = 380, f = 120, u = 300, v = 200, h = 105, hi = (h * v) / u;
      const ink = '#182742', red = '#C92026', blue = '#223F86';
      const at = (x, y, t, s = 22, c = ink) => text(x, y, t, s, { color: c });
      return [text(X, Y + 34, 'Image formed by a convex lens'), line(X, a, 1000, a, ink, 2), shape({ kind: 'ellipse', cx: L, cy: a, rx: 16, ry: 170, rotation: 0 }, blue, 3),
        line(L - u, a, L - u, a - h, blue, 5, 'arrow'), line(L + v, a, L + v, a + hi, red, 5, 'arrow'),
        // Parallel to the axis, then through F2; and straight through the centre.
        line(L - u, a - h, L, a - h, '#E08A00', 2.5), line(L, a - h, L + v, a + hi, '#E08A00', 2.5, 'arrow'), line(L - u, a - h, L + v, a + hi, '#11786F', 2.5, 'arrow'),
        ...[[-2 * f, '2F₁'], [-f, 'F₁'], [f, 'F₂'], [2 * f, '2F₂']].flatMap(([d, t]) => [shape({ kind: 'ellipse', cx: L + d, cy: a, rx: 4, ry: 4, rotation: 0 }, ink, 4), at(L + d - 12, a + 32, t)]),
        at(L - u - 34, a - h - 14, 'Object', 22, blue), at(L + v + 16, a + hi + 8, 'Image: real, inverted, smaller', 22, red),
        card(X, 590, 420, 'The object is beyond 2F₁. Where is the image?', { tint: 'yellow' }), card(X + 440, 590, 420, 'Move the object to 2F₁. What changes?', { tint: 'blue' })];
    } },
  { id: 'week', name: 'Weekly timetable', group: 'education', about: 'Five days, ready to fill.',
    build: () => columns('This week', ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'].map((d, i) => [d, ['blue', 'green', 'yellow', 'violet', 'grey'][i], ['Period 1', 'Period 2']]), { w: 210 }) },
];
export const templateById = (id) => TEMPLATES.find((t) => t.id === id);
