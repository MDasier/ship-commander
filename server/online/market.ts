// Mercado: cada estación tiene su propio precio para cada mercancía. Se mueve solo con el
// tiempo, baja cuando se vende mucho de lo mismo y a veces hay escasez y sube de golpe.
// Es común a todos los pilotos y vive en memoria.

const CFG = require("../config");
const { rooms } = require("../state.ts") as { rooms: Record<string, Room> };
const { notifyPlayer } = require("../net/broadcast.ts");
const { ZONES } = require("./zones.ts");
const { sellBonus } = require("./profile.ts");

interface Quote { factor: number; hotUntil: number; history: number[]; }

const HISTORY = 12;
const quotes: Record<string, Record<string, Quote>> = {};
let nextTickAt = 0;

const stations = (): string[] => Object.keys(ZONES).filter(z => ZONES[z].station);
const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v));

function quote(zone: string, item: string): Quote {
  const byItem = (quotes[zone] ??= {});
  // Arranca ya con variación: la primera visita no encuentra todo a precio de catálogo
  return (byItem[item] ??= { factor: 0.75 + Math.random() * 0.5, hotUntil: 0, history: [] });
}

// Multiplicador actual: gusto de la estación × momento del mercado × escasez.
function factorOf(zone: string, item: string): number {
  const q = quote(zone, item);
  return (ZONES[zone].market[item] ?? 1) * q.factor * (q.hotUntil > Date.now() ? CFG.ONLINE.MARKET.SHORTAGE_MULT : 1);
}

const rawPrice = (zone: string, item: string): number => CFG.ONLINE.ORES[item].price * factorOf(zone, item);

// Precio por unidad para un piloto, con su reputación y talentos.
const priceFor = (p: Player, zone: string, item: string): number =>
  Math.max(1, Math.round(rawPrice(zone, item) * sellBonus(p)));

// Cada unidad vendida abarata la siguiente: vaciar una bodega entera de lo mismo rinde menos.
function valueOf(p: Player, zone: string, item: string, n: number): number {
  const keep = 1 - CFG.ONLINE.MARKET.IMPACT;
  return Math.round(rawPrice(zone, item) * sellBonus(p) * (1 - Math.pow(keep, n)) / (1 - keep));
}

function sellTo(p: Player, zone: string, item: string, n: number): number {
  const total = valueOf(p, zone, item, n);
  const q = quote(zone, item);
  q.factor = Math.max(CFG.ONLINE.MARKET.MIN, q.factor * Math.pow(1 - CFG.ONLINE.MARKET.IMPACT, n));
  return total;
}

// Mejor precio de una mercancía ahora mismo en cualquier estación (para pagar encargos).
const bestPrice = (item: string): number => Math.max(...stations().map(z => rawPrice(z, item)));

function tick(): void {
  const M = CFG.ONLINE.MARKET, items = Object.keys(CFG.ONLINE.ORES);
  for (const z of stations()) {
    for (const item of items) {
      const q = quote(z, item);
      q.history.push(Math.round(rawPrice(z, item)));
      if (q.history.length > HISTORY) q.history.shift();
      q.factor = clamp(q.factor + (1 - q.factor) * M.PULL + (Math.random() * 2 - 1) * M.SWING, M.MIN, M.MAX);
    }
  }
  if (Math.random() < M.SHORTAGE_CHANCE) {
    const z = stations()[Math.floor(Math.random() * stations().length)];
    const item = items[Math.floor(Math.random() * items.length)];
    quote(z, item).hotUntil = Date.now() + M.SHORTAGE_MS;
    for (const r of Object.values(rooms)) {
      if (r.online) for (const p of Object.values(r.players)) if (!p.isBot) notifyPlayer(p.id, "market.shortage", { item, station: z });
    }
  }
}

function stepMarket(): void {
  const now = Date.now();
  if (now < nextTickAt) return;
  nextTickAt = now + CFG.ONLINE.MARKET.TICK_MS;
  tick();
}

// Lo que ve un piloto. En vuelo, solo precios; atracado, también la evolución.
function marketFor(p: Player, full: boolean): Record<string, unknown> {
  const now = Date.now();
  return Object.fromEntries(stations().map(z => [z, Object.fromEntries(Object.keys(CFG.ONLINE.ORES).map(item => {
    const q = quote(z, item);
    return [item, {
      price: priceFor(p, z, item),
      hot: q.hotUntil > now || undefined,
      ...(full ? { history: q.history } : {}),
    }];
  }))]));
}

module.exports = { priceFor, valueOf, sellTo, bestPrice, stepMarket, marketFor, tick, quote };
