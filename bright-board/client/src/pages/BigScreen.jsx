import { Icon, BRTile } from '../ui/icons.jsx';
import { useRouter } from '../ui/common.jsx';
import { can } from '@shared/roles.js';

// Shown on a phone in place of the board.
export default function BigScreen({ me, onSignOut }) {
  const { go } = useRouter();
  return (
    <main className="state big-screen" data-testid="big-screen-only">
      <BRTile size={64} />
      <h1 className="h2">Use a tablet or a larger screen</h1>
      <p className="muted" style={{ maxWidth: '24rem' }}>Bright Board is made for tablets, laptops and classroom panels, where there is room to write. Your boards are safe and open there.</p>
      {me && <div className="stack" style={{ gap: '0.75rem', width: 'min(20rem, 100%)' }}>
        <button className="btn primary lg block" onClick={() => go('/live')}><Icon name="studio" />Join a live class</button>
        {can(me.user, 'members.manage') && <button className="btn lg block" onClick={() => go('/admin')}><Icon name="shield" />Admin</button>}
        <button className="btn lg block" onClick={onSignOut}>Sign out</button>
      </div>}
    </main>
  );
}
