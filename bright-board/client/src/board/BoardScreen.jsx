import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Icon } from '../ui/icons.jsx';
import { Pic } from '../ui/pics.jsx';
import { Wordmark, useRouter, useToast, Dialog, ErrorText, LoadingState, BoardNote, OfflineBanner, timeAgo } from '../ui/common.jsx';
import { kvGet, kvSet, getMedia } from '../lib/idb.js';
import { pendingFiles, isPackage } from '../lib/boards.js';
import { loadDisplayProfile } from '../lib/display.js';
import { useSyncStatus, STATE_LABEL } from '../lib/sync.js';
import { useBoard } from './useBoard.js';
import { BoardPane, PdfPane, ImagePane, WorkbookPane, DocumentPane, EmptyPane, useSize, fitView, Lead } from './Panes.jsx';
import Launcher from './Launcher.jsx';
import Palette from './Palette.jsx';
import ShapesPanel, { FormPic } from './ShapesPanel.jsx';
import { PaperPanel, PagesPanel, Starters } from './BoardPanels.jsx';
import SaveSession from './SaveSession.jsx';
import { driveReturn, backupIfDue } from '../lib/drives.js';
import { importFile, imageObject } from './importers.js';
import { thumbnailOf } from './exports.js';
import { LAYOUTS, paneRects, plan, DIVIDER, layoutOpts, ARRANGEMENTS, SPLITS } from '@shared/layout.js';
import { layerOf, newBoardPane, uid, clone, transformObject, cleanObject as cleanBoardObject } from '@shared/board-model.js';
import { QUICK_COLOURS, colourName } from '@shared/color.js';
import { FORMS, isForm } from '@shared/forms.js';
import { inkOn, paperOf } from '@shared/paper.js';
import { LayoutThumb } from '../pages/Setup.jsx';
import { get as apiGet, post as apiPost } from '../lib/api.js';
import { useLiveRoom } from '../lib/live.js';
import LivePanel from '../live/LivePanel.jsx';
import CaptionBar from '../live/Captions.jsx';
import { GroupBoard } from '../live/Groups.jsx';
import { CaptionSwitch } from '../live/Room.jsx';
import { DictateDialog } from '../voice/Voice.jsx';
import Studio from '../live/Studio.jsx';
import ShareOut from '../live/ShareOut.jsx';
import { buildScene, frameOf, cleanObject, mediaHashes } from '../live/scene.js';
import { useMedia } from '../live/media.js';
import { MediaControls, DevicesDialog, ScreenPreviewDialog, RemoteAudios, VideoTiles } from '../live/MediaUI.jsx';
import { useRecording, RecordControls, ReviewDialog, RecoveryNotice, RecordingSource, createFeed } from '../live/Recording.jsx';
import { RecordingsDialog } from '../live/Delivery.jsx';
import GoLive, { RecordSetup, OnAirBar } from '../live/GoLive.jsx';
import { useOwnMedia, useOnAir } from '../live/onair.js';
import { can } from '@shared/roles.js';
import { ALONE, CLAUDE, DEVICE } from '../edition.js';
import { canListen } from '../voice/engine.js';
import AstraPanel from '../astra/AstraPanel.jsx';
import { boundsOf, cardMark, cardPage, freeSpot, quizPage, textCard, textPage, wrap } from '../astra/place.js';
import { fitCard, textWidth } from '@shared/cards.js';
import { asLink, splitSentences } from '@shared/clip.js';
import { Spotlight, PictureDialog, fromTransfer, sourceText } from './Clips.jsx';
import { unionBounds } from './ink.js';
import Timer from './Timer.jsx';
import ClassCards, { CARDS } from './ClassCards.jsx';
import { useLesson, LessonBar, LessonCard, LessonPicker } from './Lesson.jsx';
import { cardsOf, quizForBoard } from '@shared/plans.js';
import { getPlan } from '../lib/plans.js';
import { pictureFile } from '../lib/picture.js';
import { givesWork } from '../lib/assignments.js';
import { isWorkBoard } from '@shared/assignments.js';
import { SlidesPane, DrawingPane } from './FilePanes.jsx';
import { AREAS } from '@shared/sims.js';
import GooglePanel, { markedWords } from './Google.jsx';
import { onOpenMaths, onChooseTool, requestSelection, onPart, useSelection } from './selection.js';
import KeysDialog from './Keys.jsx';
import { useTogether, startTogether, stopTogether } from './together.js';
import { TogetherDock } from './Together.jsx';
import { getKit, setKit } from '../maths/kit.js';
import { defaultInstrument } from '../maths/Instruments.jsx';

const MathsPanel = lazy(() => import('../maths/MathsPanel.jsx'));
const TemplatesDialog = lazy(() => import('./Templates.jsx').then((m) => ({ default: m.TemplatesDialog })));
const ModelPane = lazy(() => import('../model/ModelPane.jsx'));
const GamePane = lazy(() => import('../game/GamePane.jsx'));
const GameDialog = lazy(() => import('../game/GameDialog.jsx'));
const SimPane = lazy(() => import('../sim/SimPane.jsx'));
const ModelLibrary = lazy(() => import('../model/ModelLibrary.jsx'));
const WorkBar = !ALONE && lazy(() => import('./Work.jsx').then((m) => ({ default: m.WorkBar })));
const MarkBar = !ALONE && lazy(() => import('./Work.jsx').then((m) => ({ default: m.MarkBar })));
const AssignDialog = !ALONE && lazy(() => import('../pages/AssignDialog.jsx'));
const ActionsDialog = lazy(() => import('./Templates.jsx').then((m) => ({ default: m.ActionsDialog })));

const ACCEPT = '.pdf,.png,.jpg,.jpeg,.webp,.gif,.svg,.xlsx,.xlsm,.csv,.tsv,.docx,.pptx,.dxf,.stl,.obj,.glb,.gltf,.ifc,.epub,.txt,.md,.markdown';
const DEFAULT_TOOL = { tool: 'pen', color: '#223F86', width: 4, opacity: 1, penKind: 'pen', highlightWidth: 22, autoShape: 'hold', textSize: 32, font: 'hand' };
// How much is on the screen, for this display: 'simple' keeps the pen, the eraser, the colour and one
// other tool in sight and everything else behind B; 'full' has the whole toolbar.
const BAR_KEY = 'bb-toolbar';
const barNow = () => { try { return localStorage.getItem(BAR_KEY) === 'full' ? 'full' : 'simple'; } catch { return 'simple'; } };
const PANE_VIEW = { board: BoardPane, pdf: PdfPane, image: ImagePane, workbook: WorkbookPane, document: DocumentPane, slides: SlidesPane, drawing: DrawingPane, model: ModelPane, sim: SimPane, game: GamePane };

export default function BoardScreen({ me, boardId, offline }) {
  const u = me.user;
  const { go } = useRouter();
  const toast = useToast();
  const store = useBoard(u.id, boardId, { onClosed: (id) => { if (!offline) backupIfDue(u, id).catch(() => {}); } });
  const board = store.board;
  const sync = useSyncStatus(boardId);
  // Tell the person once when another device's save turned this board into two.
  const conflictSeen = useRef(null);
  useEffect(() => {
    if (sync?.state === 'conflict' && sync.copyId && conflictSeen.current !== sync.copyId) {
      conflictSeen.current = sync.copyId;
      toast('This board was saved on another device. Its version is open now; your edits are kept as a copy.', { label: 'Open my copy', run: () => go(`/board/${sync.copyId}`) }, 12000);
    }
  }, [sync, toast, go]);
  const [tool, setToolState] = useState(DEFAULT_TOOL);
  const [recent, setRecent] = useState([]);
  const [palette, setPalette] = useState(false);
  const [shapes, setShapes] = useState(false); // false, 'open', or 'keys' when the keyboard goes into it
  const closeShapes = useCallback((back) => { setShapes(false); if (back) setTimeout(() => document.querySelector('.pane-slot .surface')?.focus({ preventScroll: true })); }, []);
  // The card open over a whiteboard: its pages or its background. And where the full-screen board puts its page controls.
  const [card, setCard] = useState(null);
  const openCard = useCallback((kind, pane) => { setPalette(false); setShapes(false); closeLook.current(); setCard({ kind, pane }); }, []);
  const closeLook = useRef(() => {});
  const [pageCard, setPageCard] = useState(null);
  const [more, setMore] = useState(false);
  const [begun, setBegun] = useState(false);
  const [launcherOpen, setLauncherOpen] = useState(false);
  const [bar, setBar] = useState(barNow);
  const simple = bar === 'simple';
  const [tray, setTray] = useState(null); // the group of tools B brought out, on the clean board
  const lesson = useLesson(u.id, boardId);
  const [views, setViews] = useState({});
  const [profile, setProfile] = useState(null);
  const [focus, setFocus] = useState(false);
  const together = useTogether();
  useEffect(() => stopTogether, []);
  const [saveOpen, setSaveOpen] = useState(() => !!driveReturn());
  const [splitOpen, setSplitOpen] = useState(false);
  const [studioOpen, setStudioOpen] = useState(false);
  // Presenting live: the session this board is shown in, and the presenter's side panel.
  const [liveId, setLiveId] = useState(null);
  const [panel, setPanel] = useState({ open: true, tab: 'chat', n: 0 });
  // Astra shares the side column with the live panel; one is shown at a time.
  const [astra, setAstra] = useState({ open: false, n: 0 });
  const openAstra = (opts = {}) => { setMaths((m) => ({ ...m, open: false })); setAstra((a) => ({ ...opts, open: true, n: a.n + 1 })); };
  const mayAstra = can(u, 'ai.use');
  const [confirmEnd, setConfirmEnd] = useState(false);
  const canHost = can(u, 'session.run') && can(u, 'board.present');
  const getTicket = useCallback(async () => (await apiPost(`/api/live/sessions/${liveId}/ticket`)).ticket, [liveId]);
  const room = useLiveRoom(getTicket, { enabled: !!liveId, key: liveId });
  // Rejoin a session this board is already live in (after a reload or on another device).
  useEffect(() => {
    if (!canHost || offline) return;
    apiGet('/api/live/sessions').then((r) => {
      const s = r.sessions.find((x) => x.status === 'live' && x.boardId === boardId && (x.role === 'host' || x.role === 'cohost'));
      if (s) setLiveId(s.id);
    }, () => {});
  }, [boardId, canHost]);
  useEffect(() => {
    if (!liveId) return;
    if (room.status === 'ended') { toast('The live session has ended'); setLiveId(null); }
    else if (room.status === 'failed' || room.status === 'removed') { toast(room.error?.message || 'You left the live session'); setLiveId(null); }
  }, [room.status]);
  useEffect(() => { if (room.notice) toast(room.notice.text); }, [room.notice?.at]);
  // Camera, mic and screen while presenting.
  const media = useMedia(room);
  const [devicesOpen, setDevicesOpen] = useState(false);
  useEffect(() => { if (media.notice) toast(media.notice.text); }, [media.notice?.at]);
  useEffect(() => { const e = media.errors.cam || media.errors.mic || media.errors.screen; if (e) toast(e); }, [media.errors.cam, media.errors.mic, media.errors.screen]);
  const [maths, setMaths] = useState({ open: false, tab: 'calculate', n: 0 });
  const openMathsPanel = useCallback((tab) => { setAstra((a) => ({ ...a, open: false })); setMaths((m) => ({ open: true, tab, n: m.n + 1 })); }, []);
  useEffect(() => onOpenMaths(openMathsPanel), [openMathsPanel]);
  const openPanel = (tab) => { if (!liveId) { setStudioOpen(true); return; } setMaths((m) => ({ ...m, open: false })); setAstra((a) => ({ ...a, open: false })); setPanel((p) => ({ open: true, tab, n: p.n + 1 })); };
  const [busy, setBusy] = useState('');
  const [importError, setImportError] = useState('');
  const stage = useRef(null);
  const panesBox = useRef(null);
  const box = useSize(panesBox);
  const fileInput = useRef(null);
  const imageInput = useRef(null);
  const importTarget = useRef(null);
  const workspace = board?.workspace || u.profile?.workspace || 'education';

  useEffect(() => { loadDisplayProfile(u.id, { online: !offline }).then(setProfile); }, [u.id]);
  useEffect(() => {
    kvGet(`tools:${u.id}`).then((t) => { if (t) { setToolState({ ...DEFAULT_TOOL, ...t.tool, tool: 'pen' }); setRecent(t.recent || []); } }).catch(() => {});
  }, [u.id]);
  const setTool = useCallback((patch) => {
    setToolState((t) => {
      const n = { ...t, ...patch };
      const { spaceHeld, ...keep } = n;
      kvSet(`tools:${u.id}`, { tool: keep, recent }).catch(() => {});
      return n;
    });
  }, [u.id, recent]);
  useEffect(() => onChooseTool(setTool), [setTool]);
  const colourUsed = (c) => setRecent((was) => {
    const r = [c, ...was.filter((x) => x !== c)].slice(0, 8);
    setToolState((t) => { const { spaceHeld, ...keep } = t; kvSet(`tools:${u.id}`, { tool: keep, recent: r }).catch(() => {}); return t; });
    return r;
  });
  // Marking starts with a red pen; the teacher's own pen is as they left it on their other boards.
  const marking = store.status === 'ready' && board?.marking;
  useEffect(() => { if (marking) setTimeout(() => setToolState((t) => ({ ...t, tool: 'pen', color: '#C92026' }))); }, [!!marking]);
  const applyColour = (c) => { setTool({ color: c, ...(['eraser', 'select'].includes(tool.tool) ? { tool: 'pen' } : {}) }); setPalette(false); };

  useEffect(() => { if (board) store.setThumbnailSource(() => thumbnailOf(board)); }, [board]);
  useEffect(() => { if (store.status === 'ready' && store.recovered) toast(`Recovered ${store.recovered} unsaved edit${store.recovered === 1 ? '' : 's'}`); }, [store.status]);
  // Home can ask for a dialog on a new board, such as the templates, or for one template.
  const pickTemplate = useRef(null);
  const openReady = useRef(null);
  const placeWhenShown = (t, tries = 40) => (document.querySelector('.surface') || !tries ? requestAnimationFrame(() => (Array.isArray(t) ? openReady : pickTemplate).current(t)) : setTimeout(() => placeWhenShown(t, tries - 1), 50));
  useEffect(() => {
    if (store.status !== 'ready') return;
    const open = sessionStorage.getItem('bb-open');
    if (!open) return;
    sessionStorage.removeItem('bb-open');
    const wanted = /^template:(\w+)$/.exec(open)?.[1];
    const ready = /^(sim|game):([\w-]+)$/.exec(open);
    if (ready) { placeWhenShown(ready.slice(1)); return; }
    if (open.startsWith('golive:')) { setGolive(open.slice(7)); return; }
    if (!wanted) setDialog(open);
    else import('@shared/templates.js').then((m) => { const t = m.TEMPLATES.find((x) => x.id === wanted); if (t) placeWhenShown(t); });
  }, [store.status]);
  // Back from connecting a drive: say how it went, once the board is up, and tidy the address.
  useEffect(() => { const r = store.status === 'ready' && driveReturn(); if (r) { toast(r.text, undefined, r.ok ? undefined : 8000); go(`/board/${boardId}`, { replace: true }); } }, [store.status]);
  useEffect(() => { if (board) document.title = `${board.title} · Bright Board`; return () => { document.title = 'Bright Board'; }; }, [board?.title]);

  // ---------- layout ----------
  const L = board?.layout;
  const slots = L ? LAYOUTS[L.kind].panes : 1;
  const byId = useMemo(() => new Map((board?.panes || []).map((p) => [p.id, p])), [board, store.version]);
  const visible = L ? L.order.slice(0, slots).map((id) => byId.get(id)).filter(Boolean) : [];
  const hidden = L ? board.panes.filter((p) => p.type !== 'empty' && !visible.includes(p)) : [];
  const fit = profile && box.width ? plan(box, profile.diagonal, L?.kind, { customInches: profile.customInches, ...layoutOpts(L) }) : null;
  const rects = L && box.width ? paneRects(L.maximised ? 'single' : L.kind, box, layoutOpts(L)) : [];
  const activePane = byId.get(L?.active) || visible[0];

  const setLayout = useCallback((kind, { quiet } = {}) => {
    const p = plan(box, profile?.diagonal, kind, { customInches: profile?.customInches, ...layoutOpts(board?.layout) });
    const use = p.usable.includes(kind) ? kind : p.use;
    if (use !== kind && !quiet) toast(p.reason);
    store.change((b) => {
      const need = LAYOUTS[use].panes;
      const real = b.layout.order.filter((id) => b.panes.find((x) => x.id === id && x.type !== 'empty'));
      b.panes = b.panes.filter((x) => x.type !== 'empty' || b.layout.order.slice(0, need).includes(x.id));
      const order = [...real];
      while (order.length < need) {
        const e = { id: uid('pane'), type: 'empty', title: 'Empty pane' };
        b.panes.push(e);
        order.splice(Math.min(order.length, need - 1), 0, e.id);
      }
      b.layout = { ...b.layout, kind: use, order, maximised: null };
      b.panes = b.panes.filter((x) => x.type !== 'empty' || order.slice(0, need).includes(x.id));
    });
    setSplitOpen(false);
  }, [box, profile, store, toast, board]);

  // Arrangement and split ratio apply only when every pane stays readable.
  const fitsWith = (changes) => {
    const next = { ...L, ...changes };
    return plan(box, profile?.diagonal, next.kind, { customInches: profile?.customInches, ...layoutOpts(next) }).usable.includes(next.kind);
  };
  const setArrangement = (changes) => {
    if (!fitsWith(changes)) { toast('That arrangement would make a pane too small to read on this window.'); return; }
    store.change((b) => { Object.assign(b.layout, changes); });
  };

  // Applies the display's preferred layout when a fresh board first opens.
  useEffect(() => {
    if (!board || !profile || !box.width || !board.preferredLayout) return;
    const want = board.preferredLayout;
    delete board.preferredLayout;
    if (want !== 'single' && !pendingFiles.has(board.id)) setLayout(want, { quiet: true });
  }, [board, profile, box.width]);

  const placePane = useCallback((pane, slotId) => {
    if (store.board.panes.filter((p) => p.type !== 'empty').length >= 90) { toast('This board is full. Close a file, experiment or game first.', undefined, 6000); return; }
    store.change((b) => {
      const order = b.layout.order;
      const target = slotId || order.slice(0, LAYOUTS[b.layout.kind].panes).find((id) => b.panes.find((x) => x.id === id)?.type === 'empty');
      b.panes.push(pane);
      if (target) {
        const i = order.indexOf(target);
        const was = b.panes.find((x) => x.id === target);
        order.splice(i, 1, pane.id);
        if (was?.type === 'empty') b.panes = b.panes.filter((x) => x.id !== target);
        else order.push(target);
      } else {
        const kinds = ['single', 'two', 'three', 'four'];
        const next = kinds[Math.min(3, kinds.indexOf(b.layout.kind) + 1)];
        const p = plan(box, profile?.diagonal, next, { customInches: profile?.customInches });
        if (p.usable.includes(next) && next !== b.layout.kind) {
          b.layout.kind = next;
          // An experiment needs room for its drawing and its controls together; the board beside it keeps enough to write on.
          if (pane.type === 'sim' && next === 'two' && paneRects('two', box, { ...layoutOpts(b.layout), ratio: 0.62 }).every((r) => r.width >= 400)) b.layout.ratio = 0.62;
          // A document opens on the left, beside the whiteboard.
          order.splice(pane.type === 'board' ? LAYOUTS[next].panes - 1 : 0, 0, pane.id);
        } else {
          const i = Math.max(0, order.indexOf(b.layout.active));
          order.splice(i, 0, pane.id);
        }
      }
      b.layout.active = pane.id;
      b.layout.maximised = null;
    });
  }, [store, box, profile]);

  const importAbort = useRef(null);
  const importFiles = useCallback(async (files, slotId) => {
    setImportError('');
    const ctl = new AbortController();
    importAbort.current = ctl;
    for (const f of files) {
      if (ctl.signal.aborted) break;
      if (isPackage(f)) { setImportError('Open .brightboard files from the home screen.'); continue; }
      setBusy(`Opening ${f.name}…`);
      try { placePane(await importFile(u.id, f, { onProgress: (m) => { if (!ctl.signal.aborted) setBusy(m); }, signal: ctl.signal }), slotId); slotId = null; }
      catch (e) { setImportError(e.message); }
    }
    importAbort.current = null;
    setBusy('');
  }, [u.id, placePane]);
  const cancelImport = () => { importAbort.current?.abort(); setBusy('Cancelling…'); };

  useEffect(() => {
    if (store.status !== 'ready' || !box.width || !profile) return;
    const files = pendingFiles.get(boardId);
    if (files) { pendingFiles.delete(boardId); importFiles(files); }
  }, [store.status, box.width, profile]);

  // Opened from a prepared lesson or agenda: offer its approved sections in Astra.
  useEffect(() => {
    if (store.status !== 'ready' || store.board?.id !== boardId) return;
    let req = null;
    try { req = JSON.parse(sessionStorage.getItem('bb-prep-add') || 'null'); } catch { /* ignore */ }
    if (!req || req.board !== boardId) return;
    sessionStorage.removeItem('bb-prep-add');
    openAstra({ prep: req.prep });
  }, [store.status, store.board?.id, boardId]);

  // Opened from an Astra library citation: go to the cited pane and page.
  useEffect(() => {
    if (store.status !== 'ready' || store.board?.id !== boardId) return;
    let jump = null;
    try { jump = JSON.parse(sessionStorage.getItem('bb-astra-jump') || 'null'); } catch { /* ignore */ }
    if (!jump || jump.board !== boardId) return;
    sessionStorage.removeItem('bb-astra-jump');
    const pane = store.board.panes.find((p) => p.id === jump.pane);
    if (!pane) { toast('The cited part of this board is no longer there.'); return; }
    store.change((b) => {
      const p = b.panes.find((x) => x.id === jump.pane);
      if (p.type !== 'workbook' && Number.isInteger(jump.page)) p.page = Math.max(0, Math.min(jump.page, (p.type === 'board' ? p.pages.length : p.pageCount || 1) - 1));
      b.layout.active = p.id;
      if (!b.layout.order.slice(0, { single: 1, two: 2, three: 3, four: 4 }[b.layout.kind] || 1).includes(p.id)) b.layout.order = [p.id, ...b.layout.order.filter((id) => id !== p.id)];
    });
  }, [store.status, store.board?.id, boardId]);

  const insertImage = async (file) => {
    const pane = activePane?.type === 'board' ? activePane : board.panes.find((p) => p.type === 'board' && visible.includes(p));
    if (!pane) { setImportError('Add a whiteboard pane to place an image on.'); return; }
    const v = views[`${pane.id}:${pane.pages[pane.page].id}`] || { x: 0, y: 0, zoom: 1 };
    const r = rects[visible.indexOf(pane)] || box;
    try {
      const o = await imageObject(u.id, file, { x: (r.width / 2 - v.x) / v.zoom, y: ((r.height - 56) / 2 - v.y) / v.zoom });
      store.apply({ kind: 'add', pane: pane.id, page: pane.page, objects: [o] });
      setTool({ tool: 'select' });
    } catch (e) { setImportError(e.message); }
  };

  // ---------- dividers ----------
  const splitAt = (ratio) => {
    const clamped = Math.min(0.7, Math.max(0.3, ratio));
    const test = paneRects(L.kind, box, { ...layoutOpts(L), ratio: clamped });
    if (test.every((p) => p.width >= 320 && p.height >= 260)) store.change((b) => { b.layout.ratio = clamped; });
  };
  const dividerKey = (e, less, more) => {
    if (e.key !== less && e.key !== more) return;
    e.preventDefault();
    splitAt((L.ratio ?? 0.5) + (e.key === more ? 0.02 : -0.02));
  };
  const onDivider = (e, axis) => {
    e.preventDefault();
    const el = panesBox.current;
    e.currentTarget.setPointerCapture(e.pointerId);
    const r = el.getBoundingClientRect();
    const move = (ev) => splitAt(axis === 'x' ? (ev.clientX - r.left) / r.width : (ev.clientY - r.top) / r.height);
    const up = () => { e.target.removeEventListener('pointermove', move); e.target.removeEventListener('pointerup', up); };
    e.target.addEventListener('pointermove', move);
    e.target.addEventListener('pointerup', up);
  };

  // ---------- presenting: the audience scene ----------
  // The presented pane is the whiteboard the host last worked in. Its page is published as data
  // (buildScene) with the area the host is looking at; nothing else on this screen is sent.
  const [presentedId, setPresentedId] = useState(null);
  const [shareOut, setShareOut] = useState(false);
  useEffect(() => { if (activePane?.type === 'board') setPresentedId(activePane.id); }, [activePane?.id, activePane?.type]);
  const presented = byId.get(presentedId)?.type === 'board' ? byId.get(presentedId) : visible.find((p) => p.type === 'board') || null;
  const presentedView = presented ? views[`${presented.id}:${presented.pages[presented.page].id}`] || { x: 0, y: 0, zoom: 1 } : null;
  const surfaceSize = (paneId) => {
    const el = document.querySelector(`.surface[data-pane="${CSS.escape(paneId)}"]`);
    const r = el?.getBoundingClientRect();
    return r && r.width ? { width: r.width, height: r.height } : { width: 1280, height: 720 };
  };
  const frameFor = (id) => { const p = byId.get(id); return frameOf(views[`${id}:${p?.pages?.[p.page]?.id}`] || { x: 0, y: 0, zoom: 1 }, surfaceSize(id)); };
  // Takes an instrument out onto the whiteboard in use, or puts it away again.
  const takeOut = (k) => {
    const pane = activePane?.type === 'board' ? activePane : visible.find((p) => p.type === 'board');
    if (!pane) { toast('Add a whiteboard pane to use the instruments on.'); return; }
    const now = getKit();
    const here = now.pane === pane.id;
    const out = here && now[k];
    setKit({ ...(here ? {} : { pane: pane.id, ruler: null, protractor: null, compass: null }), [k]: out ? null : defaultInstrument(k, frameFor(pane.id)) });
    if (!out) setTool({ tool: 'pen' });
  };
  // ---------- templates, notes and actions ----------
  const [dialog, setDialog] = useState(null); // 'templates' | 'actions'
  const [timer, setTimer] = useState(false);
  const [groupWish, setGroupWish] = useState(null); // how many groups were asked for in words
  const [cards, setCards] = useState([]); // class tools that are out: names, groups, signs…
  const card_ = (k) => ({ label: CARDS[k][0], icon: CARDS[k][1], pressed: cards.includes(k), run: () => setCards((c) => (c.includes(k) ? c.filter((x) => x !== k) : [...c, k])) });
  const boardPaneInUse = () => (activePane?.type === 'board' ? activePane : visible.find((p) => p.type === 'board'));
  const waiting = useRef(null); // a page to show in full once its pane is on screen again
  useEffect(() => { const w = waiting.current; if (w && !L?.maximised) { waiting.current = null; setTimeout(() => showAll(...w), 80); } }, [L?.maximised]); // eslint-disable-line react-hooks/exhaustive-deps
  const showAll = (pane, page, objects) => {
    if (L.maximised && L.maximised !== pane.id) { waiting.current = [pane, page, objects]; return; }
    const b = unionBounds(objects), s = surfaceSize(pane.id);
    const zoom = Math.max(0.2, Math.min(1, (s.width - 48) / b.w, (s.height - 48) / b.h));
    setViews((v) => ({ ...v, [`${pane.id}:${page.id}`]: { zoom, x: (s.width - b.w * zoom) / 2 - b.x * zoom, y: Math.max(24, (s.height - b.h * zoom) / 2) - b.y * zoom } }));
  };
  // A template fills the page if it is empty, else it gets a page of its own.
  const useTemplate = pickTemplate.current = (t) => {
    setDialog(null);
    const pane = boardPaneInUse();
    if (!pane) { toast('Add a whiteboard pane to use a template on.'); return; }
    const objects = t.build();
    const page = pane.pages[pane.page];
    if (!page.objects.length) store.apply({ kind: 'add', pane: pane.id, page: pane.page, objects });
    else store.apply({ kind: 'page.add', pane: pane.id, index: pane.page + 1, page: { id: uid('pg'), background: page.background, objects } });
    showAll(pane, pane.pages[pane.page], objects);
    setTool({ tool: 'select' });
    toast(`${t.name} added. Drag cards to move them; double-click one to write.`, { label: 'Undo', run: () => store.undo(pane.id) });
  };
  const addNote = (text, extra = {}) => {
    const pane = boardPaneInUse();
    if (!pane) { toast('Add a whiteboard pane to put a note on.'); return; }
    const card = fitCard({ id: uid('c'), type: 'card', kind: 'note', x: 0, y: 0, w: 220, h: 0, text, tint: 'yellow', size: 20, ...extra }, 120);
    const at = freeSpot(pane.pages[pane.page].objects, frameFor(pane.id), card);
    store.apply({ kind: 'add', pane: pane.id, page: pane.page, objects: [{ ...card, ...at }] });
    setTool({ tool: 'select' });
    setTimeout(() => requestSelection(pane.id, pane.page, [card.id]), 30);
  };
  // Groups from the class list, as one note for each group.
  const putGroups = (groups) => {
    const pane = boardPaneInUse();
    if (!pane) { toast('Add a whiteboard pane to put the groups on.'); return; }
    const page = pane.pages[pane.page], frame = frameFor(pane.id), objects = [];
    const made = groups.map((g, i) => fitCard({ id: uid('c'), type: 'card', kind: 'note', x: 0, y: 0, w: 220, h: 0, text: [`Group ${i + 1}`, ...g].join('\n'), tint: ['blue', 'red', 'green', 'yellow'][i % 4], size: 20 }, 120));
    // Side by side, in rows, each row as tall as its longest group.
    const across = Math.min(made.length, made.length <= 4 ? made.length : Math.ceil(made.length / Math.ceil(made.length / 4))), tall = made.reduce((h, c, i) => { const r = Math.floor(i / across); h[r] = Math.max(h[r] || 0, c.h); return h; }, []);
    const at = freeSpot(page.objects, { ...frame, y: frame.y + 48, h: frame.h - 48 }, { w: across * 240 - 20, h: tall.reduce((x, h) => x + h + 20, -20) });
    made.forEach((c, i) => { const r = Math.floor(i / across); objects.push({ ...c, x: at.x + (i % across) * 240, y: at.y + tall.slice(0, r).reduce((x, h) => x + h + 20, 0) }); });
    store.apply({ kind: 'add', pane: pane.id, page: pane.page, objects });
    setTool({ tool: 'select' });
  };
  // A page of a file, a drawing or a view of a model as a picture on a whiteboard page, with the
  // notes written over it. This is also how such a page reaches a live audience.
  const toBoard = async (file, size, notes = []) => {
    try {
      const o = await imageObject(u.id, file, { x: 0, y: 0 }, 1e6);
      const w = size?.width || Math.min(1200, o.w), k = w / o.w;
      const pic = { ...o, x: 60, y: 60, w, h: o.h * k };
      const objects = [pic, ...notes.map((n) => transformObject({ ...clone(n), id: uid('n') }, { dx: 60, dy: 60 }))];
      let pane = boardPaneInUse() || board.panes.find((p) => p.type === 'board');
      if (!pane) { pane = newBoardPane(); placePane(pane); await new Promise((r) => setTimeout(r, 50)); }
      const page = pane.pages[pane.page];
      if (!page.objects.length) store.apply({ kind: 'add', pane: pane.id, page: pane.page, objects });
      else store.apply({ kind: 'page.add', pane: pane.id, index: pane.page + 1, page: { id: uid('pg'), background: 'plain', objects } });
      setTimeout(() => { const p = store.board.panes.find((x) => x.id === pane.id); if (p) showAll(p, p.pages[p.page], objects); }, 60);
      toast('Added to the whiteboard.', { label: 'Undo', run: () => store.undo(pane.id) });
    } catch (e) { setImportError(e.message); }
  };
  // Words from dictation go beside what is there; long text (captions) becomes pages of its own.
  // A lesson's quiz with no pictures goes on one page; otherwise each card of the part has a page of its own.
  const putCards = async (plan, stepId, only) => {
    const cards = cardsOf(plan, stepId), quiz = cards[0]?.options.length > 0;
    if (only === undefined && quiz && !cards.some((c) => c.picture)) { await addPages([quizPage({ title: plan.kind === 'agenda' ? 'Quick check' : 'Exit quiz', questions: quizForBoard(plan) })]); return; }
    const pages = [], wanted = only === undefined ? cards : cards.slice(only, only + 1), pane = await wordsPane();
    // Already on the board: go to it.
    const there = pane.pages.findIndex((p) => p.objects.some((o) => o.id === cardMark(wanted[0])));
    if (there >= 0) { store.change((b) => { const p = b.panes.find((x) => x.id === pane.id); p.page = there; b.layout.active = p.id; }); return; }
    for (const c of wanted) pages.push(cardPage(c, c.picture ? await imageObject(u.id, pictureFile(c.picture), { x: 0, y: 0 }, 1e6) : null));
    await addPages(pages);
    if (pages.length === 1) setTimeout(() => showAll(pane, pages[0], pages[0].objects), 60);
  };
  const showPart = async (id) => { setCard(null); try { await putCards(lesson.plan, id); } catch (e) { toast(e.message); } };
  // “Annotate” on a lesson plan: this card on the class board, and the pen in the hand.
  const showing = useRef(null);
  showing.current = putCards;
  useEffect(() => {
    if (store.status !== 'ready' || store.board?.id !== boardId) return;
    let ask = null;
    try { ask = JSON.parse(sessionStorage.getItem('bb-show') || 'null'); } catch { /* ignore */ }
    if (ask?.board !== boardId) return;
    sessionStorage.removeItem('bb-show');
    getPlan(u.id, ask.plan).then((p) => p && showing.current(p, ask.step, ask.n)).catch((e) => toast(e.message));
  }, [store.status, store.board?.id, boardId]); // eslint-disable-line react-hooks/exhaustive-deps
  const wordsPane = async () => { let pane = boardPaneInUse() || board.panes.find((p) => p.type === 'board'); if (!pane) { pane = newBoardPane(); placePane(pane); await new Promise((r) => setTimeout(r, 50)); } return pane; };
  const dictated = async (text) => {
    const pane = await wordsPane(), page = pane.pages[pane.page];
    const objects = textCard(text, frameFor(pane.id), page.objects);
    store.apply({ kind: 'add', pane: pane.id, page: pane.page, objects });
    toast('Added to the whiteboard.', { label: 'Undo', run: () => store.undo(pane.id) });
  };
  const addPages = async (pages) => {
    const pane = await wordsPane(), at = pane.page;
    store.apply({ kind: 'batch', pane: pane.id, ops: pages.map((page, i) => ({ kind: 'page.add', pane: pane.id, index: at + 1 + i, page })) });
    toast(pages.length > 1 ? `${pages.length} pages added.` : 'Page added.', { label: 'Undo', run: () => store.undo(pane.id) });
  };
  const addCaptions = (text) => {
    const [title, , , ...rest] = text.split('\n');
    const lines = wrap(rest.join('\n').trim(), 64), pages = [];
    for (let i = 0; i < lines.length; i += 24) pages.push(textPage({ title: i ? `${title}, continued` : `${title}: captions`, text: lines.slice(i, i + 24).join('\n') }));
    addPages(pages);
  };
  const bringGroup = useRef(null);
  bringGroup.current = (name, objects) => {
    const clean = objects.map((o) => cleanBoardObject({ ...clone(o), id: uid('g') })).filter(Boolean);
    if (!clean.length) return;
    const ys = clean.map(boundsOf).filter(Boolean), x = Math.min(...ys.map((r) => r.x)), y = Math.min(...ys.map((r) => r.y));
    const page = textPage({ title: name, text: '' });
    page.objects = [page.objects[0], ...clean.map((o) => transformObject(o, { dx: 80 - x, dy: 160 - y }))];
    addPages([page]);
  };
  const onGroupCopy = useCallback((name, objects) => bringGroup.current(name, objects), []);
  // ---------- cutting out, looking up, bringing in ----------
  const [cutting, setCutting] = useState(null); // the pane a part is being cut from
  const [large, setLarge] = useState(null);     // what is shown large
  const [look, setLook] = useState(null);       // the look-up card
  closeLook.current = () => setLook(null);
  const [picture, setPicture] = useState(null); // a picture a part is being cut from
  // A part goes into free room in view, with where it is from; without room it gets a page of its own.
  // Dropped somewhere, it goes exactly there: on a whiteboard, or as a copy over the page of a file.
  const putPart = async (part, drop) => {
    try {
      const over = drop && byId.get(drop.pane), onFile = over && over.type !== 'board';
      const pane = over || await wordsPane(), page = onFile ? { objects: layerOf(pane, pane.page || 0) } : pane.pages[pane.page];
      if (pane.locked || store.board.remoteAccess === 'view') { toast(pane.locked ? `${pane.title} is locked.` : 'This board is shared with you to view.'); return; }
      const frame = drop?.frame || frameFor(pane.id), from = sourceText(part.source);
      let made, need;
      if (part.kind === 'words') {
        if (part.text.length > 2000) { // more than a card holds: pages of text, nothing left out
          const lines = wrap(part.text, 64), pages = [];
          for (let i = 0; i < lines.length; i += 24) pages.push(textPage({ title: i ? `${from || 'Text'}, continued` : from || 'Text', text: lines.slice(i, i + 24).join('\n') }));
          addPages(pages);
          return;
        }
        const size = Math.round(Math.max(18, Math.min(32, frame.w / 44)));
        const w = Math.round(Math.min(frame.w * 0.62, Math.max(size * 11, textWidth(part.text, size) + size + 48)));
        const card = fitCard({ id: uid('c'), type: 'card', kind: 'quote', x: 0, y: 0, w, h: 0, text: part.text, tint: 'white', size, ...(from ? { from: from.slice(0, 200) } : {}), ...(part.source?.url ? { url: part.source.url } : {}) });
        made = [card]; need = { w: card.w, h: card.h };
      } else {
        const o = await imageObject(u.id, part.file, { x: 0, y: 0 }, 1e6), r = part.rect || { x: 0, y: 0, w: o.w, h: o.h };
        const k = Math.min((frame.w * 0.62) / r.w, (frame.h * 0.62) / r.h, part.rect ? 2.2 : 1.2), w = r.w * k, h = r.h * k;
        const size = Math.round(Math.max(13, Math.min(20, frame.w / 70)));
        const label = from ? wrap(from, Math.max(18, Math.round(w / (size * 0.56)))) : [];
        made = [{ ...o, x: 0, y: 0, w, h }, ...(part.notes || []).map((n) => transformObject({ ...clone(n), id: uid('n') }, { sx: k, sy: k, dx: -r.x * k, dy: -r.y * k })),
          ...(label.length ? [{ id: uid('t'), type: 'text', x: 0, y: h + size * 1.5, text: label.join('\n'), size, color: '#33415E', font: 'sans' }] : [])];
        need = { w, h: h + (label.length ? size * (0.6 + label.length * 1.2) : 0) };
      }
      const at = freeSpot(page.objects, frame, need);
      const taken = !drop && page.objects.map(boundsOf).filter(Boolean).some((b) => b.x < at.x + need.w && b.x + b.w > at.x && b.y < at.y + need.h && b.y + b.h > at.y);
      const spot = drop ? { x: Math.round(drop.x - need.w / 2), y: Math.round(drop.y - Math.min(need.h / 2, 40)) } : taken ? { x: 60, y: 60 } : { x: Math.round(at.x), y: Math.round(at.y) };
      const objects = made.map((o) => transformObject(o, { dx: spot.x, dy: spot.y }));
      const index = taken ? pane.page + 1 : pane.page;
      store.apply(taken ? { kind: 'page.add', pane: pane.id, index, page: { id: uid('pg'), background: page.background, objects } } : { kind: 'add', pane: pane.id, page: pane.page || 0, objects });
      // Beside the page it came from, if there is room for both.
      if (L.kind === 'single' && !visible.includes(pane) && !L.maximised) setLayout('two', { quiet: true });
      // Undo, in the dock or on the keyboard, now takes back what was just added.
      if (store.board.layout.active !== pane.id) store.change((b) => { b.layout.active = pane.id; });
      setTool({ tool: 'select' });
      setTimeout(() => {
        const p = store.board.panes.find((x) => x.id === pane.id);
        if (!p) return;
        if (taken && p.pages[p.page]) showAll(p, p.pages[p.page], objects);
        requestSelection(p.id, index || 0, [objects[0].id]);
      }, 60);
      toast(onFile ? 'A copy lies on the page now. The page itself is unchanged.' : taken ? 'Added on a new page of the whiteboard.' : 'Added to the whiteboard.', { label: 'Undo', run: () => store.undo(pane.id) });
    } catch (e) { setImportError(e.message); }
  };
  // With nothing chosen yet, the Google section puts Select in the hand; `lent` is the tool to go back to.
  const lent = useRef(null), chosen = useSelection();
  const lookUp = (start = {}) => {
    const given = start.words || start.ink || start.picture || start.text;
    if (!given && !chosen && !markedWords() && tool.tool !== 'select') { lent.current = tool.tool === 'eraser' || tool.tool === 'laser' ? 'pen' : tool.tool; setTool({ tool: 'select' }); }
    setCard(null); setPalette(false); setShapes(false); setLook((l) => ({ ...start, marked: markedWords(), n: (l?.n || 0) + 1 }));
  };
  // Once nothing is selected and no section is working with the selection, the tool from before is back.
  const lending = !chosen && !look && !astra.open && !maths.open && cutting === null;
  useEffect(() => {
    if (tool.tool !== 'select' || tray === 'Write') { lent.current = null; return undefined; }
    if (!lent.current || !lending) return undefined;
    const back = () => { if (lent.current) setTool({ tool: lent.current }); lent.current = null; };
    let t = setTimeout(back, 400);
    // Never while a finger is drawing a box round something.
    const watch = (e) => { if (e.buttons) clearTimeout(t); else if (e.type === 'pointerup') { clearTimeout(t); t = setTimeout(back, 400); } }, kinds = ['pointerdown', 'pointermove', 'pointerup'];
    for (const k of kinds) window.addEventListener(k, watch, true);
    return () => { clearTimeout(t); for (const k of kinds) window.removeEventListener(k, watch, true); };
  }, [lending, tool.tool, tray]); // eslint-disable-line react-hooks/exhaustive-deps
  const cuttable = (p) => ['pdf', 'image', 'document', 'slides', 'drawing'].includes(p?.type);
  const startCutting = (p, first = null) => { if (!first) setLook(null); firstPick.current = first; setCutting(p.id); };
  const firstPick = useRef(null); // what was chosen on the page before the cutting began
  const clipOf = (pane) => ({ on: cutting === pane.id, start: () => startCutting(pane), stop: () => setCutting(null), first: firstPick, from: (pick) => startCutting(pane, pick), put: putPart,
    drop: (part, x, y) => {
      const el = document.elementsFromPoint(x, y).find((e) => e.closest?.('.surface[data-pane]'))?.closest('.surface'), m = el?.querySelector('svg.ink > g')?.getScreenCTM();
      if (!m) { toast('Drop it on a whiteboard or on a page.'); return false; }
      const at = new DOMPoint(x, y).matrixTransform(m.inverse());
      return putPart(part, { pane: el.dataset.pane, x: at.x, y: at.y, frame: { w: el.clientWidth / m.a, h: el.clientHeight / m.a } });
    }, show: setLarge, look: lookUp, looking: !!look });
  // Cut out from what is in use: its page, or the picture chosen on a whiteboard.
  const cutHere = () => {
    const p = cuttable(activePane) ? activePane : (L.maximised ? [byId.get(L.maximised)] : visible).find(cuttable);
    if (p) { startCutting(p); return; }
    toast('Open a PDF, a document, slides or a picture to cut a part out of it. For a picture on the whiteboard, select it first.', undefined, 7000);
  };
  const partOf = useRef(null);
  partOf.current = async (what, o) => {
    if (what === 'look') { lookUp(o); return; }
    if (o.type === 'card') { setLarge({ kind: 'words', text: o.text, source: o.from ? { title: o.from } : null, placed: true }); return; }
    const url = await store.mediaUrl(o.media);
    if (!url) { toast('That picture is not on this device.'); return; }
    if (what === 'show') setLarge({ kind: 'picture', url, placed: true });
    else setPicture({ url });
  };
  useEffect(() => onPart((what, o) => partOf.current(what, o)), []);
  // What is pasted or dropped on the board: pictures and short words go straight on it; for longer
  // words the person first chooses the sentences to show.
  const bring = useRef(null);
  bring.current = async (got) => {
    if (got.files) {
      const pics = got.files.filter((f) => f.type.startsWith('image/') || /\.(png|jpe?g|webp|gif|svg)$/i.test(f.name)), rest = got.files.filter((f) => !pics.includes(f));
      for (const f of pics) await putPart({ kind: 'picture', file: f });
      if (rest.length) importFiles(rest);
      return;
    }
    const url = asLink(got.text);
    if (url) await putPart({ kind: 'words', text: url.length > 300 ? `${url.slice(0, 300)}…` : url, source: { title: '', url } });
    else if (splitSentences(got.text).length > 1) lookUp({ text: got.text });
    else await putPart({ kind: 'words', text: got.text });
  };
  useEffect(() => {
    const busyElsewhere = () => /INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName) || document.activeElement?.isContentEditable || !!document.querySelector('[aria-modal="true"], .save-screen, .studio-scrim');
    const paste = (e) => { if (busyElsewhere()) return; const got = fromTransfer(e.clipboardData); if (got) { e.preventDefault(); bring.current(got); } };
    // Without this a file dropped here would replace the board with the file.
    const over = (e) => { if (!e.target.closest?.('input, textarea')) e.preventDefault(); };
    const drop = (e) => { if (e.target.closest?.('input, textarea')) return; e.preventDefault(); if (busyElsewhere()) return; const got = fromTransfer(e.dataTransfer); if (got) bring.current(got); };
    window.addEventListener('paste', paste); window.addEventListener('dragover', over); window.addEventListener('drop', drop);
    return () => { window.removeEventListener('paste', paste); window.removeEventListener('dragover', over); window.removeEventListener('drop', drop); };
  }, []);
  const goToCard = (r) => {
    setDialog(null);
    const pane = byId.get(r.pane);
    store.change((b) => { const p = b.panes.find((x) => x.id === r.pane); p.page = r.page; b.layout.active = p.id; if (!visible.includes(pane)) { const o = b.layout.order; o.splice(o.indexOf(p.id), 1); o.unshift(p.id); } });
    setTool({ tool: 'select' });
    setTimeout(() => { showAll(pane, pane.pages[r.page], pane.pages[r.page].objects); requestSelection(r.pane, r.page, [r.id]); }, 60);
  };
  const presenting = !!liveId && room.status === 'in' && room.isHost;
  const pub = useRef({ scene: '', frame: '', media: new Set(), timer: 0, ink: 0, inkNext: new Map(), laser: 0, laserNext: undefined });
  const publish = useCallback(() => {
    const st = pub.current;
    if (!presenting || !presented) return;
    const scene = buildScene(presented);
    const frame = frameOf(presentedView, surfaceSize(presented.id));
    const sj = JSON.stringify(scene);
    const fj = JSON.stringify(frame);
    // Images first, once per connection, so the page never points at a missing picture for long.
    for (const hash of mediaHashes(scene)) {
      if (st.media.has(hash)) continue;
      st.media.add(hash);
      getMedia(u.id, hash).then((m) => {
        const mime = m?.mime || m?.blob.type;
        if (!m || m.blob.size > 4 * 1024 * 1024 || !/^image\/(png|jpeg|webp|gif)$/.test(mime)) { toast('An image on this page is too large or not a PNG, JPEG, WebP or GIF, so the audience sees a blank box for it.'); return; }
        const r = new FileReader();
        r.onload = () => room.send({ t: 'media', hash, mime, data: String(r.result).replace(/^data:[^;]*;/, `data:${mime};`) });
        r.readAsDataURL(m.blob);
      }).catch(() => {});
    }
    if (sj !== st.scene) { st.scene = sj; st.frame = fj; room.send({ t: 'scene', scene, frame }); }
    else if (fj !== st.frame) { st.frame = fj; room.send({ t: 'frame', frame }); }
  }, [presenting, presented, presentedView, room.send, u.id, toast]);
  // A new connection (start, reconnect) starts from nothing: send everything again.
  useEffect(() => { if (presenting) pub.current = { ...pub.current, scene: '', frame: '', media: new Set() }; }, [presenting]);
  const publishRef = useRef(publish);
  publishRef.current = publish;
  // Throttled, not debounced: a long pan still updates the audience about 16 times a second.
  useEffect(() => {
    if (!presenting || pub.current.timer) return;
    pub.current.timer = setTimeout(() => { pub.current.timer = 0; publishRef.current(); }, 60);
  }, [publish, store.version, presented?.page, box.width, box.height, L?.kind, L?.maximised]);
  useEffect(() => () => clearTimeout(pub.current.timer), []);
  // Ink in progress and the laser go out at most every 50 and 33 ms; the last sample always does.
  const onLiveInk = useCallback((stroke, doneId) => {
    const st = pub.current;
    if (!presenting && !showingRef.current) return;
    if (stroke) {
      recFeed.current.set({ ink: { ...recFeed.current.get().ink, [stroke.id]: stroke } });
      if (!presenting) return;
      st.inkNext.set(stroke.id, stroke); // several people may be writing: the newest state of each stroke
      if (st.ink) return;
      st.ink = setTimeout(() => {
        st.ink = 0;
        for (const k of st.inkNext.values()) room.send({ t: 'ink', stroke: cleanObject(k) });
        st.inkNext.clear();
      }, 50 * Math.max(1, Object.keys(recFeed.current.get().ink).length / 4)); // the room takes 90 messages a second
      return;
    }
    st.inkNext.delete(doneId);
    if (!st.inkNext.size) { clearTimeout(st.ink); st.ink = 0; }
    // After pen-up the page (with the finished stroke or the shape it became) goes first.
    setTimeout(() => {
      if (presenting) { publishRef.current(); room.send({ t: 'ink', cancel: doneId }); }
      const { [doneId]: _, ...rest } = recFeed.current.get().ink;
      recFeed.current.set({ ink: rest });
    }, 0);
  }, [presenting, room.send]);
  const onLaser = useCallback((w) => {
    const st = pub.current;
    if (!presenting && !showingRef.current) return;
    st.laserNext = w;
    recFeed.current.set({ pointer: w ? { x: w.x, y: w.y } : null });
    if (!presenting) return;
    if (!w) { clearTimeout(st.laser); st.laser = 0; room.send({ t: 'pointer', off: true }); return; }
    if (st.laser) return;
    st.laser = setTimeout(() => { st.laser = 0; const p = st.laserNext; if (p) room.send({ t: 'pointer', x: Math.round(p.x * 10) / 10, y: Math.round(p.y * 10) / 10 }); }, 33);
  }, [presenting, room.send]);
  const showingRef = useRef(false);
  const presentingProps = useMemo(() => ({ onLiveInk, onLaser }), [onLiveInk, onLaser]);

  // ---------- on air without a class: recording the board, a stream, a window for a call ----------
  const own = useOwnMedia(toast);
  // The page and the teacher’s own voice, camera and screen. In a class these are the class
  // controls’; a student’s camera or voice is never among them.
  const ownSource = () => ({
    svg: recSource.current?.querySelector('svg.audience-stage') || null,
    screen: own.screen || media.localScreen,
    cams: [own.cam || media.localCam].filter(Boolean).map((stream) => ({ name: u.displayName || 'Teacher', stream })),
  });
  const ownAudio = () => (own.mic ? own.mic.getAudioTracks() : [media.micTrack]);
  const air = useOnAir({ source: ownSource, audio: ownAudio, title: board?.title || 'Board', toast });

  // ---------- recording ----------
  // The recorder draws a hidden copy of the audience view (the same scene data the audience
  // gets), a screen being shared, and cameras. Images are given to it as data URLs because an
  // SVG drawn into a video frame cannot load anything else.
  const recFeed = useRef(null);
  if (!recFeed.current) recFeed.current = createFeed();
  const recSource = useRef(null);
  const soloRec = useRef(true);
  const dataUrls = useRef(new Map());
  const recMediaUrl = useCallback((hash) => {
    if (!dataUrls.current.has(hash)) {
      dataUrls.current.set(hash, getMedia(u.id, hash).then((m) => (m ? new Promise((res) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = () => res(null); r.readAsDataURL(m.blob); }) : null)).catch(() => null));
    }
    return dataUrls.current.get(hash);
  }, [u.id]);
  const recording = useRecording({
    room, owner: u.id, sessionId: liveId, title: room.session?.title || board?.title || 'Session',
    source: () => (soloRec.current ? ownSource() : {
      svg: recSource.current?.querySelector('svg.audience-stage') || null,
      screen: media.localScreen,
      cams: [...(media.localCam ? [{ name: room.you?.name || u.displayName || 'Host', stream: media.localCam }] : []), ...media.remote.filter((x) => x.cam).map((x) => ({ name: x.name, stream: x.cam }))],
    }),
    audio: () => (soloRec.current ? ownAudio() : [media.micTrack, ...media.remote.filter((x) => x.audio).flatMap((x) => x.audio.getAudioTracks())]),
  });
  const solo = !!recording.rec && !recording.rec.sessionId;
  soloRec.current = solo || !liveId;
  const onAir = solo || !!air.out;
  useEffect(() => { if (!onAir) own.stopAll(); }, [onAir]);
  // A class starting takes over the microphone and camera, so there is one switch for each.
  useEffect(() => { if (liveId) { own.stop('mic'); own.stop('cam'); } }, [liveId]);
  showingRef.current = onAir;
  const [recShare, setRecShare] = useState(null);
  const [golive, setGolive] = useState(null); // the way of going live being set up, or 'pick'

  // ---------- keyboard ----------
  useEffect(() => {
    const typing = () => /INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName) || document.activeElement?.isContentEditable;
    const down = (e) => {
      if (typing()) return;
      const mod = e.ctrlKey || e.metaKey;
      if (mod && e.key.toLowerCase() === 'z') { e.preventDefault(); if (activePane) (e.shiftKey ? store.redo : store.undo)(activePane.id); return; }
      if (mod && e.key.toLowerCase() === 'y') { e.preventDefault(); if (activePane) store.redo(activePane.id); return; }
      if (mod && e.key.toLowerCase() === 's') { e.preventDefault(); store.save().then(() => toast('Saved on this device')); return; }
      if (mod || e.altKey) return;
      // Space presses the button the keyboard is on; anywhere else it holds the page for dragging.
      if (e.key === ' ' && document.activeElement?.matches('button:focus-visible, a:focus-visible, [role="button"]:focus-visible, summary:focus-visible')) return;
      if (e.key === ' ' && !e.repeat) { e.preventDefault(); setToolState((t) => ({ ...t, spaceHeld: true })); return; }
      if (e.key === 'Escape' && focus) { setFocus(false); return; }
      if (e.key.toLowerCase() === 's') { setTool({ tool: 'shapes' }); setShapes((o) => (o ? 'keys' : 'open')); return; }
      const map = { p: 'pen', h: 'highlighter', e: 'eraser', t: 'text', v: 'select', l: 'laser' };
      if (map[e.key.toLowerCase()]) setTool({ tool: map[e.key.toLowerCase()] });
      else if (e.key === 'f') setFocus((f) => !f);
      else if (e.key === 'c') cutHere();
      else if (e.key === 'g') { e.preventDefault(); lookUp(); }
      else if (e.key === '?') setDialog('keys');
      else if (/^[1-4]$/.test(e.key)) applyColour(QUICK_COLOURS[Number(e.key) - 1].hex);
    };
    const up = (e) => { if (e.key === ' ') setToolState((t) => ({ ...t, spaceHeld: false })); };
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    return () => { window.removeEventListener('keydown', down); window.removeEventListener('keyup', up); };
  }, [activePane, store, focus, setTool, toast]);

  if (store.status === 'loading') return <LoadingState page label="Opening board" />;
  if (store.status !== 'ready') {
    return (
      <div className="shell"><BoardNote title={store.status === 'missing' ? 'Board not found on this device' : 'This board could not be opened'} actions={<button className="btn primary" onClick={() => go('/')}><Icon name="home" />Back to home</button>}>
        <p>{store.status === 'missing' ? 'It may have been deleted, or it belongs to another account on this display.' : store.message}</p>
      </BoardNote></div>
    );
  }

  // Closing gives the room back to what is still open: beside nothing, a whiteboard fills the screen.
  // An empty pane is left only when nothing else is there to show.
  const closePane = (pane) => {
    const was = structuredClone(store.board.layout), gone = store.board.panes.filter((x) => x.id === pane.id || x.type === 'empty');
    store.change((b) => {
      const shown = b.layout.order.slice(0, LAYOUTS[b.layout.kind].panes).filter((id) => id !== pane.id), real = (id) => b.panes.some((x) => x.id === id && x.type !== 'empty' && x.id !== pane.id);
      const keep = shown.filter(real), rest = b.layout.order.filter((id) => real(id) && !keep.includes(id));
      if (!keep.length && rest.length) keep.push(rest.shift());
      if (!keep.length) { const e = { id: uid('pane'), type: 'empty', title: 'Empty pane' }; b.panes.push(e); keep.push(e.id); }
      b.layout.order = [...keep, ...rest];
      b.panes = b.panes.filter((x) => b.layout.order.includes(x.id));
      b.layout.kind = ['single', 'two', 'three', 'four'][keep.length - 1];
      b.layout.maximised = null;
      b.layout.active = keep[0];
    });
    toast(`${pane.title} closed`, { label: 'Undo', run: () => store.change((b) => {
      const back = gone.filter((x) => !b.panes.some((y) => y.id === x.id));
      const fresh = b.panes.filter((x) => !was.order.includes(x.id) && x.type !== 'empty').map((x) => x.id);
      b.panes = [...b.panes.filter((x) => x.type !== 'empty' || was.order.includes(x.id)), ...back];
      Object.assign(b.layout, was, { order: [...was.order.filter((id) => b.panes.some((x) => x.id === id)), ...fresh] });
    }) });
  };
  // An experiment or a model goes back to the list it was chosen from.
  const backOf = (pane) => {
    const area = pane.type === 'sim' && Object.keys(AREAS).find((a) => AREAS[a].some((x) => x.id === pane.sim));
    const to = area ? `lab:${area}` : pane.type === 'sim' ? 'lab:Chemistry' : pane.type === 'model' && pane.model ? 'models' : pane.type === 'game' ? 'games' : null;
    return to && (() => { closePane(pane); setDialog(to); });
  };
  const paneMenu = (pane) => (
    <>
      <hr />
      <button className="menu-item" onClick={() => store.change((b) => { b.layout.maximised = b.layout.maximised === pane.id ? null : pane.id; b.layout.active = pane.id; })}>
        {L.maximised === pane.id ? 'Restore layout' : 'Maximise this pane'}
      </button>
      {visible.length > 1 && !L.maximised && (
        <button className="menu-item" onClick={() => store.change((b) => {
          const o = b.layout.order;
          const n = LAYOUTS[b.layout.kind].panes;
          const i = o.indexOf(pane.id);
          const j = (i + 1) % n;
          [o[i], o[j]] = [o[j], o[i]];
        })}>Swap with the next pane</button>
      )}
      {pane.type !== 'empty' && !['workbook', 'sim', 'game'].includes(pane.type) && (
        <button className="menu-item" onClick={() => store.change((b) => { const p = b.panes.find((x) => x.id === pane.id); p.locked = !p.locked; })}>
          {pane.locked ? 'Unlock writing' : 'Lock this pane'}
        </button>
      )}
      {hidden.length > 0 && <p className="menu-label">Show here instead</p>}
      {hidden.map((h) => (
        <button key={h.id} className="menu-item" onClick={() => store.change((b) => { const o = b.layout.order; const i = o.indexOf(pane.id), j = o.indexOf(h.id); o[i] = h.id; o[j] = pane.id; b.layout.active = h.id; })}>{h.title}</button>
      ))}
      <button className="menu-item danger" onClick={() => closePane(pane)}>Close pane</button>
    </>
  );

  const shownRects = L.maximised ? [rects[0]] : rects;
  const shownPanes = L.maximised ? [byId.get(L.maximised)] : visible;
  // A whiteboard on its own fills the screen, and the tools float over it. On a dark one they are dark too.
  const full = shownPanes.length === 1 && shownPanes[0]?.type === 'board';
  // On a clean full-screen board even the bar goes: its name and how it is saved float over the page.
  const calm = simple && full && !liveId;
  const inkPane = full ? shownPanes[0] : activePane?.type === 'board' ? activePane : null;
  const inkDark = !!inkPane && paperOf(inkPane.pages[inkPane.page].background).dark;
  const dark = full && inkDark;
  const fresh = full && !begun && !liveId && !focus && tool.tool === 'pen' && board.panes.length === 1 && shownPanes[0].pages.length === 1 && !shownPanes[0].pages[0].objects.length && !shownPanes[0].locked && board.remoteAccess !== 'view';
  const cardPane = card && shownPanes.find((p) => p?.id === card.pane && p.type === 'board');
  const dividers = [];
  if (!L.maximised && rects.length > 1) {
    const r0 = rects[0];
    const vertical = rects[1].x > r0.x;
    dividers.push(vertical
      ? <div key="dv" className="divider v" style={{ left: r0.x + r0.width, top: 0, height: box.height, width: DIVIDER }} onPointerDown={(e) => onDivider(e, 'x')} onKeyDown={(e) => dividerKey(e, 'ArrowLeft', 'ArrowRight')} tabIndex={0} aria-valuenow={Math.round((L.ratio ?? 0.5) * 100)} aria-valuemin={30} aria-valuemax={70} role="separator" aria-orientation="vertical" aria-label="Resize panes" />
      : <div key="dh" className="divider h" style={{ top: r0.y + r0.height, left: 0, width: box.width, height: DIVIDER }} onPointerDown={(e) => onDivider(e, 'y')} onKeyDown={(e) => dividerKey(e, 'ArrowUp', 'ArrowDown')} tabIndex={0} aria-valuenow={Math.round((L.ratio ?? 0.5) * 100)} aria-valuemin={30} aria-valuemax={70} role="separator" aria-orientation="horizontal" aria-label="Resize panes" />);
  }

  const isActiveBoardTool = (t) => tool.tool === t;
  const T = (t, icon, label, extra = {}) => ({ label, icon, run: () => setTool({ tool: t }), pressed: isActiveBoardTool(t), ...extra });
  const activeBoardPane = activePane?.type === 'board' ? activePane : null;
  const sharing = !!activeBoardPane && together.pane === activeBoardPane.id;
  const importHere = () => { importTarget.current = null; fileInput.current.click(); };
  const corporate = workspace === 'corporate';
  const mayPlan = can(u, 'session.run');
  const mayRecord = ALONE || (canHost && can(u, 'media.record'));
  // Homework is given to a class from here, with this board; without a server it is a note on the board.
  const mayAssign = givesWork(u) && !board.marking && !isWorkBoard(boardId) && board.remoteAccess !== 'view';
  const homework = () => (mayAssign && !offline ? setDialog('assign') : addNote('Homework:', { tint: 'blue' }));
  const live = (label, icon, tab) => !ALONE && { label, icon, ...(canHost ? {} : { disabled: true, hint: 'Your account cannot run live sessions' }), run: () => (tab ? openPanel(tab) : liveId ? openPanel('people') : setStudioOpen(true)) };
  // Everything the board can do, under B, by what it is for.
  const groups = [
    { label: 'Write', icon: 'pen', tint: 'sky', text: 'Pens, shapes, text', items: [
      T('pen', 'pen', 'Pen'), T('highlighter', 'highlight', 'Highlight'), T('eraser', 'eraser', 'Eraser'), T('shapes', 'shapes', 'Shapes', { run: () => { setTool({ tool: 'shapes' }); setShapes('open'); } }), T('text', 'text', 'Text'), T('select', 'select', 'Select'), T('laser', 'laser', 'Laser'), T('hand', 'pan', 'Move view'),
      { label: 'Pen settings', icon: 'palette', run: () => setPalette(true) },
      { label: 'Together', icon: 'together', pressed: sharing, disabled: !activeBoardPane || !!activeBoardPane.locked || board.remoteAccess === 'view', hint: activeBoardPane ? 'Two to four people write side by side, each with a colour, an eraser and Undo of their own' : 'Choose a whiteboard first',
        run: () => { if (sharing) stopTogether(); else { if (!['pen', 'highlighter', 'shapes'].includes(tool.tool)) setTool({ tool: 'pen' }); startTogether(activeBoardPane.id); } } },
    ] },
    { label: 'Insert', icon: 'insert', tint: 'mint', text: 'Files, pictures, templates', items: [
      { label: 'File', icon: 'files', run: importHere },
      { label: 'Image', icon: 'image', run: () => imageInput.current.click(), disabled: !board.panes.some((p) => p.type === 'board') },
      { label: 'Template', icon: 'template', run: () => setDialog('templates') },
      { label: 'Sticky note', icon: 'sticky', run: () => addNote('Write here') },
      { label: 'Google', icon: 'search', run: () => lookUp(), hint: 'Search for what is selected, or type what to look for' },
      { label: 'Cut out', icon: 'cut', run: cutHere, hint: 'Take a sentence or a part of a page out, and put it on the whiteboard' },
      ...(canListen() ? [{ label: 'Dictate', icon: 'mic', run: () => setDialog('dictate') }] : []),
      { label: 'Whiteboard', icon: 'board', run: () => placePane(newBoardPane(`Whiteboard ${board.panes.filter((p) => p.type === 'board').length + 1}`)) },
    ] },
    { label: 'Maths', icon: 'maths', tint: 'lilac', text: 'Hands-on, solve, graph', items: [
      { label: 'Hands-on', icon: 'blocks', run: () => setDialog('lab:Maths'), hint: 'Clocks, blocks, fractions, triangles, circles, graphs and chance' },
      { label: 'Calculator', icon: 'calculator', run: () => openMathsPanel('calculate') },
      { label: 'Solve', icon: 'maths', run: () => openMathsPanel('algebra') },
      { label: 'Equation', icon: 'equation', run: () => openMathsPanel('equation') },
      { label: 'Graph', icon: 'graph', run: () => openMathsPanel('graph') },
      { label: 'Ruler', icon: 'ruler', run: () => takeOut('ruler') },
      { label: 'Protractor', icon: 'protractor', run: () => takeOut('protractor') },
      { label: 'Compass', icon: 'compass', run: () => takeOut('compass') },
    ], note: 'Worked out on this device. Answers are checked, and you see how.' },
    { label: 'Science', icon: 'flask', tint: 'mint', text: 'Experiments, elements, 3D', items: [
      { label: 'Chemistry', icon: 'flask', run: () => setDialog('lab:Chemistry') },
      { label: 'Physics', icon: 'magnet', run: () => setDialog('lab:Physics') },
      { label: 'Biology', icon: 'leaf', run: () => setDialog('lab:Biology') },
      { label: 'Periodic table', icon: 'elements', run: () => addSim('elements', 'Periodic table') },
      { label: '3D model', icon: 'model', run: () => setDialog('models') },
    ], note: 'Experiments are worked out on this device. They show the idea, not every detail of a real laboratory.' },
    { label: 'Activities', icon: 'activities', tint: 'coral', text: 'Names, groups, games', items: [
      card_('names'), card_('groups'),
      { label: 'Games', icon: 'game', run: () => setDialog('games'), hint: 'Quiz, sort, match, order, gaps and cards, from your own words' },
      ...(corporate ? [] : [{ label: 'Timer', icon: 'timer', run: () => setTimer(true) }]),
      card_('signs'), card_('noise'), card_('scores'), card_('dice'),
    ], note: 'For the room you are in. Names stay on this device, and nothing here is shown to a live audience.' },
    { label: corporate ? 'Meeting' : 'Class', icon: corporate ? 'corporate' : 'education', tint: 'honey', text: corporate ? 'Agenda, vote, record, live' : ALONE ? 'Lesson plan, homework, record' : 'Lesson plan, quiz, record, live', items: [
      mayPlan && { label: corporate ? 'Agenda' : 'Lesson plan', icon: 'plan', run: () => (lesson.on ? openCard('lesson') : setDialog('lessons')) },
      corporate && { label: 'Timer', icon: 'timer', run: () => setTimer(true) },
      corporate ? live('Vote', 'vote', 'polls') : live('Quiz', 'quiz', 'polls'),
      !corporate && live('Roll call', 'rollcall', 'people'),
      live('Chat', 'chat', 'chat'),
      corporate ? { label: 'Decision', icon: 'decision', run: () => addNote('Decision:', { kind: 'task', tint: 'navy' }) } : { label: 'Homework', icon: 'homework', run: homework },
      { label: 'Actions', icon: 'tasks', run: () => setDialog('actions') },
      { label: 'Record', icon: 'record', disabled: !mayRecord || !!recording.rec, hint: !mayRecord ? 'Your account cannot record' : recording.rec ? 'Already recording' : 'Record this board and your voice, then send it', run: () => setDialog('record') },
      { label: 'Go live', icon: 'live', disabled: !canHost && !ALONE, hint: canHost || ALONE ? 'To your class, YouTube, Discord and other places' : 'Your account cannot run live sessions', run: () => setGolive('pick') },
    ].filter(Boolean), note: ALONE ? 'Live classes need the full Bright Board server.' : liveId ? 'You are live. The side panel is never shown to the audience.' : 'Nothing is broadcast until you start it.' },
    { label: 'Board', icon: 'layers', tint: 'coral', text: 'Pages, layout, save', items: [
      { label: 'New page', icon: 'plus', disabled: !activeBoardPane, run: () => activeBoardPane && store.apply({ kind: 'page.add', pane: activeBoardPane.id, index: activeBoardPane.page + 1, page: { id: uid('pg'), background: activeBoardPane.pages[activeBoardPane.page].background, objects: [] } }) },
      { label: 'All pages', icon: 'layers', disabled: !activeBoardPane, run: () => openCard('pages', activeBoardPane.id) },
      { label: 'Background', icon: 'paper', disabled: !activeBoardPane, run: () => openCard('paper', activeBoardPane.id) },
      { label: 'Split', icon: 'split', run: () => setSplitOpen(true) },
      { label: ALONE ? 'Save' : 'Save and share', icon: ALONE ? 'save' : 'share', run: () => setSaveOpen(true) },
      ...(simple ? [] : [{ label: focus ? 'Exit focus' : 'Focus', icon: focus ? 'restore' : 'focus', run: () => setFocus(!focus) },
      { label: 'Undo', icon: 'undo', disabled: !activePane || !store.canUndo(activePane.id), run: () => store.undo(activePane.id), keepOpen: true },
      { label: 'Redo', icon: 'redo', disabled: !activePane || !store.canRedo(activePane.id), run: () => store.redo(activePane.id), keepOpen: true }]),
      { label: 'Full toolbar', icon: 'sliders', pressed: !simple, hint: 'Keep every tool on the screen, on this display', run: () => { const next = simple ? 'full' : 'simple'; try { localStorage.setItem(BAR_KEY, next); } catch { /* for this visit only */ } setBar(next); } },
      { label: 'Keyboard', icon: 'keyboard', run: () => setDialog('keys') },
      { label: 'Display', icon: 'settings', run: () => go('/settings/display') },
    ] },
    mayAstra && { label: 'Astra', icon: 'astra', tint: 'sky', text: 'Say what you need', items: [
      { label: 'Ask Astra', icon: 'astra', run: () => openAstra({ command: 'ask' }) },
      { label: 'Summarise', icon: 'notes', run: () => openAstra({ command: 'summarise' }) },
      { label: 'Write a quiz', icon: 'quiz', run: () => openAstra({ command: 'quiz' }) },
      { label: 'Diagram', icon: 'shapes', run: () => openAstra({ command: 'diagram' }) },
      { label: 'Research', icon: 'web', run: () => openAstra({ scope: 'web' }) },
    ], note: 'Astra reads only what you choose, and shows what it would add first. ' + (CLAUDE ? 'Answers come from Claude and use your own Claude plan.' : DEVICE ? 'Its built-in AI works on this device; translating and rewriting need your organisation’s server.' : 'It runs on a server your organisation controls.') },
  ].filter(Boolean);
  // What the built-in AI in Astra may do when it is told to in words: the same buttons as behind B, with what
  // was read from the words filled in. It opens the screens for recording, going live, homework and sending;
  // the teacher presses Start or Send there.
  const act = async (kind, d) => {
    const press = (...labels) => {
      const it = groups.flatMap((g) => g.items).find((i) => i && labels.includes(i.label));
      if (!it) return { why: ALONE ? 'That needs the full Bright Board server.' : 'That is not on this board.' };
      if (it.disabled) return { why: it.hint || 'That cannot be used just now.' };
      it.run(); return { ok: true };
    };
    const onPage = (fn) => { const p = boardPaneInUse(); if (!p) return { why: 'Add a whiteboard first: B, Insert, Whiteboard.' }; if (p.locked) return { why: `${p.title} is locked.` }; fn(p); return { ok: true }; };
    const out = (k) => { setCards((c) => (c.includes(k) ? c : [...c, k])); return { ok: true }; };
    const instrument = (k) => { const now = getKit(); return now[k] ? { ok: true } : onPage(() => takeOut(k)); };
    const hold = (t) => onPage(() => { closeShapes(); setTool({ tool: t }); });
    switch (kind) {
      case 'timer': setTimer({ s: d.seconds || 0, n: Date.now() }); return { ok: true, say: d.seconds ? 'The timer is running.' : undefined };
      case 'stopwatch': setTimer({ up: true, n: Date.now() }); return { ok: true, say: 'The stopwatch is running.' };
      case 'groups': setGroupWish(d.n ? { n: d.n, by: d.size ? 'size' : 'groups', at: Date.now() } : null); return out('groups');
      case 'names': case 'signs': case 'noise': case 'scores': case 'dice': return out(kind);
      case 'games': if (d.game) { openReady.current(['game', d.game]); return { ok: true }; } return press('Games');
      case 'lab': setDialog(`lab:${d.subject || 'Chemistry'}`); return { ok: true };
      case 'sim': openReady.current(['sim', d.sim]); return { ok: true };
      case 'model3d': return press('3D model');
      case 'calculator': return press('Calculator');
      case 'equation': return press('Equation');
      case 'graph': return press('Graph');
      case 'ruler': case 'protractor': case 'compass': return instrument(kind);
      case 'pen': return onPage(() => { closeShapes(); setTool({ tool: 'pen', ...(d.colour ? { color: d.colour } : {}), ...(d.wider ? { width: Math.min(24, Math.max(1, tool.width + d.wider * 3)) } : {}) }); });
      case 'highlighter': case 'eraser': case 'text': case 'select': case 'laser': return hold(kind);
      case 'shape': {
        if (!d.form) return press('Shapes');
        const r = onPage(() => pickShape(d.form));
        return r.ok ? { ok: true, say: `${FORMS[d.form].name}: draw it on the board, or tap to place one.` } : r;
      }
      case 'page_new': return onPage((p) => store.apply({ kind: 'page.add', pane: p.id, index: p.page + 1, page: { id: uid('pg'), background: p.pages[p.page].background, objects: [] } }));
      case 'pages': {
        if (!d.page && !d.end) return onPage((p) => openCard('pages', p.id));
        const p = boardPaneInUse(), i = !p || d.end === 'first' ? 0 : d.end === 'last' ? p.pages.length - 1 : d.page - 1;
        if (!p?.pages[i]) return { why: p ? `This board has ${p.pages.length} page${p.pages.length === 1 ? '' : 's'}.` : 'There is no whiteboard here.' };
        store.change((b) => { b.panes.find((x) => x.id === p.id).page = i; });
        return { ok: true, say: `This is page ${i + 1}.` };
      }
      case 'background': return d.paper ? onPage((p) => { const page = p.pages[p.page]; if (page.background !== d.paper) store.apply({ kind: 'page.background', pane: p.id, index: p.page, before: page.background, after: d.paper }); }) : onPage((p) => openCard('paper', p.id));
      case 'undo': case 'redo': {
        const p = [activePane, boardPaneInUse()].find((x) => x && (kind === 'undo' ? store.canUndo : store.canRedo)(x.id));
        if (!p) return { why: `There is nothing to ${kind}.` };
        store[kind](p.id); return { ok: true };
      }
      case 'focus': setFocus(true); return { ok: true };
      case 'template': { const { templateById } = await import('@shared/templates.js'), t = d.template && templateById(d.template); if (!t) return press('Template'); return onPage(() => useTemplate(t)); }
      case 'note': return onPage(() => addNote(d.words || 'Write here'));
      case 'google': lookUp(d.words ? { words: d.words } : {}); return { ok: true };
      case 'close': {
        if (d.what === 'record' || d.what === 'live') return { why: d.what === 'record' ? 'Press the square in the recording bar at the top. I do not stop a recording myself.' : 'Press End at the top. I do not end a class or a stream myself.' };
        if (['ruler', 'protractor', 'compass'].includes(d.what)) { if (getKit()[d.what]) takeOut(d.what); return { ok: true }; }
        if (!d.what || d.what === 'timer') setTimer(false);
        if (!d.what) setCards([]); else setCards((c) => c.filter((k) => k !== d.what));
        return { ok: true };
      }
      default: return press(...({ split: ['Split'], save: ['Save', 'Save and share'], keyboard: ['Keyboard'], display: ['Display'], file: ['File'], image: ['Image'], cut: ['Cut out'], dictate: ['Dictate'], whiteboard: ['Whiteboard'], lessonplan: ['Lesson plan', 'Agenda'], homework: ['Homework'], vote: ['Quiz', 'Vote'], rollcall: ['Roll call'], chat: ['Chat'], record: ['Record'], golive: ['Go live'], actions: ['Actions'] }[kind] || []));
    }
  };
  const hand = u.profile?.writingHand || 'right';

  const people = liveId ? room.people.filter((p) => p.state === 'in') : [];
  const state = store.saveState.error ? 'error' : busy ? 'busy' : board?.remoteAccess === 'view' ? 'view' : board?.storage === 'org' && sync ? sync.state : 'here';
  const saveIcon = { view: 'lock', error: 'warning', failed: 'warning', conflict: 'warning', offline: 'cloudOff', syncing: 'save' }[state] || 'cloudCheck';
  const loud = ['error', 'busy', 'view', 'offline', 'conflict', 'failed'].includes(state); // says so in words, not by its icon alone
  const saved = store.saveState.at ? `Saved on this device · ${timeAgo(store.saveState.at)}` : 'Saved on this device';
  const pickShape = (id, keyed) => { setTool({ tool: 'shapes', form: id }); closeShapes(keyed); };
  const toolButton = (t, icon, label) => (
    <button className="tool" aria-pressed={tool.tool === t} aria-label={label} {...(t === 'shapes' ? { 'data-shapes-toggle': true, 'aria-haspopup': 'dialog', 'aria-expanded': !!shapes, title: tool.form ? `Shapes: ${FORMS[tool.form]?.name}` : undefined } : {})} {...(t === 'pen' ? { 'data-palette-toggle': true, title: 'Pen. Press again for its settings' } : {})}
      onClick={(e) => { if (t === 'shapes') { setTool({ tool: t }); setPalette(false); setShapes(shapes ? false : e.detail === 0 ? 'keys' : 'open'); return; } setShapes(false); if (t === 'pen' && tool.tool === 'pen') setPalette(!palette); else { setTool({ tool: t }); setPalette(false); } }}>{t === 'shapes' && tool.tool === t && isForm(tool.form) ? <FormPic id={tool.form} size={28} /> : <Pic name={icon} />}<span className="lbl">{label}</span></button>
  );
  // A game takes the whole board; closing it, or Back, brings the board again.
  const addGame = (title, game) => { const id = uid('pane'); placePane({ id, type: 'game', title, game }); store.change((b) => { b.layout.maximised = id; b.layout.active = id; }); };
  openReady.current = async ([kind, id]) => {
    if (kind === 'sim') { const { simById } = await import('@shared/sims.js'), s = simById(id); if (s) addSim(s.id, s.name); return; }
    const { READY, cleanGame } = await import('@shared/games.js'), r = READY.find((x) => x.id === id); if (r) addGame(r.title, cleanGame(r.game));
  };
  const addSim = (sim, title) => placePane({ id: uid('pane'), type: 'sim', title, sim });
  // The clean board: only B is on it. A group chosen there brings its tools to one tray, which stays
  // until it is put away. What is in the hand is always shown, so putting the tray away picks the pen up again.
  const trayName = !simple || focus ? null : sharing || (tool.tool !== 'pen' && !tray) ? 'Write' : tray;
  const trayGroup = groups.find((g) => g.label === trayName);
  const putAway = () => { setTray(null); setPalette(false); setShapes(false); if (sharing) stopTogether(); if (tool.tool !== 'pen') setTool({ tool: 'pen' }); };
  const openTray = (label, keyed) => { if (label !== 'Write' && tool.tool === 'select' && chosen) lent.current = 'pen'; else if (label !== 'Write' && !sharing && tool.tool !== 'pen' && !lent.current) setTool({ tool: 'pen' }); setPalette(false); setShapes(false); setTray(label); if (keyed) setTimeout(() => document.querySelector('.tray .tool')?.focus()); };
  const loudNow = loud || !!store.saveState.error;
  const needsTop = !simple || full || liveId || lesson.on || loudNow || (!ALONE && (board.marking || isWorkBoard(boardId)));
  const goHome = async () => { await store.save(); go('/'); };
  const goBoards = async () => { await store.save(); go('/boards'); };
  const myBoards = simple && <button className="btn ghost my-boards" title="Back to all your boards" onClick={goBoards}><Icon name="back" size={20} /><span className="all"><Icon name="boards" size={22} /></span><span className="words">My boards</span></button>;
  const titleField = <input className="title-input" aria-label="Board title" value={board.title} maxLength={120} onChange={(e) => store.change((b) => { b.title = e.target.value; })} />;
  const inkButton = <button className="tool ink-now" data-palette-toggle aria-expanded={palette} aria-label={`Colour, ${colourName(inkOn(tool.color, inkDark))}`} title="Colour and pen settings" onClick={() => setPalette(!palette)}><span className={`swatch on${inkDark ? ' chalk' : ''}`} style={{ '--c': inkOn(tool.color, inkDark) }} /><span className="lbl">Colour</span></button>;
  const penWidth = tool.tool === 'highlighter' ? tool.highlightWidth : tool.width;
  const quickColours = (
    <div className="quick-colours" role="group" aria-label="Quick colours">
      {QUICK_COLOURS.map((c, i) => {
        const ink = inkOn(c.hex, inkDark), on = inkOn(tool.color, inkDark) === ink;
        return <button key={c.hex} className={`swatch${on ? ' on' : ''}${inkDark ? ' chalk' : ''}`} style={{ '--c': ink }} aria-label={`${inkDark ? CHALK_NAMES[i] : c.name} ink (${i + 1})`} aria-pressed={on} onClick={() => applyColour(c.hex)}>{on && <Icon name="check" size={16} />}</button>;
      })}
      <button className="swatch rainbow" data-palette-toggle aria-label="More colours" aria-expanded={palette} onClick={() => setPalette(!palette)} />
    </div>
  );
  const toolsAt = (label) => (e) => { const r = e.currentTarget.getBoundingClientRect(); setLauncherOpen(launcherOpen?.from === label ? false : { from: label, tab: label === 'Tools' ? null : label, x: r.left, y: r.top, size: r.width }); };

  return (
    <div style={{ '--ink-now': inkOn(tool.color, dark), ...(dark ? { background: paperOf(inkPane.pages[inkPane.page].background).bg } : {}) }} className={`board-screen${simple ? ' simple' : ''}${focus ? ' focus' : ''}${dark ? ' dark' : ''}${((liveId && panel.open) || astra.open || maths.open) && !focus ? ' with-panel' : ''}`}>
      <OfflineBanner offline={offline} leaseUntil={me.offlineLeaseUntil} cloud={!me.desktop && board?.storage === 'org'} />
      {!focus && needsTop && (
        <header className={`topbar board-top${liveId ? ' live' : ''}${calm ? ' calm' : ''}`}>
          <div className={`row top-left`}>
            {myBoards}
            {!simple && <button className="home-mark" aria-label="Bright Board home" title="Home" onClick={goHome}><Icon name="home" size={22} /><Wordmark /></button>}
            {!simple && <span className="bar-line" />}
            {liveId && <span className="live-pill" data-testid="live-pill"><span className="dot" />{room.status === 'reconnecting' ? 'Reconnecting' : 'Live'} · {people.length}</span>}
            {!simple && <span className="title-fit" data-title={board.title || ' '}>{titleField}</span>}
            {(!simple || loudNow) && <button className={`btn ghost icon-only save-mark ${state}`} aria-label="Save session" title={busy || store.saveState.error || (board?.storage === 'org' && sync ? sync.error || STATE_LABEL[sync.state] : saved)} onClick={() => setSaveOpen(true)}><Icon name={saveIcon} size={22} /></button>}
            {(!simple || loudNow) && <span className={`save-status${loud ? ' loud' : ''}`} aria-live="polite">
              {busy ? <span className="busy-line"><span>{busy}</span>{busy !== 'Cancelling…' && importAbort.current && <button className="linkbtn" onClick={cancelImport} data-testid="cancel-import">Cancel</button>}</span> : (store.saveState.error ? <span className="error">{store.saveState.error}</span>
                : board?.remoteAccess === 'view' ? <span className="sync-synced" data-testid="sync-status" title="Shared with you to view. Writing is turned off.">View only</span>
                : board?.storage === 'org' && sync ? <span className={`sync-${sync.state}`} data-testid="sync-status" title={sync.error || STATE_LABEL[sync.state]}>{STATE_LABEL[sync.state]}{sync.state === 'synced' && sync.version ? ` · v${sync.version}` : ''}</span>
                : saved)}
            </span>}
          </div>
          <div className="row top-right">
            {!ALONE && (board.marking || isWorkBoard(boardId)) && <Suspense fallback={null}>{board.marking ? <MarkBar me={me} store={store} offline={offline} /> : <WorkBar me={me} store={store} boardId={boardId} offline={offline} />}</Suspense>}
            {lesson.on && <LessonBar lesson={lesson} open={card?.kind === 'lesson'} onOpen={() => (card?.kind === 'lesson' ? setCard(null) : openCard('lesson'))} />}
            {onAir && <OnAirBar air={air} recording={recording} solo={solo} own={own} live={!!liveId} />}
            {liveId && (
              <div className="live-tools">
                <MediaControls media={media} room={room} compact onDevices={() => setDevicesOpen(true)} />
                <RecordControls recording={recording} room={room} compact />
                <CaptionSwitch room={room} compact />
              </div>
            )}
            {liveId ? <button className="btn" onClick={() => setShareOut(true)} data-testid="audience-view" aria-label="Audience" title="Audience view"><Icon name="eye" /><span className="tb-lbl">Audience</span></button>
              : !simple && !lesson.on && <span className="ws-chip"><Icon name={workspace === 'corporate' ? 'corporate' : 'education'} />{workspace === 'corporate' ? 'Corporate' : 'Education'}</span>}
            {!simple && <button className="btn" onClick={() => setSplitOpen(true)} aria-haspopup="dialog" aria-label="Split" title="Split"><Icon name="split" /><span className="tb-lbl">Split</span></button>}
            {liveId ? (
              <button className="btn" aria-pressed={panel.open && !astra.open && !maths.open} onClick={() => { const covered = astra.open || maths.open; setAstra((a) => ({ ...a, open: false })); setMaths((m) => ({ ...m, open: false })); setPanel((p) => ({ ...p, open: covered ? true : !p.open })); }} aria-label="Panel" title="Panel"><Icon name="chat" /><span className="tb-lbl">Panel</span></button>
            ) : !ALONE && !simple && <button className="btn outline" onClick={() => setStudioOpen(true)} disabled={!canHost || offline} aria-label="Live studio" title={canHost ? 'Live studio' : 'Your account cannot run live sessions'}><Icon name="studio" /><span className="tb-lbl keep">Live studio</span></button>}
            {!simple && <button className="btn primary" onClick={() => setSaveOpen(true)} aria-label={ALONE ? 'Save' : 'Share'} title={ALONE ? 'Save' : 'Share'}><Icon name={ALONE ? 'save' : 'share'} /><span className="tb-lbl keep">{ALONE ? 'Save' : 'Share'}</span></button>}
            {liveId && room.you?.role === 'host' && <button className="btn end-live" onClick={() => setConfirmEnd(true)}>End</button>}
            {!simple && <MoreMenu open={more} setOpen={setMore} items={[
              ['files', 'Import', importHere],
              ['search', 'Search on Google', () => lookUp()],
              ['template', 'Templates', () => setDialog('templates')],
              activeBoardPane && ['layers', 'All pages', () => openCard('pages', activeBoardPane.id)],
              activeBoardPane && ['paper', 'Board background', () => openCard('paper', activeBoardPane.id)],
              ['keyboard', 'Keyboard shortcuts', () => setDialog('keys')],
              ['settings', 'Display settings', () => go('/settings/display')],
            ].filter(Boolean)} />}
          </div>
        </header>
      )}
      <div className="board-body">
      <main className={`stage${full ? ' full' : ''}`} ref={stage} onContextMenu={(e) => { if (e.nativeEvent.pointerType === 'mouse' && e.target.closest('.surface')) setLauncherOpen(true); }}>
        <h1 className="sr-only">{board.title || 'Board'}</h1>
        <div className="panes" ref={panesBox}>
          {shownPanes.map((pane, i) => {
            const r = shownRects[i];
            if (!pane || !r) return null;
            const style = { left: r.x, top: r.y, width: r.width, height: r.height };
            if (pane.type === 'empty') {
              return (
                <div key={pane.id} className="pane-slot" style={style}>
                  {i === 0 && !needsTop && !focus && <div className="lead-alone">{myBoards}</div>}
                  <EmptyPane hidden={hidden}
                    onWhiteboard={() => placePane(newBoardPane(`Whiteboard ${board.panes.filter((p) => p.type === 'board').length + 1}`), pane.id)}
                    onFile={() => { importTarget.current = pane.id; fileInput.current.click(); }}
                    onShow={(id) => store.change((b) => { const o = b.layout.order; const a = o.indexOf(pane.id), c = o.indexOf(id); o[a] = id; o[c] = pane.id; b.panes = b.panes.filter((x) => x.id !== pane.id); b.layout.order = o.filter((x) => x !== pane.id); })} />
                </div>
              );
            }
            const View = PANE_VIEW[pane.type];
            return (
              <div key={pane.id} className="pane-slot" style={style}><Lead.Provider value={{ before: i === 0 && !needsTop && !focus ? myBoards : null, back: board.remoteAccess === 'view' ? null : backOf(pane), close: board.remoteAccess === 'view' ? null : () => closePane(pane) }}>
                <Suspense fallback={<div className="pane-loading"><div className="spinner" /></div>}><View pane={pane} store={store} tool={tool} active={activePane?.id === pane.id} maximised={L.maximised === pane.id}
                  onActivate={() => { if (L.active !== pane.id) store.change((b) => { b.layout.active = pane.id; }); }}
                  views={views} setViews={setViews} toast={toast} menuExtra={paneMenu(pane)} slotLabel={`${pane.title} pane`} version={store.version} toBoard={toBoard} openCard={openCard} clip={clipOf(pane)} quiet={simple} onEdit={() => setDialog({ game: { id: pane.id, title: pane.title, game: pane.game } })} inDock={full ? pageCard : undefined}
                  presenting={(presenting || onAir) && presented?.id === pane.id ? presentingProps : null} /></Suspense>
              </Lead.Provider></div>
            );
          })}
          {dividers}
        </div>
        {fresh && !simple && !together.pane && <Starters onGone={() => setBegun(true)} items={[
          { label: 'Start writing', icon: 'pen', tint: 'sky', run: () => setBegun(true) },
          { label: 'Templates', icon: 'template', tint: 'honey', run: () => setDialog('templates') },
          { label: 'Open file', icon: 'files', tint: 'mint', run: importHere },
          mayAstra ? { label: 'Ask Astra', icon: 'astra', tint: 'lilac', run: () => openAstra({ command: 'ask' }) } : { label: 'Background', icon: 'paper', tint: 'lilac', run: () => openCard('paper', shownPanes[0].id) },
        ]} />}
        {!focus && simple && (trayGroup || (full && shownPanes[0].pages.length > 1)) && (
          <nav className={`dock lean ${hand === 'left' ? 'left-hand' : 'right-hand'}`} aria-label="Board tools">
            {trayGroup && (
              <div className="dock-card dock-tools tray" role="group" aria-label={trayGroup.label} onKeyDown={(e) => { if (e.key === 'Escape' && !palette && !shapes && !more) { putAway(); document.querySelector('.launcher')?.focus(); } }}>
                <TrayGrip />
                {trayName === 'Write' ? <>
                  {toolButton('pen', 'pen', 'Pen')}
                  {toolButton('highlighter', 'highlight', 'Highlight')}
                  {toolButton('eraser', 'eraser', 'Eraser')}
                  <span className="dock-sep" />
                  {sharing ? <TogetherDock /> : <>{quickColours}{inkButton}
                    <button className="tool pen-width" data-palette-toggle aria-expanded={palette} aria-label={`Stroke width, ${penWidth} px`} title="Stroke width" onClick={() => setPalette(!palette)}><span className="line" style={{ '--w': `${Math.max(2, Math.min(20, penWidth))}px` }}><i className="mv mv-wide" /></span><span className="lbl">{penWidth} px</span></button></>}
                  <span className="dock-sep" />
                  {toolButton('shapes', 'shapes', 'Shapes')}
                  {toolButton('text', 'text', 'Text')}
                  {toolButton('select', 'select', 'Select')}
                  <span className="dock-sep" />
                  <button className="tool" aria-label="Undo" title="Undo (Ctrl+Z)" disabled={!activePane || !store.canUndo(activePane.id)} onClick={() => store.undo(activePane.id)}><Pic name="undo" /><span className="lbl">Undo</span></button>
                  <button className="tool" aria-label="Redo" title="Redo (Ctrl+Shift+Z)" disabled={!activePane || !store.canRedo(activePane.id)} onClick={() => store.redo(activePane.id)}><Pic name="redo" /><span className="lbl">Redo</span></button>
                  <MoreMenu tool open={more} setOpen={setMore} items={trayGroup.items.filter((it) => ['Laser', 'Move view', 'Pen settings', 'Together'].includes(it.label) && !it.disabled).map((it) => [it.icon, it.label, it.run])} />
                </> : trayGroup.items.map((it) => (
                  <button key={it.label} className="tool" aria-pressed={it.pressed ?? undefined} disabled={it.disabled} title={it.hint} onClick={() => { it.run(); if (!it.keepOpen) setTray(null); }}><Pic name={it.icon} /><span className="lbl">{it.label}</span></button>
                ))}
                <span className="dock-sep" />
                <button className="tool bare put-away" aria-label="Close, put the tools away" title="Put the tools away" onClick={putAway}><Icon name="close" /><span className="lbl">Close</span></button>
              </div>
            )}
            {full && shownPanes[0].pages.length > 1 && <div className="dock-card dock-page"><div ref={setPageCard} /></div>}
          </nav>
        )}
        {!focus && !simple && (
          <nav className={`dock ${hand === 'left' ? 'left-hand' : 'right-hand'}`} aria-label="Board tools">
            <div className="dock-card dock-undo">
              <button className="tool bare" aria-label="Undo" title="Undo (Ctrl+Z)" disabled={!activePane || !store.canUndo(activePane.id)} onClick={() => store.undo(activePane.id)}><Pic name="undo" /><span className="lbl">Undo</span></button>
              <button className="tool bare" aria-label="Redo" title="Redo (Ctrl+Shift+Z)" disabled={!activePane || !store.canRedo(activePane.id)} onClick={() => store.redo(activePane.id)}><Pic name="redo" /><span className="lbl">Redo</span></button>
            </div>
            <div className="dock-card dock-tools">
              {toolButton('select', 'select', 'Select')}
              {toolButton('pen', 'pen', 'Pen')}
              {toolButton('highlighter', 'highlight', 'Highlight')}
              {toolButton('eraser', 'eraser', 'Eraser')}
              {toolButton('shapes', 'shapes', 'Shapes')}
              {toolButton('text', 'text', 'Text')}
              <button className="tool" data-launcher-toggle aria-haspopup="dialog" aria-expanded={launcherOpen?.from === 'Insert'} aria-label="Insert" onClick={toolsAt('Insert')}><Pic name="insert" /><span className="lbl">Insert</span></button>
              <button className="tool opt" aria-pressed={maths.open && !astra.open} onClick={() => (maths.open && !astra.open ? setMaths((m) => ({ ...m, open: false })) : openMathsPanel(maths.tab))} aria-label="Maths" data-testid="open-maths"><Pic name="maths" /><span className="lbl">Maths</span></button>
              <button className="tool" data-launcher-toggle aria-haspopup="dialog" aria-expanded={launcherOpen?.from === 'Tools'} aria-label="Tools" onClick={toolsAt('Tools')}><Pic name="grid" /><span className="lbl">Tools</span></button>
              <span className="dock-sep" />
              {sharing ? <TogetherDock /> : (
                quickColours
              )}
              {mayAstra && <><span className="dock-sep" /><button className="tool" aria-pressed={astra.open} onClick={() => (astra.open ? setAstra((a) => ({ ...a, open: false })) : openAstra())} aria-label="Astra" data-testid="open-astra"><Pic name="astra" /><span className="lbl">Astra</span></button></>}
            </div>
            <div className="dock-card dock-page">
              {full && <><div ref={setPageCard} /><span className="dock-sep" /></>}
              <button className="tool bare" aria-label="Focus" title="Focus: only the board (F)" onClick={() => setFocus(true)}><Pic name="focus" /><span className="lbl">Focus</span></button>
            </div>
          </nav>
        )}
        {card?.kind === 'paper' && cardPane && <PaperPanel pane={cardPane} apply={store.apply} onClose={() => setCard(null)} />}
        {card?.kind === 'pages' && cardPane && <PagesPanel pane={cardPane} version={store.version} store={store} onClose={() => setCard(null)} />}
        {card?.kind === 'lesson' && lesson.on && <LessonCard lesson={lesson} onShow={showPart} onEdit={async () => { await store.save(); go(`/lesson/${lesson.plan.id}`); }} onClose={() => setCard(null)} />}
        {look && <GooglePanel start={look} mediaUrl={store.mediaUrl} objectsOf={(sel) => { const p = byId.get(sel.pane); return p ? layerOf(p, sel.page).filter((o) => sel.ids.includes(o.id)) : []; }} toast={toast} onPut={putPart} onShow={setLarge} onPicture={setPicture} onAstra={mayAstra ? (words) => { setLook(null); openAstra({ scope: 'web', prompt: words }); } : null} onClose={() => setLook(null)} />}
        {shapes && tool.tool === 'shapes' && !focus && <ShapesPanel form={isForm(tool.form) ? tool.form : null} onPick={pickShape} onClose={closeShapes} focusIn={shapes === 'keys'} />}
        {palette && <Palette tool={tool} setTool={setTool} dark={inkDark} recent={recent} onUsed={colourUsed} onClose={() => setPalette(false)} />}
        <Launcher onGroup={simple ? openTray : null} head={simple && <>
          <button className="btn ghost" aria-label="Bright Board home" onClick={goHome}><Pic name="home" size={28} />Home</button>
          <span className="b-name">{titleField}<span className="small muted">{board?.storage === 'org' && sync ? STATE_LABEL[sync.state] : saved}</span></span>
        </>} stage={stage} userId={u.id} hand={hand} initial={profile?.launcher} groups={groups} hint={simple && fresh && !trayGroup} open={launcherOpen} setOpen={setLauncherOpen} />
        {focus && <button className="btn focus-exit" onClick={() => setFocus(false)}><Icon name="restore" />Exit focus</button>}
        {liveId && <VideoTiles media={media} room={room} className="board-tiles" />}
        {liveId && room.groupBoard && <div className="group-visit"><GroupBoard room={room} toast={toast} onCopy={onGroupCopy} /></div>}
        {liveId && <CaptionBar room={room} media={media} addText={addCaptions} />}
        {liveId && media.screen && <div className="sharing-chip" role="status"><Icon name="screen" size={18} />You are sharing your screen<button className="linkbtn" onClick={media.stopScreen}>Stop</button></div>}
        {cards.length > 0 && <ClassCards u={u} offline={offline} open={cards} low={timer} onClose={(k) => setCards((c) => c.filter((x) => x !== k))} onGroups={putGroups} wish={groupWish} />}
        {timer && <Timer key={timer.n || 0} start={timer} onClose={() => setTimer(false)} onDone={() => toast('Time is up')} />}
      </main>
      {astra.open && !focus && (
        <AstraPanel owner={u.id} board={board} store={store} activePane={activePane} visibleIds={shownPanes.filter(Boolean).map((p) => p.id)} toast={toast}
          fitPage={(paneId, pageId, objects) => {
            // A new Astra page opens showing all of its content (never zoomed in past 100%).
            const b = objects.map(boundsOf).filter(Boolean).reduce((m, x) => ({ w: Math.max(m.w, x.x + x.w), h: Math.max(m.h, x.y + x.h) }), { w: 0, h: 0 });
            const box = surfaceSize(paneId);
            const v = fitView({ width: b.w + 60, height: b.h + 60 }, box);
            setViews((vs) => ({ ...vs, [`${paneId}:${pageId}`]: v.zoom > 1 ? { x: 0, y: 0, zoom: 1 } : { ...v, y: Math.min(v.y, 24) } }));
          }}
          frameFor={frameFor}
          initial={astra} act={act} onClose={() => setAstra((a) => ({ ...a, open: false }))} />
      )}
      {maths.open && !astra.open && !focus && (
        <Suspense fallback={null}>
          <MathsPanel board={board} store={store} activePane={activePane} frameFor={frameFor} toast={toast} setTool={setTool} initial={maths} onClose={() => setMaths((m) => ({ ...m, open: false }))} />
        </Suspense>
      )}
      {liveId && panel.open && !astra.open && !maths.open && !focus && room.session && <LivePanel key={panel.n} room={room} onCopy={onGroupCopy} initialTab={panel.tab} onClose={() => setPanel((p) => ({ ...p, open: false }))} />}
      </div>
      {importError && (
        <div className="toast import-error" role="alert"><Icon name="warning" size={20} /><span>{importError}</span><button className="linkbtn" onClick={() => setImportError('')}>Dismiss</button></div>
      )}
      <input ref={fileInput} type="file" hidden multiple accept={ACCEPT} onChange={(e) => { const f = [...e.target.files]; e.target.value = ''; importFiles(f, importTarget.current); }} />
      <input ref={imageInput} type="file" hidden accept="image/*" onChange={(e) => { const f = e.target.files[0]; e.target.value = ''; if (f) insertImage(f); }} />
      {dialog === 'lessons' && <LessonPicker owner={u.id} kind={corporate ? 'agenda' : 'lesson'} onPick={(id) => { setDialog(null); lesson.start(id); }} onNew={async () => { await store.save(); go('/lessons'); }} onClose={() => setDialog(null)} />}
      {dialog === 'keys' && <KeysDialog onClose={() => setDialog(null)} />}
      {dialog === 'dictate' && <DictateDialog onClose={() => setDialog(null)} onAdd={(t) => { setDialog(null); dictated(t); }} />}
      {splitOpen && (
        <Dialog title="Split the board" onClose={() => setSplitOpen(false)}>
          <p className="muted" style={{ marginBottom: '1.25rem' }}>Layouts that cannot keep each pane readable on this window are unavailable. Content is never removed when you switch.</p>
          <div className="layout-cards" role="radiogroup" aria-label="Layout">
            {Object.keys(LAYOUTS).map((k) => {
              const ok = !fit || fit.usable.includes(k);
              return (
                <button key={k} role="radio" aria-checked={L.kind === k} className="layout-card" disabled={!ok} onClick={() => setLayout(k)} title={ok ? undefined : 'Not enough room for readable panes on this window.'}>
                  <LayoutThumb kind={k} /><span>{L.kind === k ? '✓ ' : ''}{LAYOUTS[k].label}</span>
                </button>
              );
            })}
          </div>
          {L.kind !== 'single' && (
            <div className="split-options">
              <div>
                <p className="menu-label">Arrangement</p>
                <div className="seg" role="radiogroup" aria-label="Arrangement">
                  {Object.entries(ARRANGEMENTS).map(([k, label]) => (
                    <button key={k} role="radio" aria-checked={(L.arrangement || 'auto') === k} className="btn" disabled={!fitsWith({ arrangement: k })}
                      onClick={() => setArrangement({ arrangement: k })}>{label}</button>
                  ))}
                </div>
              </div>
              <div>
                <p className="menu-label">Main split</p>
                <div className="seg" role="radiogroup" aria-label="Main split">
                  {SPLITS.map((sp) => (
                    <button key={sp.label} role="radio" aria-checked={Math.abs((L.ratio ?? 0.5) - sp.ratio) < 0.01} className="btn" disabled={!fitsWith({ ratio: sp.ratio })}
                      onClick={() => setArrangement({ ratio: sp.ratio })}>{sp.label}</button>
                  ))}
                </div>
              </div>
            </div>
          )}
        </Dialog>
      )}
      {studioOpen && (
        <Studio me={me} board={board} pane={presented || board.panes.find((p) => p.type === 'board')}
          frame={presented ? frameOf(presentedView, surfaceSize(presented.id)) : null} mediaUrl={store.mediaUrl}
          onClose={() => setStudioOpen(false)} onStarted={(id) => { setStudioOpen(false); setLiveId(id); setPanel((p) => ({ open: true, tab: 'people', n: p.n + 1 })); toast('You are live'); }} />
      )}
      {shareOut && liveId && (
        <ShareOut sessionId={liveId} scene={presented ? buildScene(presented) : null} frame={presented ? frameOf(presentedView, surfaceSize(presented.id)) : null}
          mediaUrl={store.mediaUrl} onClose={() => setShareOut(false)} />
      )}
      {confirmEnd && (
        <Dialog title="End the session for everyone?" onClose={() => setConfirmEnd(false)} footer={<>
          <button className="btn" onClick={() => setConfirmEnd(false)}>Keep going</button>
          <button className="btn primary" onClick={() => { setConfirmEnd(false); apiPost(`/api/live/sessions/${liveId}/end`).catch((e) => toast(e.message)); }}>End session</button>
        </>}>
          <p className="muted">Everyone leaves, attendance closes and guest links stop working. Your board stays on this device.</p>
        </Dialog>
      )}
      {liveId && <RemoteAudios media={media} />}
      <ScreenPreviewDialog media={media} />
      {devicesOpen && <DevicesDialog media={media} onClose={() => setDevicesOpen(false)} />}
      {presented && (onAir || golive || dialog === 'record' || (presenting && room.you?.mayRecord)) && (
        <RecordingSource scene={buildScene(presented)} frame={frameOf(presentedView, surfaceSize(presented.id))} mediaUrl={recMediaUrl} feed={recFeed.current} sourceRef={recSource} />
      )}
      {golive && <GoLive me={me} kind={golive === 'pick' ? null : golive} own={own} air={air} liveNow={!!liveId} hasPage={!!presented} offline={offline}
        onClass={() => { setGolive(null); if (liveId) openPanel('people'); else setStudioOpen(true); }} onAudience={() => { setGolive(null); setShareOut(true); }} onClose={() => setGolive(null)} />}
      {dialog === 'record' && <RecordSetup own={own} recording={recording} hasPage={!!presented} onClose={() => setDialog(null)} />}
      {(canHost || ALONE) && <RecoveryNotice recording={recording} />}
      {recording.review && <ReviewDialog meta={recording.review} onClose={recording.closeReview} onSaved={(id) => { const sid = recording.review.sessionId; recording.closeReview(); setRecShare({ sessionId: sid, recordingId: id }); }} />}
      {recShare && <RecordingsDialog sessionId={recShare.sessionId} openShare={recShare.recordingId} onClose={() => setRecShare(null)} />}
      <Suspense fallback={null}>
        {dialog === 'templates' && <TemplatesDialog workspace={workspace} onPick={useTemplate} onClose={() => setDialog(null)} />}
        {(dialog === 'games' || dialog?.game) && <GameDialog start={dialog.game || null} onClose={() => setDialog(null)} onPlay={(title, game) => {
          const was = dialog.game; setDialog(null);
          if (was) store.change((b) => { const p = b.panes.find((x) => x.id === was.id); if (p) Object.assign(p, { title, game }); }); else addGame(title, game);
        }} />}
        {(dialog === 'models' || String(dialog).startsWith('lab:')) && <ModelLibrary key={dialog} lab={dialog.startsWith('lab:') && dialog.slice(4)} onSim={(s) => { setDialog(null); addSim(s.id, s.name); }} onClose={() => setDialog(null)} onFile={() => { setDialog(null); importTarget.current = null; fileInput.current.click(); }} onPick={(m) => { setDialog(null); placePane({ id: uid('pane'), type: 'model', title: m.name, builtin: m.id }); }} />}
        {dialog === 'assign' && <AssignDialog me={me} from={{ board, page: activeBoardPane?.pages[activeBoardPane.page].objects.length ? { pane: activeBoardPane.id, index: activeBoardPane.page } : null }}
          start={lesson.on ? { title: lesson.plan.title, groups: lesson.plan.group ? [lesson.plan.group] : [] } : { title: '' }} onNote={() => { setDialog(null); addNote('Homework:', { tint: 'blue' }); }} onClose={() => setDialog(null)}
          onDone={(r, given) => { setDialog(null); toast(given ? `Given to ${r.assignment.counts.people} student${r.assignment.counts.people === 1 ? '' : 's'}` : 'Saved. Nobody has it yet.', { label: 'Open it', run: async () => { await store.save(); go(`/assignment/${r.assignment.id}`); } }, 8000); }} />}
        {dialog === 'actions' && <ActionsDialog board={board} onGo={goToCard} onClose={() => setDialog(null)} />}
      </Suspense>
      {picture && <PictureDialog picture={picture} toast={toast} clip={{ put: putPart, show: setLarge, look: null }} onClose={() => setPicture(null)} />}
      {large && <Spotlight part={large} live={!!liveId} onPut={large.placed ? null : putPart} onClose={() => setLarge(null)} />}
      {saveOpen && <SaveSession board={board} me={me} store={store} offline={offline} onClose={() => setSaveOpen(false)} />}
    </div>
  );
}

const CHALK_NAMES = ['White chalk', 'Yellow chalk', 'Mint chalk', 'Coral chalk'];

// What the bar has no room for, behind the three dots.
// The dots at the end of the tray: drag them and the bar follows, or press the arrows on them. Let go near
// the foot of the board, or press Home, and it is back in its place. This display remembers where it was put.
const TRAY_AT = 'bb-tray-at';
function TrayGrip() {
  const ref = useRef(null), at = useRef([0, 0]);
  const put = (x, y, keep) => {
    const tray = ref.current?.closest('.tray'), stage = tray?.closest('.stage');
    if (!stage) return;
    const t = tray.getBoundingClientRect(), s = stage.getBoundingClientRect(), [ox, oy] = at.current;
    const within = (v, lo, hi) => Math.round(Math.max(lo, Math.min(hi, v)));
    x = within(x, s.left + 8 - (t.left - ox), Math.max(0, s.right - 8 - (t.right - ox))); y = within(y, s.top + 8 - (t.top - oy), 0);
    // It never lies over the way back or over B.
    for (const [what, clear] of [['.my-boards', (r) => r.bottom + 8 - (t.top - oy)], ['.launcher', (r) => r.top - 8 - (t.bottom - oy)]]) {
      const r = document.querySelector(what)?.getBoundingClientRect(), l = t.left - ox + x, u = t.top - oy + y;
      if (r?.width && l < r.right + 8 && l + t.width > r.left - 8 && u < r.bottom + 8 && u + t.height > r.top - 8) y = Math.round(clear(r));
    }
    if (keep && Math.hypot(x, y) < 32) { x = 0; y = 0; }
    at.current = [x, y];
    tray.style.setProperty('--tx', `${x}px`); tray.style.setProperty('--ty', `${y}px`);
    if (keep) localStorage.setItem(TRAY_AT, JSON.stringify(at.current));
  };
  useEffect(() => {
    let was = null;
    try { was = JSON.parse(localStorage.getItem(TRAY_AT) || 'null'); } catch { /* ignore */ }
    if (Array.isArray(was) && was.every(Number.isFinite) && (was[0] || was[1])) put(...was);
    const again = () => put(...at.current);
    window.addEventListener('resize', again);
    return () => window.removeEventListener('resize', again);
  }, []);
  const down = (e) => {
    if (e.button) return;
    e.preventDefault(); e.currentTarget.focus({ preventScroll: true });
    const from = [e.clientX, e.clientY], [x, y] = at.current;
    const over = (ev) => put(x + ev.clientX - from[0], y + ev.clientY - from[1]);
    const up = () => { window.removeEventListener('pointermove', over); window.removeEventListener('pointerup', up); window.removeEventListener('pointercancel', up); put(...at.current, true); };
    window.addEventListener('pointermove', over); window.addEventListener('pointerup', up); window.addEventListener('pointercancel', up);
  };
  const key = (e) => {
    const d = { ArrowLeft: [-40, 0], ArrowRight: [40, 0], ArrowUp: [0, -40], ArrowDown: [0, 40] }[e.key];
    if (d) { e.preventDefault(); e.stopPropagation(); put(at.current[0] + d[0], at.current[1] + d[1], true); } else if (e.key === 'Home') { e.preventDefault(); e.stopPropagation(); put(0, 0, true); }
  };
  return <button ref={ref} className="tray-grip" aria-label="Move the toolbar" title="Drag to move the toolbar" onPointerDown={down} onKeyDown={key}><Icon name="grip" size={20} /></button>;
}

function MoreMenu({ open, setOpen, items, tool }) {
  const ref = useRef(null), opener = useRef(null);
  useEffect(() => {
    if (!open) return undefined;
    ref.current.querySelector('.menu button')?.focus({ preventScroll: true });
    const close = (e) => { if (!ref.current?.contains(e.target)) setOpen(false); };
    const key = (e) => {
      if (e.key === 'Escape') { setOpen(false); opener.current?.focus(); return; }
      const d = { ArrowDown: 1, ArrowUp: -1 }[e.key];
      if (!d) return;
      const list = [...ref.current.querySelectorAll('.menu button')], i = list.indexOf(document.activeElement);
      if (i >= 0) { e.preventDefault(); list[(i + d + list.length) % list.length].focus(); }
    };
    window.addEventListener('pointerdown', close);
    window.addEventListener('keydown', key);
    return () => { window.removeEventListener('pointerdown', close); window.removeEventListener('keydown', key); };
  }, [open, setOpen]);
  return (
    <div className="pane-menu more-menu" ref={ref}>
      <button ref={opener} className={tool ? 'tool' : 'btn ghost icon-only'} aria-label="More" title="More" aria-expanded={open} onClick={() => setOpen(!open)}><Icon name="dots" />{tool && <span className="lbl">More</span>}</button>
      {open && <div className="menu" role="group" aria-label="More">{items.map(([icon, label, run]) => <button key={label} className="menu-item with-icon" onClick={() => { setOpen(false); run(); }}><Icon name={icon} size={20} />{label}</button>)}</div>}
    </div>
  );
}
