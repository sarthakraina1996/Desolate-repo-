// Ready-made stalls to start from. Every one can be changed afterwards.
const base = { side: 'right', kind: 'custom', high: 3.95, raised: true, top: 'band', head: 'white', wall: 'mix', floor: 'oak', tower: true, hang: 'none', light: 'white' };
// a thing: [what, x, z, quarter turns, what stands on it or hangs over it, half a quarter turn more]
// the ones on it are written the same way, measured from its middle and turned with it
const flat = (list, [ox, oz, or] = [0, 0, 0]) => list.flatMap(([k, x, z, r = 0, on = [], q = 0]) => {
  const [c, s] = [[1, 0], [0, 1], [-1, 0], [0, -1]][or];
  const t = { k, x: ox + x * c + z * s, z: oz - x * s + z * c, r: (or + r) % 4, q };
  return [t, ...flat(on, [t.x, t.z, t.r])];
});
const plan = (id, name, note, o, list) => ({ id, name, note, plan: { ...base, ...o, items: flat(list) } });

export const PLANS = [
  plan('sample', 'All-rounder', 'Meeting room, LED wall, plinths and seating', { w: 9, d: 6, open: 3 }, [
    ['room', -2.88, -1.63, 0, [['water1', 0, -0.08]]], ['led', 0.4, -2.63], ['print', 3.25, -2.68],
    ['counter', 0.95, 2.05, 0, [['laptop1', -0.45, -0.05, 2], ['leaflets1', 0.12, 0.05], ['vase1', 0.6, 0], ['pend1', -0.45, 0], ['pend1', 0.45, 0]]],
    ['cafe', -0.9, 0.9, 0, [['cups1', 0, 0]]], ['cafe', 1.5, 0, 0, [['bowl1', 0, 0]]],
    ['plinth', 3.95, 1.15, 1, [['beam1', 0, 0]]], ['plinth', 3.95, 0.05, 1, [['beam1', 0, 0]]], ['plinth', 3.95, -1.05, 1, [['beam1', 0, 0]]], ['plant', -1.05, -0.65], ['plant', -2.55, 2.6],
  ]),
  plan('launch', 'Product launch', 'Large LED wall, round platform, hanging sign', { w: 10, d: 8, open: 3, high: 4.5, top: 'slim', head: 'dark', wall: 'dark', floor: 'stone', hang: 'square', light: 'dim' }, [
    ['ledL', 0.2, -3.6], ['podium', 0.2, -0.35, 0, [['beam1', -0.45, 0.1], ['beam1', 0.45, 0.1], ['beam1', 0, -0.35, 2]]], ['store', -4.05, -3.22], ['totem', -3.4, -0.4, 1], ['kiosk', 3.2, -0.9, 3], ['kiosk', 3.2, 0.4, 3],
    ['curve', 1.8, 2.7, 0, [['laptop1', 0.55, 0.12, 2], ['leaflets1', -0.55, 0.12]]], ['duo', -2.6, 1.9, 0, [['cups1', 0, 0]]], ['floor2', -3.5, 1.4], ['greenwall', 3.85, -3.68], ['up2', 3.85, -3.1], ['plant', 4.4, -0.2],
  ]),
  plan('machines', 'Machinery', 'Clear floor for two machines, sales tables behind', { w: 12, d: 7, open: 3, top: 'slim', head: 'brand', wall: 'white', floor: 'grey', raised: false }, [
    ['machine', -1.9, 1.3, 0, [['beam1', -0.5, 0.2], ['beam1', 0.5, 0.2]]], ['machine', 2.3, 1.3, 0, [['beam1', -0.5, 0.2], ['beam1', 0.5, 0.2]]], ['room', -4.38, -2.13], ['tv', -1.3, -3.08], ['samples', 0.7, -3.08], ['store', 5.1, -2.72], ['cafe', 3, -2.1, 0, [['water1', 0, 0]]],
    ['counter', 4.75, 2.3, 1, [['laptop1', -0.45, -0.05, 2], ['sign1', 0.3, 0.12]]], ['rack', 5.4, 0.2, 1], ['plant', -5.55, 0.35], ['posts1', -2.8, 2.75], ['posts1', -1.1, 2.75], ['posts1', 1.45, 2.75], ['posts1', 3.15, 2.75],
  ]),
  plan('food', 'Food and drink', 'Coffee bar for tastings, shelves and high tables', { w: 6, d: 6, open: 2, top: 'timber', head: 'oak', wall: 'white', floor: 'oak', tower: false, light: 'warm' }, [
    ['shelf', -1.75, -2.62], ['coffee', 0.6, -1.0, 0, [['leaves1', 0.9, 0], ['pend1', -0.6, 0], ['pend1', 0.6, 0]]], ['store', 2.1, -2.22], ['bar', -1.35, 0.75, 0, [['cups1', 0, 0], ['pend1', 0, 0]]], ['bar', 1.6, 1, 0, [['bowl1', 0, 0], ['pend1', 0, 0]]],
    ['counter', -1.2, 2.45, 0, [['bottles1', -0.45, 0], ['leaflets1', 0.1, 0.05], ['pampas1', 0.6, 0]]], ['planter', 1.75, 2.62], ['shelf', -2.63, -0.9, 1], ['plant', 2.55, -0.6],
  ]),
  plan('fashion', 'Fashion and lifestyle', 'Arches, rails, a photo wall and a sofa corner', { w: 8, d: 5, open: 2, top: 'arch', head: 'white', wall: 'white', floor: 'white', tower: false, raised: true, light: 'warm' }, [
    ['photo', 0.4, -2.13], ['rail', -2.7, -2.05], ['rail', 2.6, -2.05], ['sofa', -1.7, 0.4, 0, [['pampas1', 0, 0.16]]], ['floor2', -3.2, 0.1], ['table', 1.6, 0.2, 0, [['beam1', -0.45, 0], ['beam1', 0.45, 0]]], ['steps', 2.95, 1.5, 1, [['beam1', 0, 0]]],
    ['counter', 0.2, 1.95, 0, [['sign1', -0.35, 0.12], ['vase1', 0.55, 0]]], ['plant', 3.3, -0.6], ['plant', -3.3, 1.5],
  ]),
  plan('building', 'Building materials', 'Sample boards you can touch, wood and plants', { w: 9, d: 6, open: 2, top: 'timber', head: 'oak', wall: 'slat', floor: 'stone', tower: true }, [
    ['samples', -1.9, -2.58], ['samples', 0, -2.58], ['greenwall', 1.95, -2.68], ['samples', -4.09, -0.6, 1], ['table', -0.9, 0.1, 0, [['pend1', -0.45, 0], ['pend1', 0.45, 0]]], ['bar', 2.5, 0.2, 0, [['cups1', 0, 0], ['pend1', 0, 0]]],
    ['counter', 0.8, 2.05, 0, [['laptop1', -0.45, -0.05, 2], ['leaflets1', 0.12, 0.05], ['vase1', 0.6, 0]]], ['rack', 4, 0.9, 1], ['planter', -1.7, 2.6], ['store', 3.65, -1.9],
  ]),
  plan('health', 'Health and pharma', 'Calm, closed meetings and demo screens', { w: 9, d: 6, open: 4, top: 'ring', head: 'white', wall: 'white', floor: 'white', tower: false }, [
    ['roomC', -1.5, -0.6], ['roomS', 1.0, -0.8], ['curve', 0, 2.0, 0, [['tablet1', -0.55, 0.12], ['vase1', 0.6, 0.14]]], ['totem', 3.4, 1.7, 1], ['cabinet', 2.6, -0.8, 1], ['duo', 3.0, -2.2, 0, [['water1', 0, 0]]], ['kiosk', -3.8, 1.2, 3], ['kiosk', -3.8, 0, 3], ['plant', -3.9, -2.4], ['plant', 3.9, -0.2], ['photo', -1.3, -2.5, 2],
  ]),
  plan('talks', 'Talks and training', 'Small stage, seats and a screen', { w: 8, d: 7, open: 3, top: 'slim', head: 'white', wall: 'brand', floor: 'grey', tower: false, hang: 'round' }, [
    ['led', 0.3, -3.13], ['stage', 0.3, -1.85, 0, [['beam1', -0.4, 0.3]]], ['seats', 0.3, 0.75, 2], ['store', -3.15, -2.72], ['bar', 2.95, 0.8, 0, [['water1', 0, 0], ['pend1', 0, 0]]], ['counter', -2.7, 2.6, 0, [['leaflets1', 0.1, 0.05], ['laptop1', -0.45, -0.05, 2]]], ['rack', -1.35, 2.65], ['water', 3.6, -3.1], ['plant', 3.55, -1.6], ['plant', -3.55, -1.75],
  ]),
  plan('small', 'Small stall', 'Counter, screen and shelves on 9 m²', { w: 3, d: 3, open: 2, high: 3.2, top: 'band', wall: 'mix', tower: false }, [
    ['tv', -0.55, -1.08], ['counter', -0.15, 1, 0, [['leaflets1', -0.3, 0.05], ['vase1', 0.55, 0], ['pend1', 0, 0]]], ['plinth', -0.95, 0.2, 1, [['beam1', 0, 0]]], ['plant', 1.05, -1.05],
  ]),
  plan('double', 'Double-decker', 'Meetings upstairs, products below', { w: 12, d: 8, open: 3, kind: 'double' }, [
    ['room', -4.38, -2.63], ['ledL', 0.3, -3.6], ['store', 4.7, -3.22], ['sofa', -1.2, -0.7, 0, [['vase1', 0, 0.16]]], ['podium', 1.9, 0.5, 0, [['beam1', -0.4, 0.1], ['beam1', 0.4, 0.1]]], ['curve', 0.6, 3, 0, [['laptop1', 0.55, 0.12, 2], ['leaflets1', -0.55, 0.12]]], ['cafe', -3.4, 1, 0, [['cups1', 0, 0]]], ['plinth', 3.8, 3.4], ['plinth', 3.05, 3.4], ['plant', -2.6, -2.2],
  ]),
  plan('pavilion', 'Country pavilion', 'Equal booths under one roof', { w: 15, d: 9, open: 4, kind: 'pavilion' }, [
    ['counter', 0, 3.33, 0, [['sign1', -0.3, 0.12], ['leaflets1', 0.4, 0.05]]], ['plant', -1.5, 3.7], ['plant', 1.5, 3.7], ['totem', -4.6, 3.6], ['totem', 4.6, 3.6],
  ]),
  plan('empty', 'Empty floor', 'Start with nothing and build it up', { w: 6, d: 6, open: 3, tower: false }, []),
];
