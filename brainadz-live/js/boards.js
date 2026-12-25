// One touch board, two rooms: a meeting room and a classroom. The board in the picture works.
import { PhotoScene, into } from './photo.js';
import { SCENES } from './scenes.js';
import { MeetApp } from './meet.js';
import { BoardApp } from './apps.js';
import { lerp, smooth, calm } from './stage.js';
import { $, el, press } from './ui.js';

const TRY = {
  meet: [
    ['Write on the report', 'write', 'Write over a report, a web page or a drawing with a finger or a pen. A rough circle turns into a clean one.'],
    ['Change a number', 'change', 'Drag a bar and the total follows, so the room can decide there and then.'],
    ['Sort the ideas', 'sort', 'Move notes between columns with your finger. Nobody has to type up the whiteboard afterwards.'],
    ['Call another office', 'dial', 'The board has a 48 MP camera, and your usual meeting app installs from the Play Store.'],
    ['Share the notes', 'send', 'Everyone leaves with the notes on their phone. In this sample the code opens our website.'],
  ],
  class: [
    ['Move a lens', 'lens', 'Slide the object nearer to the lens or farther away, and the image grows, shrinks and flips as it would on the bench.'],
    ['Run a titration', 'drops', 'Add a few millilitres at a time and watch the colour change. No glass to break.'],
    ['Open the periodic table', 'elements', 'All the elements on one side, room to write on the other.'],
    ['Draw a circle', 'circle', 'Draw it roughly. The board makes it a true circle.'],
    ['See all the tools', 'tools', 'Everything sits behind the B, grouped by subject, so the board stays clear.'],
  ],
};

export function boards() {
  const box = $('bbox');
  const rooms = { meet: SCENES.meet, class: SCENES.class };
  const apps = { meet: new MeetApp(), class: new BoardApp() };
  let room = 'meet';
  let act = null; // a guided step on the classroom board
  let scene = null;
  let near = false;
  let glide = 0;
  let begun = false;
  const feed = {
    get canvas() {
      return apps[room].canvas;
    },
    draw(t) {
      act?.(t);
      apps[room].render(t);
    },
  };
  const mid = () => {
    const q = rooms[room].q.board;
    return [(q[0][0] + q[1][0]) / 2, (q[0][1] + q[3][1]) / 2];
  };
  // how much closer the camera goes so that the board fills the picture
  const full = () => {
    const { w, h, q } = rooms[room];
    const [W, H] = [box.clientWidth, box.clientHeight];
    const k = Math.max(W / w, H / h);
    const b = q.board;
    return Math.max(1, Math.min(W / ((b[1][0] - b[0][0]) * w * k), H / ((b[3][1] - b[0][1]) * h * k)) * 0.955);
  };
  const start = () => {
    scene = new PhotoScene(box, { scene: { ...rooms.meet }, images: ['img/rooms/meet.webp', 'img/rooms/class.webp'], feeds: { board: feed }, focus: (r) => [r < 1.2 ? 0.483 : 0.5, 0.56] });
    scene.aim = mid();
    scene.pull = 0;
    scene.zoom = 1;
    scene.layer.style.touchAction = 'pan-y';
    // the pictures may be cropped differently after a turn of the phone
    new ResizeObserver(() => near && ((scene.zoom = full()), scene.place())).observe(box);
  };
  new IntersectionObserver((es, o) => {
    if (!es.some((e) => e.isIntersecting)) return;
    o.disconnect();
    start();
  }, { rootMargin: '900px' }).observe(box);

  // the whole picture and the buttons under it, whatever was pressed
  function inView() {
    const top = box.getBoundingClientRect().top;
    const bar = $('bar').offsetHeight;
    const under = $('btries').getBoundingClientRect().bottom;
    if (top < bar || under > innerHeight) scrollBy({ top: top - bar, behavior: calm ? 'auto' : 'smooth' });
  }

  function step(on) {
    if (!scene || near === on) return;
    near = on;
    $('bstep').textContent = on ? 'Step back' : 'Step up to the board';
    box.classList.toggle('near', on);
    scene.layer.style.touchAction = on ? 'none' : 'pan-y';
    cancelAnimationFrame(glide);
    const [z0, z1] = [scene.zoom, on ? full() : 1];
    const [p0, p1] = [scene.pull, on ? 1 : 0];
    const t0 = performance.now();
    // the board keeps its sharpest size while the camera moves, so nothing is redrawn at every step
    const size = () => (scene.fine = 9);
    size();
    const go = (now) => {
      const k = calm ? 1 : smooth((now - t0) / 750);
      scene.zoom = Math.exp(lerp(Math.log(z0), Math.log(z1), k));
      scene.pull = lerp(p0, p1, k);
      scene.place();
      if (k < 1) glide = requestAnimationFrame(go);
      else {
        scene.fine = 1;
        scene.dirty = 30;
        scene.place();
      }
    };
    go(t0);
  }
  $('bstep').onclick = () => (step(!near), near && inView());

  // moves an imagined finger along a path on the classroom board
  const finger = (app, path, secs) => {
    let from = null;
    let i = 0;
    act = (t) => {
      from ??= t;
      const to = Math.min(path.length, Math.ceil(((t - from) / secs) * path.length));
      for (; i < to; i++) i ? app.move(...path[i]) : app.down(...path[0]);
      if (i >= path.length) (app.up(), (act = null));
    };
  };
  const ramp = (set, values, secs) => {
    let from = null;
    act = (t) => {
      from ??= t;
      const k = Math.min(0.9999, (t - from) / secs) * (values.length - 1);
      const i = Math.floor(k);
      set(Math.round(lerp(values[i], values[i + 1], k - i)));
      if (t - from >= secs) (set(values[values.length - 1]), (act = null));
    };
  };
  const lesson = {
    lens(b) {
      b.open('optics');
      ramp((v) => (b.lens = v), [b.lens, 2, 22, 11], 4);
    },
    drops(b) {
      b.open('titration');
      ramp((v) => (b.ml = v), [0, 27], 3.2);
    },
    elements(b) {
      b.open('elements');
    },
    circle(b) {
      b.open('clean');
      b.tool = 'Pen';
      b.ink.clean = [];
      finger(b, Array.from({ length: 60 }, (_, i) => {
        const a = -1.9 + (i / 59) * 6.3;
        const r = 190 + Math.sin(a * 2.7) * 16;
        return [800 + Math.cos(a) * r, 420 + Math.sin(a) * r * 0.97];
      }), 1.3);
    },
    tools(b) {
      b.open('clean');
      b.menu = true;
    },
  };
  function run(id) {
    act = null;
    if (scene) scene.dirty = 400;
    if (room === 'meet') apps.meet[id]();
    else lesson[id](apps.class);
  }

  const list = $('btries');
  function fill() {
    list.replaceChildren(...TRY[room].map(([name, id, say]) => {
      const b = el('button', { type: 'button', textContent: name, onclick: () => {
        begun = true;
        press(list, (x) => x === b);
        $('bsay').textContent = say;
        const wait = near || calm ? 0 : 620;
        step(true);
        inView();
        setTimeout(() => run(id), wait);
      } });
      b.setAttribute('aria-pressed', 'false');
      return b;
    }));
    $('bsay').textContent = room === 'meet' ? 'Pick one and the board shows you. Then step up and use it yourself.' : 'The board runs Bright Board, our own whiteboard app. Pick one, then try it yourself.';
  }
  fill();
  $('broom').onclick = (e) => {
    const v = e.target.dataset.v;
    if (!v || v === room) return;
    begun = true;
    press($('broom'), (b) => b.dataset.v === v);
    box.dataset.room = v;
    act = null;
    if (!scene) (room = v), fill();
    else {
      scene.layer.classList.add('swap');
      setTimeout(() => {
        room = v;
        fill();
        scene.s.q = rooms[v].q;
        scene.aim = mid();
        scene.dirty = 60;
        scene.place();
        scene.all();
        scene.layer.classList.remove('swap');
      }, calm ? 0 : 260);
    }
  };

  /* a finger on the board */
  const spot = (e) => {
    const r = box.getBoundingClientRect();
    const [u, v] = into(scene.quad('board'), e.clientX - r.left, e.clientY - r.top);
    return [u, v, u >= 0 && u <= 1 && v >= 0 && v <= 1];
  };
  let held = false;
  box.addEventListener('pointerdown', (e) => {
    if (!scene) return;
    const [u, v, on] = spot(e);
    if (!on) return;
    begun = true;
    if (!near) return;
    e.preventDefault();
    act = null;
    held = true;
    box.setPointerCapture(e.pointerId);
    apps[room].down(u * 1600, v * 900);
    scene.dirty = 90;
  });
  box.addEventListener('pointermove', (e) => {
    if (!held) return;
    const all = e.getCoalescedEvents?.() || [];
    for (const q of all.length ? all : [e]) {
      const [u, v] = spot(q);
      apps[room].move(u * 1600, v * 900);
    }
    scene.dirty = 90;
  });
  for (const n of ['pointerup', 'pointercancel']) box.addEventListener(n, () => {
    if (held) apps[room].up();
    held = false;
  });
  box.addEventListener('click', (e) => scene && !near && spot(e)[2] && (step(true), inView()));

  // the first time it is seen, someone writes on the report
  new IntersectionObserver((es, o) => {
    if (!es.some((e) => e.isIntersecting)) return;
    o.disconnect();
    if (!calm) setTimeout(() => !begun && scene && run('write'), 900);
  }, { threshold: 0.6 }).observe(box);
  return { apps, step, run, get scene() { return scene; }, get room() { return room; } };
}
