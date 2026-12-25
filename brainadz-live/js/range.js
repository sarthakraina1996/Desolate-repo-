// The showroom: pick a display, turn it, touch it, open it.
import { build, applyExplode, dispose, box, T } from './models.js';
import { Stage, contact, feedTexture, lerp, clamp, damp, calm } from './stage.js';
import { Feed } from './content.js';
import { OrderApp, KioskApp, WayApp, BoardApp, drawReceipt } from './apps.js';
import { MeetApp } from './meet.js';
import { PRODUCTS, byId } from './data.js';
import { $, el, press, enquire, productLine } from './ui.js';

export function range() {
  const st = new Stage($('c-range'), { fov: 28, floor: 0.2 });
  const cv = st.canvas;
  const apps = { order: new OrderApp(), kiosk: new KioskApp(), way: new WayApp(), board: new BoardApp(), meet: new MeetApp() };
  // height scale beside the display
  const man = new T.Group();
  const line = new T.MeshBasicMaterial({ color: '#8d9097' });
  const pole = box(0.004, 1, 0.004, line);
  const caps = [box(0.09, 0.004, 0.004, line), box(0.09, 0.004, 0.004, line)];
  for (const o of [pole, ...caps]) o.castShadow = o.receiveShadow = false;
  man.add(pole, ...caps);
  st.scene.add(man);
  const tall = el('span', { className: 'dim' });
  let ground = null;
  let ruled = true;

  let P = PRODUCTS[0];
  let opt = {};
  let m = null;
  let app = null;
  let feed = null;
  let tex = null;
  let openTo = 0;
  let open = 0;
  let fold = 0;
  let near = false;
  let zoom = 0;
  let yaw = 0.5;
  let yawTo = 0.5;
  let pitch = 0.06;
  let pitchTo = 0.06;
  let spin = true;
  let paper = 0;
  let paperTo = 0;
  let labels = [];

  /* list */
  const list = $('plist');
  PRODUCTS.forEach((p) => {
    const b = el('button', { type: 'button', onclick: () => choose(p.id) }, el('img', { src: `img/products/${p.id}.webp`, alt: '', width: 160, height: 160 }), el('span', { textContent: p.name }));
    b.dataset.id = p.id;
    list.append(b);
  });

  /* panel */
  const panel = $('ppanel');
  function seg(name, values, get, set, label = (v) => v) {
    const box = el('div', { className: 'seg', role: 'group', ariaLabel: name });
    values.forEach((v) => box.append(el('button', { type: 'button', textContent: label(v), onclick: () => (set(v), sync(), rebuild()) })));
    const sync = () => [...box.children].forEach((b, i) => b.setAttribute('aria-pressed', String(values[i] === get())));
    sync();
    return el('div', { className: 'opt' }, el('span', { textContent: name }), box);
  }
  const dl = el('dl');
  let full = false;
  const more = el('button', { type: 'button', className: 'moreinfo', onclick: () => setFull(!full) });
  // the stage keeps its size while the list beside it grows
  function setFull(v) {
    const st = cv.parentElement.style;
    st.height = v ? cv.parentElement.offsetHeight + 'px' : '';
    st.alignSelf = v ? 'start' : '';
    full = v;
    specs();
  }
  function specs() {
    const inside = openTo > 0.05;
    dl.className = inside ? 'in' : '';
    dl.setAttribute('aria-label', inside ? 'What is inside' : 'Specifications');
    const rows = inside ? m.parts.map((p) => [p.name, p.note]) : P.specs;
    more.hidden = rows.length <= 4;
    more.textContent = full ? 'Fewer details' : inside ? `All ${rows.length} parts` : 'All details';
    more.setAttribute('aria-expanded', String(full));
    dl.replaceChildren(...(full ? rows : rows.slice(0, rows.length > 4 ? 3 : 4)).map(([a, b]) => el('div', {}, el('dt', { textContent: a }), el('dd', { textContent: b }))));
  }
  const noTouch = el('button', { type: 'button', className: 'withit', onclick: () => {
    $('open').value = 100;
    $('open').dispatchEvent(new Event('input'));
  } }, el('img', { src: 'img/products/box-remote.webp', alt: '', width: 360, height: 270 }), el('span', {}, el('b', { textContent: 'Android box and remote included' }), el('i', { textContent: 'See where they go' })));
  function drawPanel() {
    const kids = [el('h3', { textContent: P.full }), el('p', { textContent: P.say })];
    if (P.sizes.length > 1) kids.push(seg('Size', P.sizes, () => opt.size, (v) => (opt.size = v), (v) => v + '″'));
    if (P.grids) kids.push(seg('Screens', P.grids, () => opt.grid, (v) => (opt.grid = v), (v) => `${v} × ${v}`));
    if (P.touch.length > 1) kids.push(seg('Type', P.touch, () => opt.touch, (v) => (opt.touch = v), (v) => (v ? 'Touch' : 'Non-touch')));
    if (P.mounts) kids.push(seg('Mount', P.mounts, () => opt.mount, (v) => (opt.mount = v), (v) => (v === 'floor' ? 'Floor' : 'Wall')));
    if (P.finishes?.length > 1) kids.push(seg('Body', P.finishes, () => opt.finish, (v) => (opt.finish = v), (v) => v[0].toUpperCase() + v.slice(1)));
    if (P.uses) kids.push(seg('Used in', P.uses, () => opt.use, (v) => (opt.use = v), (v) => (v === 'office' ? 'Meeting room' : 'Classroom')));
    if (P.id === 'aframe') kids.push(seg('Stand', [0, 1], () => opt.fold || 0, (v) => { opt.fold = v; if (v) { openTo = 0; $('open').value = 0; setNear(false); yawTo = 0.85; spin = false; } }, (v) => (v ? 'Folded to carry' : 'Standing')));
    kids.push(noTouch);
    kids.push(dl, more);
    kids.push(el('button', { type: 'button', className: 'btn', textContent: 'Enquire now', onclick: () => {
      enquire(productLine(P.id, opt.size, opt.touch) + (P.grids ? `, ${opt.grid} × ${opt.grid}` : '') + (opt.mount === 'wall' ? ', wall mount' : ''));
    } }));
    panel.replaceChildren(...kids);
    specs();
  }

  /* note */
  let noteT = 0;
  function say(s) {
    $('rnote').textContent = s;
    $('rnote').classList.add('on');
    clearTimeout(noteT);
    noteT = setTimeout(() => $('rnote').classList.remove('on'), 2800);
  }

  function rebuild() {
    if (m) {
      st.scene.remove(m.root);
      dispose(m.root);
      tex.dispose();
    }
    app = opt.touch && P.app ? apps[opt.use === 'office' ? 'meet' : P.app] : null;
    noTouch.hidden = opt.touch || P.id === 'led' || P.id === 'lfd';
    // the tabletop unit has its Android processor inside, so only the remote comes with it
    const own = P.id === 'table';
    noTouch.querySelector('img').src = own ? 'img/products/remote.webp' : 'img/products/box-remote.webp';
    noTouch.querySelector('i').textContent = own ? 'See inside' : 'See where they go';
    noTouch.querySelector('b').textContent = own ? 'Android built in, remote included' : 'Android box and remote included';
    feed = app ? null : new Feed(P.wide ? 1280 : 540, P.wide ? 720 : 960, P.feed === 'sunset' || P.feed === 'wave' ? { tpl: 'scene', pic: P.feed } : { tpl: P.feed });
    const canvas = app ? app.canvas : feed.canvas;
    tex = feedTexture(canvas);
    m = build(P.id, { inch: opt.size, touch: opt.touch, finish: opt.finish, grid: opt.grid, mount: opt.mount, pitch: P.pitch, map: tex });
    st.scene.add(m.root);
    st.shadowBox(Math.max(2.6, (m.width || 1) * 1.1));
    paper = paperTo = 0;
    $('rlabels').replaceChildren();
    labels = m.parts.map((p) => {
      const s = el('span', { textContent: p.name });
      $('rlabels').append(s);
      return s;
    });
    // scale figure to one side
    const half = (m.width || (P.wide ? (opt.size * 0.0254 * 0.87) : 0.55)) / 2;
    man.position.set(-(half + 0.2), 0, 0);
    ruled = !['wall', 'table'].includes(P.id) && opt.mount !== 'wall';
    pole.scale.y = m.height;
    pole.position.y = m.height / 2;
    caps[1].position.y = m.height;
    tall.textContent = `about ${m.height.toFixed(2)} m tall`;
    $('rlabels').append(tall);
    if (ground) st.scene.remove(ground);
    ground = contact(half * 2 + 0.7, P.id === 'board' ? 1.6 : 1.0, 0.5);
    st.scene.add(ground);
    specs();
    cv.classList.toggle('touching', !!app);
    if (!near) $('step').textContent = app ? 'Step up to it' : 'Look closer';
  }
  function choose(id) {
    if (full) setFull(false);
    P = byId(id) || PRODUCTS[0];
    opt = { size: P.size, touch: P.touch[0], finish: P.finishes?.[0], grid: P.grid, mount: P.mounts?.[0], use: P.uses?.[0] };
    press(list, (b) => b.dataset.id === P.id);
    const b = list.querySelector('[aria-pressed=true]');
    if (list.scrollWidth > list.clientWidth) list.scrollTo({ left: b.offsetLeft - 40, behavior: calm ? 'auto' : 'smooth' });
    openTo = 0;
    $('open').value = 0;
    setNear(false);
    yaw = calm ? 0.45 : -0.5;
    yawTo = 0.45;
    pitchTo = P.id === 'dmodel' ? 0.3 : 0.06;
    spin = true;
    Object.assign(apps.kiosk, { page: 'home', sent: false });
    apps.order.reset();
    apps.meet.reset();
    rebuild();
    drawPanel();
  }
  function setNear(on) {
    near = on;
    $('step').textContent = on ? 'Step back' : app ? 'Step up to it' : 'Look closer';
    cv.style.touchAction = on && app ? 'none' : 'pan-y';
    if (on) {
      openTo = 0;
      $('open').value = 0;
      if (m) specs();
    }
  }
  $('step').onclick = () => {
    setNear(!near);
    if (near && app) say(P.app === 'board' ? 'Write with your finger or mouse' : 'It works. Touch the screen');
    if (near && !app) say('This one is non-touch. It works from its remote or our cloud software');
  };
  $('open').addEventListener('input', (e) => {
    const was = openTo > 0.05;
    openTo = e.target.value / 100;
    if (near) setNear(false);
    spin = false;
    if (openTo > 0.05 && !was) yawTo = P.id === 'dmodel' ? 0.75 : 0.85;
    if (openTo > 0.05 && opt.fold) {
      opt.fold = 0;
      drawPanel();
    }
    if (openTo > 0.05 !== was) specs();
  });

  apps.order.on.order = (o) => {
    if (!m?.receipt) return;
    drawReceipt(m.receipt.canvas, o);
    m.receipt.tex.needsUpdate = true;
    m.receipt.mesh.visible = true;
    paper = 0.02;
    paperTo = 1;
  };
  apps.order.on.reset = () => (paperTo = 0);

  /* pointer: on a touch screen it is a finger, elsewhere it turns the model */
  let drag = null;
  const uvOf = (hit) => {
    let { x, y } = hit.uv;
    return [x * app.w, (1 - y) * app.h];
  };
  const onScreen = (e) => {
    const h = st.pick(e, [m.root]);
    let hit = h;
    // look through the glass and touch film
    if (h && h.object !== m.screen) hit = st.ray.intersectObject(m.screen)[0] && h.distance > st.ray.intersectObject(m.screen)[0].distance - 0.03 ? st.ray.intersectObject(m.screen)[0] : null;
    return hit || null;
  };
  cv.addEventListener('pointerdown', (e) => {
    const h = st.pick(e, [m.root]);
    const s = open < 0.06 && onScreen(e);
    drag = { x: e.clientX, y: e.clientY, yaw: yawTo, pitch: pitchTo, moved: 0, screen: false };
    if (s && app && (near || P.app === 'board' || e.pointerType === 'mouse')) {
      drag.screen = true;
      if (!near) setNear(true);
      app.down(...uvOf(s));
      cv.setPointerCapture(e.pointerId);
    } else {
      drag.tap = s ? 'screen' : h?.object.userData.locker || null;
      if (e.pointerType === 'mouse') cv.setPointerCapture(e.pointerId);
      cv.classList.add('grabbing');
    }
  });
  cv.addEventListener('pointermove', (e) => {
    if (!drag) return;
    if (drag.screen) {
      const s = onScreen(e);
      if (s && app) app.move(...uvOf(s));
      return;
    }
    drag.moved = Math.max(drag.moved, Math.hypot(e.clientX - drag.x, e.clientY - drag.y));
    if (drag.moved < 5) return;
    spin = false;
    if (near) return;
    yawTo = drag.yaw - (e.clientX - drag.x) * 0.0075;
    pitchTo = clamp(drag.pitch + (e.clientY - drag.y) * 0.003, -0.02, 0.9);
  });
  const end = (e) => {
    if (!drag) return;
    if (drag.screen) app?.up();
    else if (drag.moved < 6 && e.type === 'pointerup') {
      if (drag.tap?.userData?.door) drag.tap.userData.to = drag.tap.userData.to ? 0 : 1;
      else if (drag.tap === 'screen') {
        if (app) {
          setNear(true);
          say('It works. Touch the screen');
        } else say('This one is non-touch. It works from its remote or our cloud software');
      }
    }
    drag = null;
    cv.classList.remove('grabbing');
  };
  cv.addEventListener('pointerup', end);
  cv.addEventListener('pointercancel', end);
  cv.addEventListener('keydown', (e) => {
    const d = { ArrowLeft: [-0.25, 0], ArrowRight: [0.25, 0], ArrowUp: [0, 0.12], ArrowDown: [0, -0.12] }[e.key];
    if (!d) return;
    e.preventDefault();
    spin = false;
    yawTo += d[0];
    pitchTo = clamp(pitchTo + d[1], -0.02, 0.9);
  });

  /* the same buttons for keyboards and screen readers */
  let sig = '';
  function mirror() {
    const hits = app ? app.hits : [];
    const s = P.id + hits.map((h) => h.label).join('|');
    if (s === sig) return;
    sig = s;
    const box = $('rhits');
    const had = box.contains(document.activeElement);
    box.replaceChildren(...hits.map((h) => el('button', { type: 'button', textContent: h.label, onclick: () => (setNear(true), app.hits.find((q) => q.label === h.label)?.fn()) })));
    if (had) box.firstChild?.focus();
  }

  const v = new T.Vector3();
  const n = new T.Vector3();
  const look = new T.Vector3();
  const far = new T.Vector3();
  const close = new T.Vector3();
  const lookFar = new T.Vector3();
  const c0 = new T.Vector3();
  let fr = 0;
  st.frame = (dt, t) => {
    fr++;
    if (app) {
      app.render(t);
      tex.needsUpdate = true;
      if (fr % 12 === 0) mirror();
    } else {
      if (fr % 2 === 0) {
        feed.draw(t);
        tex.needsUpdate = true;
      }
      if (fr % 12 === 0) mirror();
    }
    if (spin && !calm && !near) yawTo = 0.45 + Math.sin(t * 0.35) * 0.35;
    open = lerp(open, openTo, damp(dt, 7));
    yaw = lerp(yaw, yawTo, damp(dt, 6));
    pitch = lerp(pitch, pitchTo, damp(dt, 6));
    zoom = lerp(zoom, near ? 1 : 0, damp(dt, calm ? 60 : 5));
    applyExplode(m, open);
    fold = lerp(fold, (m.fold && opt.fold && openTo < 0.05) || 0, damp(dt, calm ? 60 : 4.5));
    m.fold?.(fold);
    for (const d of m.lockers || []) {
      d.userData.open = lerp(d.userData.open, d.userData.to, damp(dt, 8));
      d.rotation.y = -d.userData.open * 1.9;
    }
    if (m.receipt) {
      paper = lerp(paper, paperTo, damp(dt, 1.6));
      m.receipt.mesh.scale.y = Math.max(0.001, paper);
      if (paper < 0.01 && !paperTo) m.receipt.mesh.visible = false;
    }
    const fade = clamp(1 - Math.max(zoom * 2, open * 5));
    man.visible = ruled && fade > 0.5;
    // far view
    const asp = st.w / st.h;
    const H = m.close || Math.max(m.height, 1.75);
    const small = P.id === 'table';
    const W = small ? 0.95 : (m.width || (P.wide ? opt.size * 0.0254 : 0.8)) + (open > 0.3 ? 1.2 : 0.9);
    const f = Math.tan((st.camera.fov * Math.PI) / 360);
    const D = Math.max((H * 0.65) / f, (W * 0.62) / (f * asp)) + open * (small ? 0.25 : 0.8);
    lookFar.set(open * (P.id === 'dmodel' ? 0 : 0.0), m.focusY && m.close ? m.focusY : Math.max(m.height, 1.7) / 2 - H * 0.055, open * 0.1);
    far.set(lookFar.x + Math.sin(yaw) * Math.cos(pitch) * D, lookFar.y + Math.sin(pitch) * D, lookFar.z + Math.cos(yaw) * Math.cos(pitch) * D);
    // near view, square to the screen
    m.screen.getWorldPosition(c0);
    m.screen.getWorldDirection(n);
    const g = m.screen.geometry.parameters;
    let gw = g.width;
    let gh = g.height;
    if (m.width) {
      gw = m.width;
      gh = (m.width * 9) / 16;
      c0.set(0, m.focusY, c0.z);
    }
    const isOrder = P.id === 'order';
    const nd = Math.max((gh * (isOrder ? 0.84 : 0.62)) / f, (gw * 0.56) / (f * asp));
    close.copy(c0).addScaledVector(n, nd);
    look.copy(c0);
    if (isOrder) {
      close.y -= gh * 0.2;
      look.y -= gh * 0.2;
    } else {
      // leave room for the slider bar
      close.y -= gh * 0.04;
      look.y -= gh * 0.04;
    }
    const z = zoom * zoom * (3 - 2 * zoom);
    st.camera.position.lerpVectors(far, close, z);
    look.lerpVectors(lookFar, look, z);
    st.camera.lookAt(look);
    st.camera.updateMatrixWorld();
    if (man.visible) {
      const q = st.project(v.set(man.position.x, m.height * 0.5, 0));
      tall.style.transform = `translate(${Math.max(8, q.x - tall.offsetWidth - 10)}px,${q.y - 14}px)`;
    }
    tall.style.opacity = man.visible ? 1 : 0;
    // part labels
    const boxW = st.w;
    const used = [];
    labels.forEach((s, i) => {
      const p = m.parts[i];
      const show = open > 0.55;
      if (!show) {
        s.style.opacity = 0;
        return;
      }
      p.obj.getWorldPosition(v);
      v.y += (p.key === 'pay' || p.key === 'lockers' || p.key === 'power' ? -0.1 : p.key === 'remote' ? 0.17 * p.grow * 0.62 : (p.key === 'player' && P.id === 'lfd') || p.key === 'processor' ? 0.12 : gh * 0.5 * (P.id === 'led' ? 0.1 : 0.94)) * (P.id === 'dmodel' ? 0.4 : 1);
      const q = st.project(v);
      const lw = s.offsetWidth;
      const x = clamp(q.x - lw / 2, 8, boxW - lw - 8);
      let y = Math.max(8, q.y - 44);
      const hit = () => used.some((u) => Math.abs(u.y - y) < 32 && x < u.x + u.w + 6 && x + lw + 6 > u.x);
      while (y > 40 && hit()) y -= 33;
      for (let k = 0; k < 12 && hit(); k++) y += 33;
      used.push({ x, y, w: lw });
      s.style.transform = `translate(${x}px,${y}px)`;
      s.style.opacity = 1;
    });
  };
  choose('floor');
  return { choose, st, apps, setNear };
}
