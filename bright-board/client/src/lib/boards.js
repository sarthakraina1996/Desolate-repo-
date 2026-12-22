// Board lifecycle on this device: create, open a .brightboard package, and hand files picked on
// the home screen to the board that opens next.
import { newBoard, uid } from '@shared/board-model.js';
import { readPackage } from '@shared/package.js';
import { checkpoint, putMedia, getBoard } from './idb.js';

export const pendingFiles = new Map(); // boardId → File[] to import when the board opens

export function summarise(board) {
  return board.panes.map((p) => ({ type: p.type, title: p.title, pages: p.pages?.length || p.pageCount || 1 }));
}

export async function createBoard(owner, { title, workspace, layout = 'single', files = [], ink = [], storage = 'device', backup = null } = {}) {
  const b = newBoard({ title: title || defaultTitle(workspace), workspace, layout: 'single', owner });
  b.owner = owner;
  b.storage = storage === 'org' ? 'org' : 'device';
  if (backup) b.backup = backup;
  b.preferredLayout = layout;
  if (ink.length) {
    b.panes[0].pages[0].objects = ink;
    b.thumbnail = (await import('../board/exports.js')).thumbnailOf(b);
  }
  b.paneSummary = summarise(b);
  await checkpoint(b);
  if (files.length) pendingFiles.set(b.id, files);
  return b;
}

export function defaultTitle(workspace) {
  const d = new Date().toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
  return workspace === 'corporate' ? `Workshop · ${d}` : `Lesson · ${d}`;
}

export const isPackage = (file) => /\.brightboard(\.zip)?$/i.test(file.name);

// Opens a package as a board owned by this user. Media goes into the local media store; an
// existing board with the same ID is kept and the import gets a new ID.
export async function openPackage(owner, file) {
  const bytes = new Uint8Array(await file.arrayBuffer());
  const { board, media } = await readPackage(bytes);
  for (const [hash, m] of media) await putMedia(owner, hash, new Blob([m.bytes], { type: m.mime }), { name: m.name, mime: m.mime, size: m.bytes.byteLength });
  if (await getBoard(owner, board.id)) board.id = uid('bb');
  board.owner = owner;
  board.updatedAt = new Date().toISOString();
  board.createdAt ||= board.updatedAt;
  board.paneSummary = summarise(board);
  await checkpoint(board);
  return board;
}
