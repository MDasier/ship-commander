import { useEffect, useState } from "react";
import { useI18n } from "../hooks/useI18n";
import { getAllShips, getMe, getOnline, onlineSend, roomLeave } from "../game";
import { ORE_COLORS } from "../game/render/online";
import { ShipPreview, type ShipMeta } from "./ds";

// Hangar del modo Online: se muestra mientras la nave está atracada. Vender carga,
// reparar, cambiar o comprar nave y montar mejoras. Todo lo decide el servidor: aquí
// solo se envía la acción y se refleja el perfil que vuelve en el estado.

type Levels = Record<string, number>;
type Profile = {
  credits: number;
  owned: string[];
  upgrades: Record<string, Levels>;
  lost: Record<string, Levels>;
  cargo: Record<string, number>;
};
type StationInfo = {
  seats: number;
  crew: { id: string; name: string }[];
  pilot: { name: string; shipType: string } | null;
  boardable: { id: string; name: string; shipType: string; free: number }[];
};
type OnlineShip = ShipMeta & { cargo?: number };
type Pilot = {
  shipType: string; hp: number; maxHp: number; maxShield?: number; cargoMax?: number; online?: Profile;
  station?: StationInfo;
};
type Catalog = {
  ores: Record<string, { price: number }>;
  upgrades: Record<string, { price: number; max: number; step: number; ships?: string[] }>;
  shipPrices: Record<string, number>;
  repairPerHp: number;
  recoverFraction: number;
};

const money = (n: number) => `${Math.round(n).toLocaleString()} cr`;
const levelPrice = (base: number, level: number) => Math.round(base * 2 ** level);

export default function Station() {
  const { t } = useI18n();
  const [me, setMe] = useState<Pilot | undefined>(() => getMe());
  const catalog = getOnline()?.catalog as Catalog | undefined;
  const ships = getAllShips() as Record<string, OnlineShip> | null;

  // El estado llega 30 veces/s; el panel se refresca a un ritmo legible.
  useEffect(() => {
    const id = setInterval(() => setMe(getMe()), 150);
    return () => clearInterval(id);
  }, []);

  if (!me?.online || !catalog || !ships) return null;

  const prof = me.online;
  const type = me.shipType;
  const info = me.station;

  // A bordo de la nave de otro: solo queda esperar a que despegue, o bajarse
  if (info?.pilot) {
    return (
      <div className="fixed inset-0 z-[350] flex animate-gs-fade items-center justify-center bg-gs-void/96 px-6 font-body text-white">
        <section className="gs-panel flex w-full max-w-[520px] flex-col items-center gap-5 p-8 text-center">
          <h1 className="m-0 font-display text-[28px] font-black">{t("online.aboard", { name: info.pilot.name })}</h1>
          <ShipPreview type={info.pilot.shipType} w={340} h={200} />
          <p className="m-0 text-[15px] text-gs-grey-2">{t("online.aboardSub")}</p>
          <button className="gs-btn w-full" onClick={() => onlineSend("leaveCrew")}>
            {t("online.leaveCrew")}
          </button>
        </section>
      </div>
    );
  }
  const cargo = Object.entries(prof.cargo);
  const cargoValue = cargo.reduce((s, [ore, n]) => s + n * (catalog.ores[ore]?.price ?? 0), 0);
  const used = cargo.reduce((s, [, n]) => s + n, 0);
  const repair = Math.ceil(Math.max(0, me.maxHp - me.hp) * catalog.repairPerHp);
  const mounted = prof.upgrades[type] ?? {};
  const lost = prof.lost[type];
  const recover = lost
    ? Math.round(catalog.recoverFraction * Object.entries(lost).reduce((sum, [id, lvls]) => {
        for (let l = 0; l < lvls; l++) sum += levelPrice(catalog.upgrades[id].price, l);
        return sum;
      }, 0))
    : 0;
  const forSale = Object.keys(catalog.shipPrices).filter((id) => !prof.owned.includes(id));
  const slots = Object.entries(catalog.upgrades).filter(([, u]) => !u.ships || u.ships.includes(type));

  const stats: [string, string][] = [
    [t("online.hull"), `${Math.ceil(me.hp)} / ${me.maxHp}`],
    [t("online.shield"), String(me.maxShield ?? 0)],
    [t("online.cargo"), me.cargoMax ? `${used} / ${me.cargoMax}` : "—"],
  ];

  return (
    <div className="gs-scroll fixed inset-0 z-[350] animate-gs-fade overflow-y-auto bg-gs-void/96 font-body text-white">
      <div className="mx-auto flex min-h-full max-w-[1180px] flex-col gap-5 px-6 py-8">
        <header className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <span className="gs-eyebrow">{t("zone.haven")}</span>
            <h1 className="m-0 font-display text-[34px] font-black leading-tight">{t("online.hangar")}</h1>
          </div>
          <span className="gs-hud-mono text-[26px] font-bold text-gs-gold-bright">{money(prof.credits)}</span>
        </header>

        <div className="grid flex-1 gap-5 lg:grid-cols-[300px_1fr_320px]">
          {/* Naves */}
          <section className="gs-panel flex flex-col gap-2.5 p-4">
            <span className="gs-eyebrow text-gs-grey-3">{t("online.myShips")}</span>
            {prof.owned.map((id) => (
              <button
                key={id}
                className={`gs-seg flex items-center gap-3 text-left ${id === type ? "is-active" : ""}`}
                aria-pressed={id === type}
                onClick={() => onlineSend("selectShip", { id })}
              >
                <ShipPreview type={id} w={70} h={42} />
                <span className="flex-1 text-[15px] font-bold">{ships[id]?.label ?? id}</span>
              </button>
            ))}
            {forSale.length > 0 && <span className="gs-eyebrow mt-3 text-gs-grey-3">{t("online.forSale")}</span>}
            {forSale.map((id) => (
              <button
                key={id}
                className="gs-seg flex items-center gap-3 text-left"
                disabled={prof.credits < catalog.shipPrices[id]}
                onClick={() => onlineSend("buyShip", { id })}
              >
                <ShipPreview type={id} w={70} h={42} />
                <span className="flex-1 text-[15px] font-bold">
                  {ships[id]?.label ?? id}
                  <span className="block font-mono text-[13px] font-semibold text-gs-gold-bright">
                    {money(catalog.shipPrices[id])}
                  </span>
                </span>
              </button>
            ))}
          </section>

          {/* Nave activa */}
          <section className="gs-panel flex flex-col items-center gap-4 p-6">
            <h2 className="m-0 font-display text-[24px] font-extrabold">{ships[type]?.label ?? type}</h2>
            <p className="m-0 text-center text-[14px] text-gs-grey-2">{t(`ship.${type}.role`)}</p>
            <ShipPreview type={type} w={340} h={200} />
            <dl className="m-0 grid w-full grid-cols-3 gap-3 text-center">
              {stats.map(([label, value]) => (
                <div key={label}>
                  <dt className="text-[13px] text-gs-grey-3">{label}</dt>
                  <dd className="gs-hud-mono m-0 text-[17px] font-bold">{value}</dd>
                </div>
              ))}
            </dl>
            {repair > 0 && (
              <button className="gs-btn w-full" disabled={prof.credits < repair} onClick={() => onlineSend("repair")}>
                {t("online.repair")} · {money(repair)}
              </button>
            )}
            {lost && (
              <button
                className="gs-btn w-full border-gs-gold"
                disabled={prof.credits < recover}
                onClick={() => onlineSend("recover")}
              >
                {t("online.recover")} · {money(recover)}
              </button>
            )}
          </section>

          <div className="flex flex-col gap-5">
            {/* Bodega */}
            <section className="gs-panel flex flex-col gap-2.5 p-4">
              <span className="gs-eyebrow text-gs-grey-3">{t("online.cargo")}</span>
              {cargo.length === 0 && <p className="m-0 text-[14px] text-gs-grey-3">{t("online.cargoEmpty")}</p>}
              {cargo.map(([ore, n]) => (
                <div key={ore} className="flex items-center gap-2.5 text-[15px]">
                  <span
                    className="h-3 w-3 rotate-45"
                    style={{ background: (ORE_COLORS as Record<string, string>)[ore] }}
                    aria-hidden="true"
                  />
                  <span className="flex-1">{t(`ore.${ore}`)}</span>
                  <span className="gs-hud-mono text-gs-grey-2">
                    {n} × {catalog.ores[ore]?.price}
                  </span>
                </div>
              ))}
              <button className="gs-btn gs-btn-primary mt-1" disabled={!cargo.length} onClick={() => onlineSend("sell")}>
                {cargo.length ? `${t("online.sell")} · ${money(cargoValue)}` : t("online.sell")}
              </button>
            </section>

            {/* Tripulación: la mía, si la nave tiene torretas, y naves con plaza libre */}
            <section className="gs-panel flex flex-col gap-2.5 p-4">
              <span className="gs-eyebrow text-gs-grey-3">{t("online.crew")}</span>
              {info && info.seats > 0 && (
                <p className="m-0 text-[14px] text-gs-grey-2">
                  {t("online.crewSeats", { n: info.crew.length, total: info.seats })}
                </p>
              )}
              {info?.crew.map((c) => (
                <div key={c.id} className="flex items-center gap-3">
                  <span className="flex-1 truncate text-[15px] font-bold">{c.name}</span>
                  <button className="gs-btn gs-btn-danger px-3 py-2 text-[14px]" onClick={() => onlineSend("kick", { id: c.id })}>
                    {t("online.kick")}
                  </button>
                </div>
              ))}
              {info?.boardable.map((o) => (
                <div key={o.id} className="flex items-center gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-[15px] font-bold">{o.name}</div>
                    <div className="text-[13px] text-gs-grey-3">
                      {ships[o.shipType]?.label} · {t("online.freeSeats", { n: o.free })}
                    </div>
                  </div>
                  <button className="gs-btn px-3 py-2 text-[14px]" onClick={() => onlineSend("board", { id: o.id })}>
                    {t("online.board")}
                  </button>
                </div>
              ))}
              {info && info.seats === 0 && info.boardable.length === 0 && (
                <p className="m-0 text-[14px] text-gs-grey-3">{t("online.noBoardable")}</p>
              )}
            </section>

            {/* Mejoras */}
            <section className="gs-panel flex flex-col gap-3 p-4">
              <span className="gs-eyebrow text-gs-grey-3">{t("online.upgrades")}</span>
              {slots.map(([id, u]) => {
                const level = mounted[id] ?? 0;
                const price = levelPrice(u.price, level);
                const full = level >= u.max;
                return (
                  <div key={id} className="flex items-center gap-3">
                    <div className="flex-1">
                      <div className="text-[15px] font-bold">{t(`upgrade.${id}`)}</div>
                      <div className="mt-1 flex items-center gap-1.5" aria-label={`${level}/${u.max}`}>
                        {Array.from({ length: u.max }, (_, i) => (
                          <span key={i} className={`h-1.5 w-6 rounded-sm ${i < level ? "bg-gs-gold-bright" : "bg-gs-rule/15"}`} />
                        ))}
                        <span className="ml-1 text-[13px] text-gs-grey-3">+{Math.round(u.step * 100)}%</span>
                      </div>
                    </div>
                    <button
                      className="gs-btn min-w-[104px] px-3 py-2 text-[14px]"
                      disabled={full || prof.credits < price}
                      onClick={() => onlineSend("upgrade", { id })}
                    >
                      {full ? t("online.max") : money(price)}
                    </button>
                  </div>
                );
              })}
            </section>
          </div>
        </div>

        <footer className="sticky bottom-0 -mx-2 flex flex-wrap gap-3 bg-gs-void px-2 py-4">
          <button className="gs-btn gs-btn-ghost" onClick={() => roomLeave()}>
            {t("online.exit")}
          </button>
          <button
            className="gs-btn gs-btn-primary flex-1 py-4 font-display text-[18px] uppercase tracking-[0.14em]"
            onClick={() => onlineSend("undock")}
          >
            {t("online.undock")}
          </button>
        </footer>
      </div>
    </div>
  );
}
