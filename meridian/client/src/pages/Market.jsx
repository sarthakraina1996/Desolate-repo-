import { Link } from 'react-router-dom';
import { Globe, Plus, Sparkles } from 'lucide-react';
import { useAuth, canWrite } from '../lib/auth.js';
import { shortDate } from '../lib/format.js';
import { useCrud } from '../components/useCrud.jsx';
import { Button, Card, Empty, Loading, PageHeader, Status } from '../components/ui.jsx';

const THREAT = { 5: 'Critical', 4: 'High', 3: 'Medium', 2: 'Low', 1: 'Minimal' };
const THREAT_TONE = { 5: 'critical', 4: 'serious', 3: 'warning', 2: 'neutral', 1: 'neutral' };

export default function Market() {
  const { user, ai } = useAuth();
  const write = canWrite(user);
  const crud = useCrud('competitors');
  const ask = (q) => `/assistant?q=${encodeURIComponent(q)}`;
  return (
    <>
      <PageHeader
        title="Market & competitors"
        subtitle="Who you compete with, how they position and what they are doing next."
        actions={
          <>
            <Link className="btn" to={ask('Analyse our competitive position using Porter’s five forces and our competitor list. What should we do differently?')}>
              <Sparkles size={15} /> <span>Five forces analysis</span>
            </Link>
            {write && (
              <Button variant="primary" icon={Plus} onClick={() => crud.open()}>
                Add competitor
              </Button>
            )}
          </>
        }
      />
      {crud.loading && !crud.data ? (
        <Loading />
      ) : crud.data?.length === 0 ? (
        <Empty icon={Globe} title="No competitors tracked yet" action={write && <Button onClick={() => crud.open()}>Add the first</Button>}>
          Track 3–7 competitors. The assistant {ai ? 'can research them on the web and ' : ''}uses this list in strategy answers.
        </Empty>
      ) : (
        <div className="competitors">
          {crud.data.map((c) => (
            <Card
              key={c.id}
              title={c.name}
              subtitle={c.segment}
              actions={<Status value={`${THREAT[c.threat] || 'Unrated'} threat`} tone={THREAT_TONE[c.threat] || 'neutral'} />}
            >
              <dl className="dl">
                {c.positioning && (
                  <>
                    <dt>Positioning</dt>
                    <dd>{c.positioning}</dd>
                  </>
                )}
                {c.pricing && (
                  <>
                    <dt>Pricing</dt>
                    <dd>{c.pricing}</dd>
                  </>
                )}
                {c.strengths && (
                  <>
                    <dt>Strengths</dt>
                    <dd>{c.strengths}</dd>
                  </>
                )}
                {c.weaknesses && (
                  <>
                    <dt>Weaknesses</dt>
                    <dd>{c.weaknesses}</dd>
                  </>
                )}
                {c.recent_moves && (
                  <>
                    <dt>Recent moves</dt>
                    <dd>{c.recent_moves}</dd>
                  </>
                )}
              </dl>
              <div className="row-between top-gap small">
                <span className="muted">
                  {c.website}
                  {c.updated_at ? ` · updated ${shortDate(c.updated_at.slice(0, 10))}` : ''}
                </span>
                <span className="row gap">
                  <Link className="link" to={ask(`How should we compete against ${c.name}? ${ai ? 'Check the web for their latest moves first. ' : ''}Give me a battlecard for our sales team.`)}>
                    Battlecard
                  </Link>
                  {write && (
                    <>
                      <button className="link" onClick={() => crud.open(c)}>
                        Edit
                      </button>
                      <button className="link danger" onClick={() => crud.remove(c, c.name)}>
                        Delete
                      </button>
                    </>
                  )}
                </span>
              </div>
            </Card>
          ))}
        </div>
      )}
      {crud.form}
    </>
  );
}
