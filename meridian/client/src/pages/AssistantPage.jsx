import { useSearchParams } from 'react-router-dom';
import Assistant from '../components/Assistant.jsx';
import { notifyDataChanged } from '../lib/hooks.js';

export default function AssistantPage() {
  const [params] = useSearchParams();
  const q = params.get('q');
  return (
    <div className="assistant-page">
      <Assistant key={q || 'blank'} initialPrompt={q} onDataChanged={notifyDataChanged} />
    </div>
  );
}
