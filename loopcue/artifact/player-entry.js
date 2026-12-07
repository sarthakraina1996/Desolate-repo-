// The display player inside the screen frame.
import { boot, FRAME } from './bridge.js';

// The player drops ?token= from its address once saved. Keep this frame's own page and
// frame name, or a later reload would ask for /player, which only exists on a real server.
const replace = history.replaceState.bind(history);
history.replaceState = (state, title, url) => {
  if (url && new URL(url, location.href).pathname.endsWith('/player'))
    url = `${location.pathname}?f=${FRAME}`;
  return replace(state, title, url);
};

boot.then(() => import('../client/src/player/player.js'));
