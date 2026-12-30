// Contenido del modo Online que no son números de ajuste (esos están en CFG.ONLINE):
// facciones, rangos y talentos. Los textos viven en el i18n del cliente por id.

// Cada facción tiene un contacto en las estaciones y una ventaja que crece con el rango.
const FACTIONS: Record<string, { contact: string; perk: number }> = {
  deepcore: { contact: "mara", perk: 0.03 },   // vende mineral más caro
  watch:    { contact: "renn", perk: 0.10 },   // reparaciones más baratas
  drifters: { contact: "wick", perk: 0.03 },   // naves y mejoras más baratas
};

// Reputación necesaria para cada rango (0 = desconocido … 4 = leyenda).
const RANKS = [0, 100, 300, 700, 1500];

const rankOf = (rep: number): number => {
  let r = 0;
  while (r + 1 < RANKS.length && rep >= RANKS[r + 1]) r++;
  return r;
};

// Talentos de piloto: valen en cualquier nave. `step` es la mejora por nivel y `gate`
// los puntos que hay que tener ya en esa rama.
interface Talent { tree: string; step: number; max: number; gate: number; }

const TALENTS: Record<string, Talent> = {
  plating:     { tree: "bulwark",    step: 0.08, max: 3, gate: 0 },
  capacitor:   { tree: "bulwark",    step: 0.10, max: 3, gate: 0 },
  recharge:    { tree: "bulwark",    step: 0.15, max: 3, gate: 3 },
  presence:    { tree: "bulwark",    step: 0.30, max: 3, gate: 5 },

  gunnery:     { tree: "striker",    step: 0.06, max: 3, gate: 0 },
  payload:     { tree: "striker",    step: 0.10, max: 3, gate: 0 },
  loader:      { tree: "striker",    step: 0.10, max: 3, gate: 3 },
  afterburner: { tree: "striker",    step: 0.05, max: 3, gate: 5 },

  nanites:     { tree: "support",    step: 0.12, max: 3, gate: 0 },
  selfRepair:  { tree: "support",    step: 0.003, max: 3, gate: 0 },
  reach:       { tree: "support",    step: 0.12, max: 3, gate: 3 },
  overcharge:  { tree: "support",    step: 0.15, max: 3, gate: 5 },

  drill:       { tree: "prospector", step: 0.08, max: 3, gate: 0 },
  hold:        { tree: "prospector", step: 0.10, max: 3, gate: 0 },
  coolant:     { tree: "prospector", step: 0.10, max: 3, gate: 3 },
  haggler:     { tree: "prospector", step: 0.04, max: 3, gate: 5 },
};

const MAX_LEVEL = 25;
// Experiencia para pasar de `level` al siguiente.
const xpToNext = (level: number): number => 120 + 80 * (level - 1);

module.exports = { FACTIONS, RANKS, rankOf, TALENTS, MAX_LEVEL, xpToNext };
