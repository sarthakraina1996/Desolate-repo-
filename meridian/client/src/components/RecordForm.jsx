// Generic create/edit dialog for business records, driven by a field list.
import { useState } from 'react';
import { api } from '../lib/api.js';
import { Button, Field, Modal, useAction } from './ui.jsx';

export const FIELDS = {
  tasks: [
    { key: 'title', label: 'Task', required: true, wide: true },
    { key: 'due_date', label: 'Due', type: 'date' },
    { key: 'priority', label: 'Priority', options: ['High', 'Medium', 'Low'], default: 'Medium' },
    { key: 'status', label: 'Status', options: ['To do', 'In progress', 'Done'], default: 'To do' },
    { key: 'owner', label: 'Owner' },
    { key: 'notes', label: 'Notes', type: 'textarea', wide: true },
  ],
  meetings: [
    { key: 'title', label: 'Meeting', required: true, wide: true },
    { key: 'date', label: 'Date', type: 'date', required: true },
    { key: 'time', label: 'Time', type: 'time' },
    { key: 'attendees', label: 'Attendees', wide: true },
    { key: 'agenda', label: 'Agenda', type: 'textarea', wide: true },
    { key: 'notes', label: 'Notes and outcomes', type: 'textarea', wide: true },
  ],
  initiatives: [
    { key: 'title', label: 'Initiative', required: true, wide: true },
    { key: 'description', label: 'Description', type: 'textarea', wide: true },
    { key: 'owner', label: 'Owner' },
    { key: 'pillar', label: 'Strategic pillar' },
    { key: 'status', label: 'Status', options: ['Not started', 'On track', 'At risk', 'Off track', 'Done'], default: 'Not started' },
    { key: 'priority', label: 'Priority', options: ['High', 'Medium', 'Low'], default: 'Medium' },
    { key: 'start_date', label: 'Start', type: 'date' },
    { key: 'due_date', label: 'Due', type: 'date' },
    { key: 'budget', label: 'Budget', type: 'number' },
    { key: 'spent', label: 'Spent', type: 'number' },
    { key: 'progress', label: 'Progress %', type: 'number', min: 0, max: 100 },
  ],
  objectives: [
    { key: 'title', label: 'Objective', required: true, wide: true },
    { key: 'description', label: 'Why it matters', type: 'textarea', wide: true },
    { key: 'owner', label: 'Owner' },
    { key: 'period', label: 'Period', placeholder: 'e.g. Q4 FY 2026-27' },
    { key: 'status', label: 'Status', options: ['On track', 'At risk', 'Off track', 'Done'], default: 'On track' },
  ],
  key_results: [
    { key: 'title', label: 'Key result', required: true, wide: true },
    { key: 'start_value', label: 'Start', type: 'number' },
    { key: 'current', label: 'Current', type: 'number' },
    { key: 'target', label: 'Target', type: 'number', required: true },
    { key: 'unit', label: 'Unit', placeholder: '%, ₹ Cr, customers…' },
  ],
  risks: [
    { key: 'title', label: 'Risk', required: true, wide: true },
    { key: 'category', label: 'Category', placeholder: 'Market, Financial, People, Technology…' },
    { key: 'owner', label: 'Owner' },
    { key: 'likelihood', label: 'Likelihood (1–5)', options: [1, 2, 3, 4, 5], default: 3, number: true },
    { key: 'impact', label: 'Impact (1–5)', options: [1, 2, 3, 4, 5], default: 3, number: true },
    { key: 'status', label: 'Status', options: ['Open', 'Mitigating', 'Accepted', 'Closed'], default: 'Open' },
    { key: 'review_date', label: 'Review by', type: 'date' },
    { key: 'description', label: 'Description', type: 'textarea', wide: true },
    { key: 'mitigation', label: 'Mitigation plan', type: 'textarea', wide: true },
  ],
  decisions: [
    { key: 'title', label: 'Decision', required: true, wide: true },
    { key: 'date', label: 'Date', type: 'date' },
    { key: 'owner', label: 'Owner' },
    { key: 'status', label: 'Status', options: ['Proposed', 'Decided', 'Reviewed', 'Reversed'], default: 'Decided' },
    { key: 'review_date', label: 'Review on', type: 'date' },
    { key: 'context', label: 'Context', type: 'textarea', wide: true },
    { key: 'decision', label: 'What we decided', type: 'textarea', wide: true },
    { key: 'rationale', label: 'Why', type: 'textarea', wide: true },
    { key: 'alternatives', label: 'Alternatives considered', type: 'textarea', wide: true },
    { key: 'outcome', label: 'Outcome (at review)', type: 'textarea', wide: true },
  ],
  swot: [
    { key: 'kind', label: 'Type', options: [{ value: 'S', label: 'Strength' }, { value: 'W', label: 'Weakness' }, { value: 'O', label: 'Opportunity' }, { value: 'T', label: 'Threat' }], default: 'S' },
    { key: 'text', label: 'Item', type: 'textarea', required: true, wide: true },
  ],
  competitors: [
    { key: 'name', label: 'Competitor', required: true },
    { key: 'website', label: 'Website' },
    { key: 'segment', label: 'Segment', wide: true },
    { key: 'threat', label: 'Threat (1–5)', options: [1, 2, 3, 4, 5], default: 3, number: true },
    { key: 'pricing', label: 'Pricing' },
    { key: 'positioning', label: 'Positioning', type: 'textarea', wide: true },
    { key: 'strengths', label: 'Strengths', type: 'textarea', wide: true },
    { key: 'weaknesses', label: 'Weaknesses', type: 'textarea', wide: true },
    { key: 'recent_moves', label: 'Recent moves', type: 'textarea', wide: true },
  ],
  deals: [
    { key: 'name', label: 'Deal', required: true },
    { key: 'account', label: 'Account' },
    { key: 'value', label: 'Value', type: 'number' },
    { key: 'stage', label: 'Stage', options: ['Lead', 'Qualified', 'Proposal', 'Negotiation', 'Won', 'Lost'], default: 'Lead' },
    { key: 'probability', label: 'Probability %', type: 'number', min: 0, max: 100, hint: 'Leave empty to use the stage default.' },
    { key: 'close_date', label: 'Expected close', type: 'date' },
    { key: 'owner', label: 'Owner' },
    { key: 'source', label: 'Source' },
    { key: 'notes', label: 'Notes', type: 'textarea', wide: true },
  ],
  knowledge: [
    { key: 'title', label: 'Title', required: true, wide: true },
    { key: 'tags', label: 'Tags', wide: true, placeholder: 'comma, separated' },
    { key: 'body', label: 'Note', type: 'textarea', rows: 10, required: true, wide: true },
  ],
  documents: [
    { key: 'title', label: 'Title', required: true, wide: true },
    { key: 'kind', label: 'Type', placeholder: 'Board memo, investor update, plan…' },
    { key: 'body', label: 'Content (Markdown)', type: 'textarea', rows: 16, required: true, wide: true },
  ],
  kpis: [
    { key: 'name', label: 'KPI', required: true, wide: true },
    { key: 'category', label: 'Category' },
    { key: 'unit', label: 'Unit', options: ['number', 'percent', 'currency', 'score'], default: 'number' },
    { key: 'direction', label: 'Better when', options: [{ value: 'up', label: 'Higher' }, { value: 'down', label: 'Lower' }], default: 'up' },
    { key: 'target', label: 'Target', type: 'number' },
    { key: 'description', label: 'Definition', type: 'textarea', wide: true },
  ],
};

const LABELS = { tasks: 'task', meetings: 'meeting', initiatives: 'initiative', objectives: 'objective', key_results: 'key result', risks: 'risk', decisions: 'decision', swot: 'SWOT item', competitors: 'competitor', deals: 'deal', knowledge: 'note', documents: 'document', kpis: 'KPI' };

export function RecordForm({ type, record, extra = {}, onClose, onSaved, title }) {
  const fields = FIELDS[type];
  const [values, setValues] = useState(() => Object.fromEntries(fields.map((f) => [f.key, record?.[f.key] ?? (record ? '' : f.default ?? '')])));
  const [run, busy] = useAction();
  const set = (k, v) => setValues((s) => ({ ...s, [k]: v }));
  const label = LABELS[type];

  const submit = async (e) => {
    e.preventDefault();
    const body = { ...extra };
    for (const f of fields) {
      let v = values[f.key];
      if (v === '' || v == null) v = record ? null : undefined;
      else if (f.type === 'number' || f.number) v = Number(v);
      if (v !== undefined) body[f.key] = v;
    }
    const url = `/records/${type}`;
    const out = await run(() => (record?.id ? api.put(`${url}/${record.id}`, body) : api.post(url, body)), record?.id ? `Saved ${label}.` : `Added ${label}.`);
    if (out) {
      onSaved?.(out);
      onClose();
    }
  };

  return (
    <Modal
      title={title || (record?.id ? `Edit ${label}` : `New ${label}`)}
      onClose={onClose}
      wide={fields.length > 6}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" type="submit" form="record-form" loading={busy}>
            {record?.id ? 'Save' : 'Add'}
          </Button>
        </>
      }
    >
      <form id="record-form" className="form-grid" onSubmit={submit}>
        {fields.map((f) => (
          <Field key={f.key} label={`${f.label}${f.required ? ' *' : ''}`} hint={f.hint} wide={f.wide}>
            {f.options ? (
              <select value={values[f.key]} onChange={(e) => set(f.key, e.target.value)}>
                {f.options.map((o) => {
                  const v = typeof o === 'object' ? o.value : o;
                  return (
                    <option key={v} value={v}>
                      {typeof o === 'object' ? o.label : o}
                    </option>
                  );
                })}
              </select>
            ) : f.type === 'textarea' ? (
              <textarea rows={f.rows || 3} value={values[f.key] ?? ''} required={f.required} onChange={(e) => set(f.key, e.target.value)} placeholder={f.placeholder} />
            ) : (
              <input
                type={f.type || 'text'}
                value={values[f.key] ?? ''}
                required={f.required}
                min={f.min}
                max={f.max}
                step={f.type === 'number' ? 'any' : undefined}
                placeholder={f.placeholder}
                onChange={(e) => set(f.key, e.target.value)}
              />
            )}
          </Field>
        ))}
      </form>
    </Modal>
  );
}
