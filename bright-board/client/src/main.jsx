import { createRoot } from 'react-dom/client';
import '@fontsource/dm-sans/400.css';
import '@fontsource/dm-sans/500.css';
import '@fontsource/dm-sans/600.css';
import '@fontsource/dm-sans/700.css';
import '@fontsource/dm-sans/800.css';
import '@fontsource/fraunces/500.css';
import '@fontsource/fraunces/600.css';
import '@fontsource/manrope/400.css';
import '@fontsource/manrope/500.css';
import '@fontsource/manrope/600.css';
import '@fontsource/manrope/700.css';
import '@fontsource/manrope/800.css';
import './ui/text-fonts.js';
import './styles/app.css';
import './styles/board.css';
import './styles/live.css';
import './styles/astra.css';
import './styles/prep.css';
import './styles/maths.css';
import './styles/blocks.css';
import './styles/files.css';
import './styles/class.css';
import './styles/groups.css';
import './styles/start.css';
import './styles/screens.css';
import './styles/lessons.css';
import './styles/week.css';
import './styles/assign.css';
import './styles/shell.css';
import './styles/bench.css';
import './styles/touch.css';
import './styles/pics.css';
import { ALONE } from './edition.js';
import App from './App.jsx';

createRoot(document.getElementById('root')).render(<App />);

// The service worker makes the app shell available offline after the first visit.
if (!ALONE && 'serviceWorker' in navigator && location.protocol !== 'file:' && !import.meta.env.DEV) {
  window.addEventListener('load', () => navigator.serviceWorker.register('/sw.js').catch(() => {}));
}
