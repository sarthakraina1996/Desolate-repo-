// The Astra tool registry: every board change Astra can propose, with the JSON schema the server
// checks it against. Tools carry no coordinates: the board places what Astra proposes in free
// space on the visible page, after the person previews it, as one change that Undo removes.
// Nothing here sends, records, broadcasts, deletes, grants access or uploads: those actions are not
// offered to the model at all, and stay with people.
const PANE = { type: 'string', minLength: 1, maxLength: 64 };
const CITES = { type: 'array', maxItems: 8, items: { type: 'string', maxLength: 4 } };

export const TOOLS = {
  insert_text: {
    label: 'Add text to the board', noun: 'text card',
    summary: 'Writes a short text card (an explanation, summary, translation or worked steps) on a whiteboard page.',
    targets: ['board'],
    schema: {
      type: 'object', additionalProperties: false, required: ['tool', 'pane', 'text'],
      properties: { tool: { const: 'insert_text' }, pane: PANE, text: { type: 'string', minLength: 1, maxLength: 1500 }, citations: CITES },
    },
  },
  insert_source_card: {
    label: 'Add a source card', noun: 'source card',
    summary: 'Places a card quoting one cited source (its words, title and where it comes from) on a whiteboard page.',
    targets: ['board'],
    schema: {
      type: 'object', additionalProperties: false, required: ['tool', 'pane', 'source_id', 'include_title'],
      properties: { tool: { const: 'insert_source_card' }, pane: PANE, source_id: { type: 'string', maxLength: 4 }, include_title: { type: 'boolean' } },
    },
  },
  show_file_page: {
    label: 'Show a file page', noun: 'page turn',
    summary: 'Turns a PDF, document or slides pane to a page (counted from 1).',
    targets: ['pdf', 'document', 'slides'],
    schema: {
      type: 'object', additionalProperties: false, required: ['tool', 'pane', 'page'],
      properties: { tool: { const: 'show_file_page' }, pane: PANE, page: { type: 'integer', minimum: 1, maximum: 100000 } },
    },
  },
  create_quiz: {
    label: 'Create a quiz page', noun: 'quiz page',
    summary: 'Adds a new whiteboard page with multiple-choice questions. The answer key stays with the teacher in the Astra panel and is not written on the page.',
    targets: ['board'],
    schema: {
      type: 'object', additionalProperties: false, required: ['tool', 'pane', 'title', 'questions'],
      properties: {
        tool: { const: 'create_quiz' }, pane: PANE, title: { type: 'string', minLength: 1, maxLength: 120 },
        questions: {
          type: 'array', minItems: 1, maxItems: 8,
          items: {
            type: 'object', additionalProperties: false, required: ['question', 'options', 'answer'],
            properties: {
              question: { type: 'string', minLength: 1, maxLength: 300 },
              options: { type: 'array', minItems: 2, maxItems: 4, items: { type: 'string', minLength: 1, maxLength: 120 } },
              answer: { type: 'integer', minimum: 0, maximum: 3 },
            },
          },
        },
      },
    },
  },
  draw_diagram: {
    label: 'Draw a diagram', noun: 'diagram',
    summary: 'Draws an editable flow chart or mind map (boxes, labels and arrows) on a new whiteboard page.',
    targets: ['board'],
    schema: {
      type: 'object', additionalProperties: false, required: ['tool', 'pane', 'title', 'layout', 'nodes', 'edges'],
      properties: {
        tool: { const: 'draw_diagram' }, pane: PANE, title: { type: 'string', minLength: 1, maxLength: 120 },
        layout: { enum: ['flow', 'mindmap'] },
        nodes: { type: 'array', minItems: 2, maxItems: 10, items: { type: 'object', additionalProperties: false, required: ['id', 'label'], properties: { id: { type: 'string', minLength: 1, maxLength: 4 }, label: { type: 'string', minLength: 1, maxLength: 60 } } } },
        edges: { type: 'array', maxItems: 16, items: { type: 'object', additionalProperties: false, required: ['from', 'to'], properties: { from: { type: 'string', maxLength: 4 }, to: { type: 'string', maxLength: 4 } } } },
      },
    },
  },
};

// What each command asks the model for, and which tools it may propose.
export const COMMANDS = {
  ask: { label: 'Ask', model: true, tools: ['insert_text', 'insert_source_card', 'show_file_page'], task: 'Answer the question using the sources.' },
  explain: { label: 'Explain', model: true, tools: ['insert_text'], task: 'Explain the content in the sources clearly, step by step, for the stated audience.' },
  summarise: { label: 'Summarise', model: true, whole: true, tools: ['insert_text'], task: 'Summarise the sources in a few short points.' },
  simplify: { label: 'Simplify', model: true, whole: true, tools: ['insert_text'], task: 'Rewrite the content of the sources in simpler words, keeping every fact, name, number and formula unchanged.' },
  translate: { label: 'Translate', model: true, whole: true, tools: ['insert_text'], task: 'Translate the content of the sources. Keep names, numbers, units, formulas and technical terms exactly as written.' },
  quiz: { label: 'Create quiz', model: true, whole: true, tools: ['create_quiz'], required: 'create_quiz', task: 'Write multiple-choice questions that check understanding of the sources. Every question must be answerable from the sources.' },
  diagram: { label: 'Draw diagram', model: true, whole: true, tools: ['draw_diagram'], required: 'draw_diagram', task: 'Turn the content of the sources into a small diagram (a flow for steps, a mind map for ideas).' },
  search: { label: 'Find in sources', model: false, tools: [], task: 'Find passages in the sources.' },
};

export const LANGUAGES = { en: 'English', hi: 'Hindi (Devanagari script)', hinglish: 'Hinglish (Hindi in Latin script, mixed with English as people speak it)' };

// The JSON schema for one reply, narrowed to this request: only the citation IDs that were
// retrieved and only the panes that exist can be named, so a grammar-constrained model cannot
// produce anything else, and the server checks the same schema again afterwards.
export function replySchema(command, { citationIds, panes }) {
  const cmd = COMMANDS[command];
  const cite = citationIds.length ? { type: 'array', maxItems: Math.min(8, citationIds.length), items: { enum: citationIds } } : { type: 'array', maxItems: 0 };
  const alts = [];
  for (const name of cmd.tools) {
    const t = TOOLS[name];
    const targets = panes.filter((p) => t.targets.includes(p.type)).map((p) => p.id);
    if (!targets.length) continue;
    if (name === 'insert_source_card' && !citationIds.length) continue;
    const s = structuredClone(t.schema);
    s.properties.pane = { enum: targets };
    if (s.properties.citations) s.properties.citations = cite;
    if (s.properties.source_id) s.properties.source_id = { enum: citationIds };
    alts.push(s);
  }
  return {
    type: 'object', additionalProperties: false, required: ['answer', 'citations', 'actions'],
    properties: {
      answer: { type: 'string', maxLength: 3000 },
      citations: cite,
      actions: alts.length ? { type: 'array', maxItems: cmd.required ? 1 : 2, items: alts.length === 1 ? alts[0] : { oneOf: alts } } : { type: 'array', maxItems: 0 },
    },
  };
}

// A plain-language description of the registry, indexed into the product manual so Astra can
// explain what it can and cannot do.
export function registryManual() {
  const lines = ['# What Astra can do', '', 'Astra answers from the content you choose (the scope) and cites it. It can propose these changes, which you preview before they are added and can undo:', ''];
  for (const t of Object.values(TOOLS)) lines.push(`- ${t.label}: ${t.summary}`);
  lines.push('', 'Commands: ' + Object.values(COMMANDS).map((c) => c.label).join(', ') + '.', '',
    'Astra never sends messages, starts or stops recordings, broadcasts, deletes, grants access or uploads files. People do those things themselves.');
  return lines.join('\n');
}
