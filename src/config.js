// Product data. Swap in real .glb models later: see README ("Swapping in real assets").
export const FINISHES = [
  { id: 'black',    name: 'Black',            color: '#16171b', metal: 0.55, rough: 0.34, brushed: 0.0 },
  { id: 'titanium', name: 'Brushed Titanium', color: '#a3a6ae', metal: 1.0,  rough: 0.34, brushed: 1.0 },
  { id: 'gunmetal', name: 'Gunmetal',         color: '#4a4f5a', metal: 1.0,  rough: 0.28, brushed: 0.35 },
  { id: 'gold',     name: 'Gold',             color: '#e0b25a', metal: 1.0,  rough: 0.22, brushed: 0.3 },
  { id: 'bronze',   name: 'Bronze',           color: '#a0643a', metal: 1.0,  rough: 0.28, brushed: 0.5 },
  { id: 'silver',   name: 'Satin Silver',     color: '#d4d7dd', metal: 1.0,  rough: 0.4,  brushed: 0.6 },
];

export const TINTS = [
  { id: 'cobalt',   name: 'Cobalt',        color: '#2c63ff', op: 0.82, refl: 1.0 },
  { id: 'ember',    name: 'Ember',         color: '#ff6a24', op: 0.8,  refl: 1.05 },
  { id: 'obsidian', name: 'Obsidian',      color: '#101014', op: 0.9,  refl: 0.8 },
  { id: 'crimson',  name: 'Crimson',       color: '#d3213a', op: 0.82, refl: 1.0 },
  { id: 'emerald',  name: 'Emerald',       color: '#14a566', op: 0.82, refl: 1.0 },
  { id: 'clear',    name: 'Clear silver',  color: '#cdd6e2', op: 0.3,  refl: 0.7 },
];

// shape: n = superellipse exponent, w/h lens size, taper (aviator), tilt, wrap = bend of the front,
// mode: full | brow | shield
export const MODELS = [
  { id: 'viper',    name: 'Viper',    price: 240, cat: 'sport',   sub: 'Sharp frame · Medium fit',   blurb: 'Brushed titanium angular wrap',
    finish: 'titanium', tint: 'ember',
    shape: { n: 3.4, w: 0.66, h: 0.44, taper: 0.1, tilt: 0.1, wrap: 0.34, rim: 0.028, mode: 'full', bridge: 0.13, temple: 1 } },
  { id: 'flux',     name: 'Flux',     price: 220, cat: 'sport',   sub: 'Solar Shield · Rimless visor', blurb: 'Panoramic rimless visor',
    finish: 'silver', tint: 'crimson',
    shape: { n: 2.5, w: 1.46, h: 0.54, taper: 0.0, tilt: 0.0, wrap: 0.5, rim: 0.0, mode: 'shield', bridge: 0.0, temple: 0.9 } },
  { id: 'vendetta', name: 'Vendetta', price: 210, cat: 'classic', sub: 'Noir Square · Large fit',    blurb: 'Noir square sculpted frame',
    finish: 'black', tint: 'obsidian',
    shape: { n: 5.0, w: 0.62, h: 0.5, taper: 0.0, tilt: 0.0, wrap: 0.1, rim: 0.06, mode: 'full', bridge: 0.12, temple: 1.3 } },
  { id: 'strada',   name: 'Strada',   price: 260, cat: 'classic', sub: 'Gold Pilot · Medium fit',    blurb: 'Modern metal aviator',
    finish: 'gold', tint: 'emerald',
    shape: { n: 2.3, w: 0.7, h: 0.62, taper: 0.42, tilt: -0.04, wrap: 0.1, rim: 0.022, mode: 'full', bridge: 0.12, temple: 0.7, doubleBridge: true } },
  { id: 'corsa',    name: 'Corsa',    price: 230, cat: 'sport',   sub: 'Cobalt / Gunmetal · Semi-rimless', blurb: 'Semi-rimless speed wrap',
    finish: 'gunmetal', tint: 'cobalt',
    shape: { n: 2.8, w: 0.66, h: 0.4, taper: 0.05, tilt: 0.06, wrap: 0.4, rim: 0.03, mode: 'brow', bridge: 0.1, temple: 0.9 } },
  { id: 'torque',   name: 'Torque',   price: 250, cat: 'sport',   sub: 'Matte Obsidian · Wide temple', blurb: 'Matte obsidian performance frame',
    finish: 'black', tint: 'crimson',
    shape: { n: 3.0, w: 0.68, h: 0.45, taper: 0.06, tilt: 0.04, wrap: 0.3, rim: 0.05, mode: 'full', bridge: 0.12, temple: 1.7 } },
];
export const HERO_MODELS = ['viper', 'flux', 'vendetta', 'strada'];
export const modelById = (id) => MODELS.find((m) => m.id === id) || MODELS[0];
export const finishById = (id) => FINISHES.find((f) => f.id === id) || FINISHES[0];
export const tintById = (id) => TINTS.find((t) => t.id === id) || TINTS[0];

// Ride timeline (scroll progress c)
export const T = { entry0: 0.22, rideIn: 0.36, rideOut: 0.76, rideP0: 0.30, rideP1: 0.80 };

// Hero portrait alignment. x/y = midpoint between the eyes in portrait-plane units (plane is HERO_PLANE.h tall),
// scale = glasses scale at rest, z = how far in front of the plane the glasses sit.
export const HERO_PLANE = { h: 5.0, aspect: 1152 / 1536 };
export const HERO_FACE = { x: -0.04, y: 0.54, z: 0.35, scale: 1.1, dy: -0.13 };
export const ASSET = (f) => import.meta.env.BASE_URL + 'assets/' + f;
