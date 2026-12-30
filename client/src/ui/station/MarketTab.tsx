import { useI18n } from "../../hooks/useI18n";
import { ORE_COLORS } from "../../game/render/online";
import type { TabProps } from "./types";

// Precios de cada mercancía en todas las estaciones, su evolución reciente y dónde se saca.
export default function MarketTab({ market, zone, info, catalog, prof }: TabProps) {
  const { t } = useI18n();
  const stations = Object.keys(market);

  return (
    <div className="flex flex-1 flex-col gap-4">
      <p className="m-0 max-w-[75ch] text-[15px] leading-relaxed text-gs-grey-2">{t("market.desc")}</p>
      <div className="gs-panel overflow-x-auto p-2">
        <table className="w-full min-w-[760px] border-collapse text-left text-[15px]">
          <thead>
            <tr className="text-[14px] text-gs-grey-3">
              <th className="px-4 py-3 font-semibold">{t("market.item")}</th>
              <th className="px-4 py-3 font-semibold">{t("market.source")}</th>
              {stations.map((s) => (
                <th key={s} className={`px-4 py-3 font-semibold ${s === zone ? "text-gs-gold-bright" : ""}`}>
                  {t(`station.${s}`)}{s === zone && ` (${t("market.here")})`}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {Object.keys(catalog.ores).map((item) => {
              const best = Math.max(...stations.map((s) => market[s][item].price));
              const from = Object.keys(info.sources).filter((z) => info.sources[z].includes(item));
              return (
                <tr key={item} className="border-t border-gs-rule/10">
                  <td className="px-4 py-3">
                    <span className="flex items-center gap-2.5 font-bold">
                      <span className="h-3 w-3 rotate-45" style={{ background: ORE_COLORS[item as keyof typeof ORE_COLORS] }} aria-hidden="true" />
                      {t(`ore.${item}`)}
                      {!!prof.cargo[item] && <span className="text-[13px] font-normal text-gs-grey-3">{t("market.carrying", { n: prof.cargo[item] })}</span>}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-[14px] text-gs-grey-2">
                    {from.length ? from.map((z) => t(`zone.${z}`)).join(", ") : t("market.wrecks")}
                  </td>
                  {stations.map((s) => {
                    const q = market[s][item];
                    const diff = Math.round((q.price / catalog.ores[item].price - 1) * 100);
                    return (
                      <td key={s} className="px-4 py-3">
                        <span className="flex items-center gap-3">
                          <span className={`gs-hud-mono w-[72px] text-[17px] font-bold ${q.price === best ? "text-gs-gold-bright" : ""}`}>{q.price} cr</span>
                          <Spark points={[...(q.history ?? []), q.price]} />
                          <span className={`gs-hud-mono text-[13px] ${diff >= 0 ? "text-gs-green" : "text-[#ff8a84]"}`}>
                            {diff >= 0 ? "+" : ""}{diff}%
                          </span>
                          {q.hot && <span className="rounded bg-gs-gold-bright px-1.5 py-0.5 text-[13px] font-bold text-gs-void">{t("market.hot")}</span>}
                        </span>
                      </td>
                    );
                  })}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

// Evolución reciente: verde si ha subido, roja si ha bajado.
function Spark({ points }: { points: number[] }) {
  const up = points[points.length - 1] >= points[0];
  const w = 64, h = 22;
  const lo = Math.min(...points), span = Math.max(1, Math.max(...points) - lo);
  const step = w / Math.max(1, points.length - 1);
  return (
    <svg width={w} height={h} aria-hidden="true" className="flex-none">
      <polyline
        points={points.map((p, i) => `${i * step},${h - 2 - ((p - lo) / span) * (h - 4)}`).join(" ")}
        fill="none" stroke={up ? "#29cc7a" : "#ff8a84"} strokeWidth="1.75" strokeLinejoin="round"
      />
    </svg>
  );
}
