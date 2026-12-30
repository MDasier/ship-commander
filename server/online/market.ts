// Mercado: cada estación tiene su propio precio para cada mercancía. Se mueve solo con el
// tiempo, baja cuando se vende mucho de lo mismo y a veces hay escasez y sube de golpe.
// Es común a todos los pilotos y vive en memoria.

const CFG = require("../config");
const { rooms } = require("../state.ts") as { rooms: Record<string, Room> };
const { notifyPlayer } = require("../net/broadcast.ts");
const { ZONES } = require("./zones.ts");
const { sellBonus, cargoUsed, addRep } = require("./profile.ts");

interface Quote { factor: number; hotUntil: number; history: number[]; stock: number; }

const HISTORY = 12;
const quotes: Record<string, Record<string, Quote>> = {};
let nextTickAt = 0;

const stations = (): string[] => Object.keys(ZONES).filter(z => ZONES[z].station);
const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v));

function quote(zone: string, item: string): Quote {
  const byItem = (quotes[zone] ??= {});
  // Arranca ya con variación: la primera visita no encuentra todo a precio de catálogo
  return (byItem[item] ??= {
    factor: 0.75 + Math.random() * 0.5, hotUntil: 0, history: [], stock: CFG.ONLINE.ORES[item].stock ?? 0,
  });
}

// Multiplicador actual: gusto de la estación × momento del mercado × escasez.
function factorOf(zone: string, item: string): number {
  const q = quote(zone, item);
  return (ZONES[zone].market[item] ?? 1) * q.factor * (q.hotUntil > Date.now() ? CFG.ONLINE.MARKET.SHORTAGE_MULT : 1);
}

const rawPrice = (zone: string, item: string): number => CFG.ONLINE.ORES[item].price * factorOf(zone, item);

// Las ventajas al vender son para lo que se saca con las manos. En el comercio no cuentan:
// permitirían comprar y revender con ganancia sin moverse de la estación.
const bonusFor = (p: Player, item: string): number => (CFG.ONLINE.ORES[item].trade ? 1 : sellBonus(p));
const impactOf = (item: string): number => (CFG.ONLINE.ORES[item].trade ? CFG.ONLINE.MARKET.TRADE_IMPACT : CFG.ONLINE.MARKET.IMPACT);

// Precio por unidad para un piloto, con su reputación y talentos.
const priceFor = (p: Player, zone: string, item: string): number =>
  Math.max(1, Math.round(rawPrice(zone, item) * bonusFor(p, item)));

// Cada unidad vendida abarata la siguiente: vaciar una bodega entera de lo mismo rinde menos.
function valueOf(p: Player, zone: string, item: string, n: number): number {
  const keep = 1 - impactOf(item);
  return Math.round(rawPrice(zone, item) * bonusFor(p, item) * (1 - Math.pow(keep, n)) / (1 - keep));
}

function sellTo(p: Player, zone: string, item: string, n: number): number {
  const total = valueOf(p, zone, item, n);
  const q = quote(zone, item);
  q.factor = Math.max(CFG.ONLINE.MARKET.MIN, q.factor * Math.pow(1 - impactOf(item), n));
  return total;
}

// ── Compra ───────────────────────────────────────────────────

const isSold = (zone: string, item: string): boolean => !!ZONES[zone].sells?.includes(item);

// Comprar encarece: el coste sube con cada unidad.
function costOf(zone: string, item: string, n: number): number {
  const up = 1 + impactOf(item);
  return Math.ceil(rawPrice(zone, item) * CFG.ONLINE.MARKET.SPREAD * (Math.pow(up, n) - 1) / (up - 1));
}

// Cuántas unidades puede llevarse como mucho: almacén, bodega y dinero.
function maxBuy(p: Player, zone: string, item: string): number {
  let n = Math.min(Math.floor(quote(zone, item).stock), (p.cargoMax ?? 0) - cargoUsed(p));
  while (n > 0 && costOf(zone, item, n) > p.online!.credits) n--;
  return Math.max(0, n);
}

function buy(p: Player, zone: string, item: string, want: number): void {
  if (!isSold(zone, item)) return;
  const n = Math.min(Math.floor(want) || 0, maxBuy(p, zone, item));
  if (n <= 0) return;
  p.online!.credits -= costOf(zone, item, n);
  p.online!.cargo[item] = (p.online!.cargo[item] ?? 0) + n;
  const q = quote(zone, item);
  q.stock -= n;
  q.factor = Math.min(CFG.ONLINE.MARKET.MAX, q.factor * Math.pow(1 + impactOf(item), n));
}

const shopFor = (p: Player, zone: string) => Object.fromEntries((ZONES[zone].sells ?? []).map((item: string) => {
  const max = maxBuy(p, zone, item), some = Math.min(10, max);
  return [item, { stock: Math.floor(quote(zone, item).stock), unit: costOf(zone, item, 1), some, someCost: costOf(zone, item, some), max, maxCost: costOf(zone, item, max) }];
}));

// Registro al atracar en puerto seguro: si pillan contrabando, lo requisan y multan.
function inspect(p: Player, zone: string): void {
  const M = CFG.ONLINE.MARKET, cargo = p.online!.cargo;
  const illegal = Object.keys(cargo).filter(i => CFG.ONLINE.ORES[i]?.illegal);
  if (!ZONES[zone].safe || !illegal.length) return;
  if (Math.random() > M.INSPECT_CHANCE) { notifyPlayer(p.id, "trade.unnoticed"); return; }
  let value = 0;
  for (const i of illegal) { value += cargo[i] * CFG.ONLINE.ORES[i].price; delete cargo[i]; }
  const fine = Math.min(p.online!.credits, Math.round(value * M.INSPECT_FINE));
  p.online!.credits -= fine;
  addRep(p, "watch", -M.INSPECT_REP);
  notifyPlayer(p.id, "trade.caught", { n: fine });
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
      const full = CFG.ONLINE.ORES[item].stock ?? 0;
      q.stock = Math.min(full, q.stock + full * M.RESTOCK);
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

module.exports = { priceFor, valueOf, sellTo, bestPrice, stepMarket, marketFor, tick, quote, buy, costOf, shopFor, inspect };
