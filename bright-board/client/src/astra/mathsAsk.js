// Solve, Check and Graph in Astra: takes the question from what was typed, or from the lines in
// scope, and gives it to the maths engine. No text leaves this device.
import { layerOf } from '@shared/board-model.js';
import { ensureMaths, mathsEngine } from '../maths/render.js';
import { work, linesOf, plotSources } from '../maths/work.js';

const angleOf = () => { try { return localStorage.getItem('bb-maths-angle') === 'rad' ? 'rad' : 'deg'; } catch { return 'deg'; } };

function scopeLines({ board, activePane, scope, selection }) {
  const ofPage = (pane, page) => linesOf(layerOf(pane, page) || []);
  if (scope === 'selection' && selection) {
    const pane = board.panes.find((p) => p.id === selection.pane);
    return linesOf((layerOf(pane, selection.page) || []).filter((o) => selection.ids.includes(o.id)));
  }
  if (scope === 'page' && activePane) return ofPage(activePane, activePane.page || 0);
  const panes = scope === 'pane' ? [activePane] : scope === 'board' ? board.panes : [];
  return panes.filter((p) => p?.type === 'board').flatMap((p) => p.pages.flatMap((_, i) => ofPage(p, i)));
}

export async function mathsAsk(command, prompt, ctx) {
  await ensureMaths();
  const angle = angleOf();
  if (prompt) return { angle, ...work(command, prompt, { angle }) };
  const lines = scopeLines(ctx).map((l) => l.text);
  if (command === 'graph') {
    const srcs = lines.flatMap((l) => { try { return plotSources(l, angle); } catch { return []; } });
    if (!srcs.length) throw new Error('There is no formula to plot in this scope. Type one, for example y = x^2 - 4.');
    const out = work('graph', srcs.slice(0, 6).join('\n'), { angle });
    if (srcs.length > 6) out.notes.push(`The first 6 of ${srcs.length} formulas are shown.`);
    return { angle, ...out };
  }
  const maths = lines.filter((l) => { if (!/[=<>]/.test(l)) return false; try { mathsEngine().toTex(l); return true; } catch { return false; } });
  if (!maths.length) throw new Error('There is no typed equation in this scope. Type one below, or read the handwriting in the Maths panel first.');
  const left = lines.length - maths.length;
  const skipped = left ? [`${left} other line${left === 1 ? '' : 's'} in this scope ${left === 1 ? 'is' : 'are'} not maths and ${left === 1 ? 'was' : 'were'} left out.`] : [];
  if (command === 'verify') { const r = work('verify', maths.slice(0, 40).join('\n'), { angle }); return { angle, ...r, notes: [...r.notes, ...skipped] }; }
  try { const r = work('solve', maths.join('\n'), { angle }); return { angle, ...r, notes: [...r.notes, ...skipped] }; } catch (e) {
    if (maths.length === 1) throw e;
    const r = work('solve', maths[0], { angle });
    return { angle, ...r, notes: [...r.notes, `These lines are not one set of equations, so only the first is solved: ${maths[0]}`] };
  }
}
