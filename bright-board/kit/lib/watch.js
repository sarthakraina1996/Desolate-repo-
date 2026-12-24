// What is wrong with this server, and when to write about it. No side effects: the watch command
// gathers the facts and sends the mail.
const HOUR = 36e5, DAY = 24 * HOUR, GB = 1024 ** 3;
export const gb = (n) => (n >= 10 * GB ? `${Math.round(n / GB)} GB` : `${(n / GB).toFixed(1)} GB`);
export const files = (n) => (n === 1 ? '1 file' : `${n} files`);
export const ago = (ms) => (ms < 90 * 60_000 ? `${Math.max(1, Math.round(ms / 60_000))} minutes` : ms < 2 * DAY ? `${Math.round(ms / HOUR)} hours` : `${Math.round(ms / DAY)} days`);

// facts: { at, running, answered, diskFree, diskSize, backup: { set, okAt, error, since }, certUntil, certError, needsRestartSince }
export function problems(f) {
  const found = [], add = (id, title, text, looks = 1) => found.push({ id, title, text, looks });
  if (!f.answered) add('down', 'Bright Board is not answering', f.running ? 'The program is running but does not answer. It is started again by itself; if this message comes back tomorrow, look at “sudo bright-board log”.' : 'The program does not stay up. The server keeps trying to start it. Look at “sudo bright-board log”.', 2);
  if (f.diskFree != null) {
    const part = f.diskFree / f.diskSize;
    if (f.diskFree < GB || part < 0.05) add('full', 'The server’s disk is almost full', `${gb(f.diskFree)} of ${gb(f.diskSize)} is free. When it runs out, boards stay on the teachers’ devices and no longer reach the server. Make the disk larger at your provider today.`);
    else if (f.diskFree < 5 * GB || part < 0.15) add('filling', 'The server’s disk is filling up', `${gb(f.diskFree)} of ${gb(f.diskSize)} is free. Plan a larger disk at your provider, or delete old recordings.`);
  }
  if (f.backup?.set) {
    const from = f.backup.okAt || f.backup.since;
    if (from != null && f.at - from > 12 * HOUR) add('backup', 'No backup for a while', `${f.backup.okAt ? `The last good backup was made ${ago(f.at - f.backup.okAt)} ago.` : 'No backup has been made yet.'}${f.backup.error ? ` The last try ended with: ${f.backup.error}` : ''} Try “sudo bright-board backup” to see what is wrong.`);
  }
  if (f.certUntil != null && f.certUntil - f.at < 14 * DAY) add('certificate', 'The https certificate is running out', `${f.certUntil <= f.at ? 'It has ended, so browsers refuse this address.' : `It ends in ${ago(f.certUntil - f.at)}.`} It should have been renewed by itself. Check that the web address still points to this server and that ports 80 and 443 are open.`);
  else if (f.certError) add('certificate', 'There is no https certificate', `Browsers cannot open the address yet. Check that it points to this server and that ports 80 and 443 are open. (${f.certError})`, 6);
  if (f.needsRestartSince != null && f.at - f.needsRestartSince > 3 * DAY) add('restart', 'The server needs a restart', 'Security updates of the system wait for it. Choose a time with no classes and type “sudo reboot”. Bright Board starts again by itself.');
  return found;
}

// state: { open: { id: { first, told, looks } }, lookedAt, bootId, restarts }
export function decide(state, f) {
  const mails = [], open = {}, prev = state.open || {};
  for (const p of problems(f)) {
    const was = prev[p.id] || { first: f.at, told: null, looks: 0 }, now = { ...was, title: p.title, looks: was.looks + 1 };
    if (now.looks >= p.looks && (now.told == null || f.at - now.told >= DAY)) { mails.push({ subject: p.title, text: `${p.text}${now.told != null ? `\n\nThis began ${ago(f.at - was.first)} ago.` : ''}` }); now.told = f.at; }
    open[p.id] = now;
  }
  // One that turned into a worse one of its kind is not "over".
  for (const [id, was] of Object.entries(prev)) if (!open[id] && was.told != null && !(id === 'filling' && open.full)) mails.push({ subject: `Over: ${was.title}`, text: `This is put right. It lasted about ${ago(f.at - was.first)}.` });
  // A server that is off cannot say so. It says when it is back, and for how long it was away.
  const gap = state.lookedAt ? f.at - state.lookedAt : 0;
  if (state.bootId && f.bootId && state.bootId !== f.bootId) mails.push({ subject: 'The server was off and is running again', text: `It was last seen working ${ago(gap)} ago. Bright Board ${f.answered ? 'has started again by itself.' : 'has not answered yet; you will hear if it does not come back.'} If nobody restarted it, ask your provider what happened.` });
  else if (state.restarts != null && f.restarts > state.restarts && !open.down) mails.push({ subject: 'Bright Board stopped by itself and was started again', text: `This happened ${f.restarts - state.restarts === 1 ? 'once' : `${f.restarts - state.restarts} times`} in the last ${ago(gap || 5 * 60_000)}. If it goes on, send BrainADZ Live what “sudo bright-board log” shows.` });
  return { state: { open, lookedAt: f.at, bootId: f.bootId, restarts: f.restarts }, mails };
}
// Not answering at two looks in a row: start it again, once every quarter of an hour at most.
export const shouldRestart = (state, f, lastRestart) => !f.answered && f.running && (state.open?.down?.looks || 0) >= 1 && f.at - (lastRestart || 0) > 15 * 60_000;
