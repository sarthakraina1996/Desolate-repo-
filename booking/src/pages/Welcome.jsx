// The splash screen: a peek at the arena and two ways in.

import { useState } from 'react';
import { Icon, Sheet, render } from '../components/common.jsx';
import { saveProfile } from '../lib/store.js';

export default function Welcome({ onDone }) {
  const [login, setLogin] = useState(false);
  const [name, setName] = useState('');
  const start = (n) => {
    saveProfile({ welcomed: true, ...(n ? { name: n } : {}) });
    onDone();
  };
  return (
    <div className="welcome">
      <div className="welcome-art">
        <div className="phone-card" style={{ backgroundImage: `url(${render('overview-concert')})` }}>
          <span className="float f1">🎤</span>
          <span className="float f2">🎟️</span>
          <span className="float f3">⚽</span>
          <span className="float f4">🏏</span>
          <span className="float f5">✨</span>
        </div>
      </div>
      <div className="welcome-copy">
        <span className="brand-mark big">
          <Icon name="ticket" size={26} stroke={2.4} />
        </span>
        <h1>
          Discover &amp; Book
          <br />
          <span className="grad">Amazing Events</span>
        </h1>
        <p className="muted">
          Concerts, cricket, football, comedy and more at the BrainADZ Arena. Pick your seat in 3D
          and see the view before you buy.
        </p>
        <button className="btn primary big full" onClick={() => start()}>
          Get Started
        </button>
        <button className="btn outline big full" onClick={() => setLogin(true)}>
          Log In
        </button>
        <span className="muted tiny">A demo app: nothing is charged and nothing leaves your browser.</span>
      </div>
      {login && (
        <Sheet onClose={() => setLogin(false)} label="Log in">
          <h2>Welcome back 👋</h2>
          <p className="muted small">This is a demo, so there is no password. What should we call you?</p>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              start(name.trim());
            }}
          >
            <label className="field">
              First name
              <input value={name} onChange={(e) => setName(e.target.value)} autoFocus maxLength={24} />
            </label>
            <button className="btn primary big full" disabled={!name.trim()}>
              Continue
            </button>
          </form>
        </Sheet>
      )}
    </div>
  );
}
