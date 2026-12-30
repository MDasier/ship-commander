import { useI18n } from "../../hooks/useI18n";
import { onlineSend } from "../../game";
import { ORE_COLORS } from "../../game/render/online";
import { money, type TabProps } from "./types";

const color = (item: string) => (ORE_COLORS as Record<string, string>)[item];

// Encargos en marcha y, para cada mineral de la bodega, qué da cada método.
export default function RefineryTab({ prof, info, market, zone }: TabProps) {
  const { t } = useI18n();
  const { jobs, max, quotes } = info.refinery;
  const time = (s: number) => t("refinery.time", { m: Math.floor(s / 60), s: s % 60 });
  const best = (item: string) => Math.max(...Object.values(market).map((m) => m[item]?.price ?? 0));

  return (
    <div className="flex flex-1 flex-col gap-6">
      <p className="m-0 max-w-[75ch] text-[15px] leading-relaxed text-gs-grey-2">{t("refinery.desc")}</p>

      <section className="flex flex-col gap-3">
        <h2 className="m-0 text-[17px] font-bold">{t("refinery.jobs")} ({jobs.length}/{max})</h2>
        {jobs.length === 0 && <p className="m-0 text-[14px] text-gs-grey-3">{t("refinery.none")}</p>}
        <div className="grid gap-3 md:grid-cols-3">
          {jobs.map((j) => (
            <div key={j.id} className="gs-panel flex flex-col gap-2.5 p-4">
              <div className="flex items-center gap-2.5 text-[16px] font-bold">
                <span className="h-3 w-3 rotate-45" style={{ background: color(j.item) }} aria-hidden="true" />
                {j.n} × {t(`ore.${j.item}`)}
              </div>
              <div className="h-2 rounded-sm bg-gs-rule/15">
                <div className="h-full rounded-sm bg-gs-gold-bright" style={{ width: `${100 - (j.left / Math.max(1, j.total)) * 100}%` }} />
              </div>
              <div className="flex items-center gap-3 text-[14px] text-gs-grey-2">
                <span className="flex-1">
                  {j.left ? time(j.left) : t("refinery.done")} {j.zone !== zone && t("refinery.at", { station: t(`station.${j.zone}`) })}
                </span>
                {j.zone === zone && (
                  <button className="gs-btn px-4 py-2 text-[14px]" disabled={j.left > 0} onClick={() => onlineSend("collect", { id: j.id })}>
                    {t("refinery.collect")}
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      </section>

      {Object.keys(quotes).length === 0 && <p className="m-0 text-[15px] text-gs-grey-3">{t("refinery.empty")}</p>}
      {Object.entries(quotes).map(([item, methods]) => (
        <section key={item} className="gs-panel flex flex-col gap-4 p-5">
          <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
            <h2 className="m-0 flex items-center gap-2.5 text-[18px] font-extrabold">
              <span className="h-3 w-3 rotate-45" style={{ background: color(item) }} aria-hidden="true" />
              {prof.cargo[item]} × {t(`ore.${item}`)}
            </h2>
            <span className="text-[14px] text-gs-grey-3">{t("refinery.now", { n: (info.cargoValue[item] ?? 0).toLocaleString() })}</span>
          </div>
          <div className="grid gap-3 md:grid-cols-3">
            {Object.entries(methods).map(([m, q]) => (
              <div key={m} className="flex flex-col gap-1.5 rounded-gs bg-black/25 p-4">
                <span className="text-[16px] font-bold">{t(`method.${m}`)}</span>
                <span className="text-[14px] text-gs-grey-2">{t("refinery.gives", { n: q.out })} · {time(q.seconds)}</span>
                {/* En rojo si, descontada la tarifa, daría menos que venderlo tal cual */}
                <span className={`text-[14px] ${q.out * best(`${item}_r`) - q.fee > (info.cargoValue[item] ?? 0) ? "text-gs-green" : "text-[#ff8a84]"}`}>
                  {t("refinery.worth", { n: (q.out * best(`${item}_r`)).toLocaleString() })}
                </span>
                <button
                  className="gs-btn mt-2 py-2 text-[14px]"
                  disabled={prof.credits < q.fee || jobs.length >= max}
                  onClick={() => onlineSend("refine", { id: item, method: m })}
                >
                  {t("refinery.start")} · {money(q.fee)}
                </button>
              </div>
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}
