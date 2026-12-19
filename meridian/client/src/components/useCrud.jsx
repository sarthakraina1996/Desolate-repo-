import { useState } from 'react';
import { api } from '../lib/api.js';
import { useApi, notifyDataChanged } from '../lib/hooks.js';
import { RecordForm } from './RecordForm.jsx';
import { useAction } from './ui.jsx';

// List + create/edit/delete plumbing for one record type.
export function useCrud(type, query = '') {
  const list = useApi(`/records/${type}${query}`);
  const [editing, setEditing] = useState(null);
  const [run] = useAction();
  const open = (record = {}, extra = {}, formType = type, title) => setEditing({ record, extra, formType, title });
  const remove = async (record, label = record.title || record.name || 'this item', t = type) => {
    if (!confirm(`Delete ${label}?`)) return;
    if (await run(() => api.del(`/records/${t}/${record.id}`), 'Deleted.')) notifyDataChanged();
  };
  const form = editing && (
    <RecordForm
      type={editing.formType}
      record={editing.record?.id ? editing.record : null}
      extra={editing.extra}
      title={editing.title}
      onClose={() => setEditing(null)}
      onSaved={() => notifyDataChanged()}
    />
  );
  return { ...list, open, remove, form };
}
