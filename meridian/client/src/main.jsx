import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, MemoryRouter } from 'react-router-dom';
import App from './App.jsx';
import { setTransport } from './lib/api.js';
import { startPlatform } from '@meridian/platform';
import './styles.css';

const root = createRoot(document.getElementById('root'));

// The Claude artifact build (npm run build:claude) runs the API in the page and keeps the
// route in memory, since an artifact's address carries no paths.
let Router = BrowserRouter;
if (startPlatform) {
  const status = document.getElementById('boot-status');
  try {
    setTransport(await startPlatform((msg) => status && (status.textContent = `${msg}…`)));
    Router = MemoryRouter;
  } catch (e) {
    console.error(e);
    if (status) status.textContent = `Meridian could not start: ${e.message || e}`;
    throw e;
  }
}

root.render(
  <StrictMode>
    <Router>
      <App />
    </Router>
  </StrictMode>,
);
