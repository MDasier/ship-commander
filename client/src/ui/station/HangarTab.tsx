import { useI18n } from "../../hooks/useI18n";
import { onlineSend } from "../../game";
import { ORE_COLORS } from "../../game/render/online";
import { ShipPreview } from "../ds";
import { money, type TabProps } from "./types";

const TIER_COLORS = ["", "#7dc8ff", "#c08bff", "#ffb347"];

// Naves, reparación, bodega y mejoras de la nave activa.
export default function HangarTab({ me, prof, info, catalog, ships, market, zone }: TabProps) {
  const { t } = useI18n();
  const type = me.shipType;
  const cargo = Object.entries(prof.cargo);
  const sellable = cargo.filter(([item]) => item !== "crate");
  const cargoValue = sellable.reduce((s, [item]) => s + (info.cargoValue[item] ?? 0), 0);
  const used = cargo.reduce((s, [, n]) => s + n, 0);
  const mounted = prof.upgrades[type] ?? {};
  const fitted = prof.modules.filter((m) => m.ship === type && !m.lost);
  const forSale = Object.keys(info.ships).filter((id) => !prof.owned.includes(id));
  const slots = Object.entries(catalog.upgrades).filter(([, u]) => !u.ships || u.ships.includes(type));

  const stats: [string, string][] = [
    [t("online.hull"), `${Math.ceil(me.hp)} / ${me.maxHp}`],
    [t("online.shield"), String(me.maxShield ?? 0)],
    [t("online.cargo"), me.cargoMax ? `${used} / ${me.cargoMax}` : "—"],
  ];

  return (
    <div className="grid flex-1 gap-5 lg:grid-cols-[300px_1fr_330px]">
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
            disabled={prof.credits < info.ships[id]}
            title={t(`ship.${id}.role`)}
            onClick={() => onlineSend("buyShip", { id })}
          >
            <ShipPreview type={id} w={70} h={42} />
            <span className="flex-1 text-[15px] font-bold">
              {ships[id]?.label ?? id}
              <span className="block font-mono text-[13px] font-semibold text-gs-gold-bright">{money(info.ships[id])}</span>
            </span>
          </button>
        ))}
      </section>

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
        {info.repair > 0 && (
          <button className="gs-btn w-full" disabled={prof.credits < info.repair} onClick={() => onlineSend("repair")}>
            {t("online.repair")} · {money(info.repair)}
          </button>
        )}
        {info.recover > 0 && (
          <button
            className="gs-btn w-full border-gs-gold"
            disabled={prof.credits < info.recover}
            onClick={() => onlineSend("recover")}
          >
            {t("online.recover")} · {money(info.recover)}
          </button>
        )}
      </section>

      <div className="flex flex-col gap-5">
        <section className="gs-panel flex flex-col gap-2.5 p-4">
          <span className="gs-eyebrow text-gs-grey-3">{t("online.cargo")}</span>
          {cargo.length === 0 && <p className="m-0 text-[14px] text-gs-grey-3">{t("online.cargoEmpty")}</p>}
          {cargo.map(([item, n]) => (
            <div key={item} className="flex items-center gap-2.5 text-[15px]">
              <span
                className="h-3 w-3 rotate-45"
                style={{ background: (ORE_COLORS as Record<string, string>)[item] ?? "#b9bbbe" }}
                aria-hidden="true"
              />
              <span className="flex-1">
                {t(`ore.${item}`)}{" "}
                <span className="gs-hud-mono text-gs-grey-2">
                  {item === "crate" ? n : `${n} × ${market[zone]?.[item]?.price}`}
                </span>
              </span>
              {item !== "crate" && (
                <button className="gs-btn min-h-9 px-3 py-1.5 text-[14px]" aria-label={`${t("online.sellOne")} ${t(`ore.${item}`)}`} onClick={() => onlineSend("sell", { id: item })}>
                  {money(info.cargoValue[item] ?? 0)}
                </button>
              )}
            </div>
          ))}
          <button className="gs-btn gs-btn-primary mt-1" disabled={!sellable.length} onClick={() => onlineSend("sell")}>
            {sellable.length ? `${t("online.sell")} · ${money(cargoValue)}` : t("online.sell")}
          </button>
        </section>

        <section className="gs-panel flex flex-col gap-3 p-4">
          <span className="gs-eyebrow text-gs-grey-3">{t("online.upgrades")}</span>
          {slots.map(([id, u]) => {
            const level = mounted[id] ?? 0;
            const full = level >= u.max;
            return (
              <div key={id} className="flex items-center gap-3">
                <div className="flex-1">
                  <div className="text-[15px] font-bold">{t(`upgrade.${id}`)}</div>
                  <Pips level={level} max={u.max} note={`+${Math.round(u.step * 100)}%`} />
                </div>
                <button
                  className="gs-btn min-w-[104px] px-3 py-2 text-[14px]"
                  disabled={full || prof.credits < info.upgrades[id]}
                  onClick={() => onlineSend("upgrade", { id })}
                >
                  {full ? t("online.max") : money(info.upgrades[id])}
                </button>
              </div>
            );
          })}
        </section>

        {/* Módulos sacados de los restos: dos por nave, de tipos distintos */}
        <section className="gs-panel flex flex-col gap-2.5 p-4">
          <span className="gs-eyebrow text-gs-grey-3">{t("module.title")} ({fitted.length}/{info.modules.slots})</span>
          {prof.modules.length === 0 && <p className="m-0 text-[14px] text-gs-grey-3">{t("module.none")}</p>}
          {prof.modules.map((m) => {
            const on = m.ship === type && !m.lost;
            const blocked = !on && (fitted.length >= info.modules.slots || fitted.some((f) => f.kind === m.kind));
            return (
              <div key={m.id} className={`flex items-center gap-2.5 ${m.lost ? "opacity-45" : ""}`}>
                <div className="min-w-0 flex-1">
                  <div className="text-[15px] font-bold" style={{ color: TIER_COLORS[m.tier] }}>{t(`module.${m.kind}`)} {"★".repeat(m.tier)}</div>
                  <div className="text-[13px] text-gs-grey-3">
                    {t(`module.${m.kind}.desc`, { n: Math.round(info.modules.bonus[m.tier] * 100) })}
                    {m.lost ? ` · ${t("module.lost")}` : m.ship && !on ? ` · ${ships[m.ship]?.label}` : ""}
                  </div>
                </div>
                {!m.lost && (
                  <button className={`gs-btn min-h-9 px-3 py-1.5 text-[14px] ${on ? "border-gs-gold-bright" : ""}`} disabled={blocked} onClick={() => onlineSend("module", { id: m.id })}>
                    {t(on ? "module.remove" : "module.fit")}
                  </button>
                )}
                {!m.ship && (
                  <button className="gs-btn gs-btn-ghost min-h-9 px-2.5 py-1.5 text-[13px]" onClick={() => onlineSend("sellModule", { id: m.id })}>
                    {money(info.modules.sell[m.tier])}
                  </button>
                )}
              </div>
            );
          })}
        </section>
      </div>
    </div>
  );
}

export function Pips({ level, max, note }: { level: number; max: number; note?: string }) {
  return (
    <div className="mt-1 flex items-center gap-1.5" role="img" aria-label={`${level}/${max}`}>
      {Array.from({ length: max }, (_, i) => (
        <span key={i} className={`h-1.5 w-6 rounded-sm ${i < level ? "bg-gs-gold-bright" : "bg-gs-rule/15"}`} />
      ))}
      {note && <span className="ml-1 text-[13px] text-gs-grey-3">{note}</span>}
    </div>
  );
}
