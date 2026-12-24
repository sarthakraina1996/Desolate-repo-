// Board state on this device. Every edit is an operation: applied in memory, appended to the
// journal immediately, and folded into an atomic checkpoint every few seconds and when the page
// is hidden. Reopening replays journal entries newer than the last checkpoint, so a crash or a
// closed lid loses at most the stroke in progress. Undo and redo are kept per pane.
import { useCallback, useEffect, useRef, useState } from 'react';
import { applyOp, inverse } from '@shared/board-model.js';
import { getBoard, readJournal, appendJournal, checkpoint, getMedia, isQuotaError } from '../lib/idb.js';
import { registerEditor, scheduleWriting, hurry } from '../lib/sync.js';
import { CLAUDE } from '../edition.js';
import { summarise } from '../lib/boards.js';

const CHECKPOINT_MS = 5000;

export function useBoard(owner, id, { onClosed } = {}) {
  const closed = useRef(null);
  closed.current = onClosed;
  const [state, setState] = useState({ status: 'loading' });
  const boardRef = useRef(null);
  const history = useRef(new Map());
  const dirty = useRef(false);
  const saving = useRef(Promise.resolve());
  const [version, setVersion] = useState(0);
  const [saveState, setSaveState] = useState({ at: null, error: null });
  const mediaUrls = useRef(new Map());
  const thumbFn = useRef(null);
  const frozen = useRef(false);
  const [reloads, setReloads] = useState(0);

  useEffect(() => {
    let alive = true;
    frozen.current = false;
    history.current = new Map();
    (async () => {
      try {
        const b = await getBoard(owner, id);
        if (!b) { if (alive) setState({ status: 'missing' }); return; }
        const pending = await readJournal(id, b.seq || 0);
        for (const row of pending) { applyOp(b, row.op); b.seq = row.seq; }
        boardRef.current = b;
        if (pending.length) dirty.current = true;
        if (alive) setState({ status: 'ready', recovered: pending.length });
      } catch (e) {
        if (alive) setState({ status: 'error', message: e.message });
      }
    })();
    return () => { alive = false; };
  }, [owner, id, reloads]);

  const bump = useCallback(() => setVersion((v) => v + 1), []);

  const write = useCallback(async () => {
    const b = boardRef.current;
    if (!b || !dirty.current || frozen.current) return;
    dirty.current = false;
    // Each checkpoint with changes is a new generation; sync uploads generations it has not sent.
    b.gen = (b.gen || 0) + 1;
    b.updatedAt = new Date().toISOString();
    b.paneSummary = summarise(b);
    try {
      if (thumbFn.current) b.thumbnail = thumbFn.current() || b.thumbnail;
    } catch { /* thumbnail is optional */ }
    try {
      await checkpoint(b);
      setSaveState({ at: b.updatedAt, error: null });
      if (b.storage === 'org') scheduleWriting(owner, b.id, CLAUDE ? 5000 : 1500); // Claude's storage takes fewer, larger saves
    } catch (e) {
      dirty.current = true;
      setSaveState({ at: null, error: isQuotaError(e) ? 'This device is out of storage. Export a copy or free space; recent edits are still in memory.' : e.message });
    }
  }, [owner]);
  // One at a time, so whoever waits for a save (handing in, for one) also waits for the one already running.
  const save = useCallback(() => (saving.current = saving.current.then(write)), [write]);

  // Sync may replace this board (another device's version, or a restored one): it flushes and
  // freezes the editor first, then asks it to reload from storage.
  useEffect(() => registerEditor(id, {
    flush: () => save(),
    freeze: () => { frozen.current = true; },
    reload: () => { boardRef.current = null; setState({ status: 'loading' }); setReloads((n) => n + 1); },
  }), [id, save]);

  useEffect(() => {
    if (state.status !== 'ready') return;
    const t = setInterval(save, CHECKPOINT_MS);
    const hide = () => { if (document.visibilityState === 'hidden') save().then(() => hurry(owner, id)); };
    window.addEventListener('pagehide', save);
    document.addEventListener('visibilitychange', hide);
    return () => {
      clearInterval(t);
      window.removeEventListener('pagehide', save);
      document.removeEventListener('visibilitychange', hide);
      save().then(() => { hurry(owner, id); closed.current?.(id); });
    };
  }, [state.status, save, owner, id]);

  useEffect(() => () => { for (const u of mediaUrls.current.values()) URL.revokeObjectURL(u); }, []);

  const hist = (pane) => {
    if (!history.current.has(pane)) history.current.set(pane, { undo: [], redo: [] });
    return history.current.get(pane);
  };

  const commit = useCallback((op) => {
    const b = boardRef.current;
    if (frozen.current) return;
    b.seq = (b.seq || 0) + 1;
    dirty.current = true;
    appendJournal(b.id, b.seq, op).catch((e) => setSaveState({ at: null, error: isQuotaError(e) ? 'This device is out of storage.' : e.message }));
  }, []);

  // Applies an edit and records it for undo. Returns the inverse so callers can offer
  // one-step actions such as "Keep original".
  // Updates that share a `merge` key (one slide of a graph's letter) are one step for Undo.
  const apply = useCallback((op, { merge } = {}) => {
    const b = boardRef.current;
    const inv = inverse(b, op);
    applyOp(b, op);
    commit(op);
    const h = hist(op.pane);
    const last = h.undo[h.undo.length - 1];
    if (merge && last?.merge === merge && op.kind === 'update') { last.op = { ...op, before: last.op.before }; h.redo = []; bump(); return last.inv; }
    h.undo.push({ op, inv, merge });
    if (h.undo.length > 500) h.undo.shift();
    h.redo = [];
    bump();
    return inv;
  }, [commit, bump]);

  const undo = useCallback((pane) => {
    const h = hist(pane);
    const e = h.undo.pop();
    if (!e) return false;
    applyOp(boardRef.current, e.inv);
    commit(e.inv);
    h.redo.push(e);
    bump();
    return true;
  }, [commit, bump]);

  const redo = useCallback((pane) => {
    const h = hist(pane);
    const e = h.redo.pop();
    if (!e) return false;
    applyOp(boardRef.current, e.op);
    commit(e.op);
    h.undo.push(e);
    bump();
    return true;
  }, [commit, bump]);

  const canUndo = (pane) => !!history.current.get(pane)?.undo.length;
  const canRedo = (pane) => !!history.current.get(pane)?.redo.length;

  // Structural changes (layout, panes, title) are saved straight away with a checkpoint.
  const change = useCallback((fn) => {
    fn(boardRef.current);
    dirty.current = true;
    bump();
    save();
  }, [bump, save]);

  const mediaUrl = useCallback(async (hash) => {
    if (mediaUrls.current.has(hash)) return mediaUrls.current.get(hash);
    const m = await getMedia(owner, hash);
    if (!m) return null;
    const url = URL.createObjectURL(m.blob);
    mediaUrls.current.set(hash, url);
    return url;
  }, [owner]);

  return {
    ...state, board: boardRef.current, version, apply, undo, redo, canUndo, canRedo, change, save, saveState, mediaUrl,
    setThumbnailSource: (fn) => { thumbFn.current = fn; },
  };
}
