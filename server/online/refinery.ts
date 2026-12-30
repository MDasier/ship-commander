// Refinería: se deja mineral en una estación y al rato se recoge refinado, que vale más y
// ocupa menos. Cuanto más cuidadoso el método, más rinde y más tarda. El encargo se queda
// en la estación, así que no se pierde si destruyen la nave.

const crypto = require("crypto");
const CFG = require("../config");
const { notifyPlayer } = require("../net/broadcast.ts");
const { cargoUsed } = require("./profile.ts");

const refinedOf = (item: string): string => `${item}_r`;
const canRefine = (item: string): boolean => Object.hasOwn(CFG.ONLINE.ORES, refinedOf(item));

function quoteJob(item: string, n: number, method: string): { out: number; fee: number; seconds: number } {
  const m = CFG.ONLINE.REFINERY.METHODS[method];
  return {
    out: Math.max(1, Math.floor(n * m.yield)),
    fee: Math.ceil(n * CFG.ONLINE.ORES[item].price * m.fee),
    seconds: Math.round(m.base + n * m.perUnit),
  };
}

function startJob(p: Player, zone: string, item: string, method: string): void {
  const prof = p.online!, n = prof.cargo[item] ?? 0;
  if (!n || !canRefine(item) || !Object.hasOwn(CFG.ONLINE.REFINERY.METHODS, method)) return;
  if (prof.jobs.length >= CFG.ONLINE.REFINERY.MAX_JOBS) { notifyPlayer(p.id, "refinery.full"); return; }
  const q = quoteJob(item, n, method);
  if (prof.credits < q.fee) return;
  prof.credits -= q.fee;
  delete prof.cargo[item];
  prof.jobs.push({ id: crypto.randomUUID().slice(0, 8), zone, item: refinedOf(item), n: q.out, startAt: Date.now(), readyAt: Date.now() + q.seconds * 1000 });
}

// Recoge lo que quepa; el resto sigue esperando en la estación.
function collectJob(p: Player, zone: string, id: string): void {
  const prof = p.online!, job = prof.jobs.find(j => j.id === id);
  if (!job || job.zone !== zone || Date.now() < job.readyAt) return;
  const n = Math.min(job.n, (p.cargoMax ?? 0) - cargoUsed(p));
  if (n <= 0) { notifyPlayer(p.id, "mission.noSpace", { n: job.n }); return; }
  prof.cargo[job.item] = (prof.cargo[job.item] ?? 0) + n;
  job.n -= n;
  if (job.n <= 0) prof.jobs = prof.jobs.filter(j => j !== job);
}

// Avisa una vez cuando un encargo termina, esté donde esté el piloto.
function stepJobs(p: Player): void {
  for (const j of p.online?.jobs ?? []) {
    if (j.told || Date.now() < j.readyAt) continue;
    j.told = true;
    notifyPlayer(p.id, "refinery.ready", { item: j.item, station: j.zone });
  }
}

const refineryInfo = (p: Player) => ({
  jobs: p.online!.jobs.map(j => ({ ...j, left: Math.max(0, Math.ceil((j.readyAt - Date.now()) / 1000)), total: Math.round((j.readyAt - j.startAt) / 1000) })),
  max: CFG.ONLINE.REFINERY.MAX_JOBS,
  quotes: Object.fromEntries(Object.entries(p.online!.cargo).filter(([item]) => canRefine(item)).map(([item, n]) =>
    [item, Object.fromEntries(Object.keys(CFG.ONLINE.REFINERY.METHODS).map(m => [m, quoteJob(item, n, m)]))])),
});

module.exports = { startJob, collectJob, stepJobs, refineryInfo, canRefine };
