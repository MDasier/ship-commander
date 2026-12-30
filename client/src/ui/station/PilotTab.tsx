import { useI18n } from "../../hooks/useI18n";
import { onlineSend } from "../../game";
import { Pips } from "./HangarTab";
import { money, type TabProps } from "./types";

const TREE_COLORS: Record<string, string> = { bulwark: "#66bcff", striker: "#ff6a64", support: "#29cc7a", prospector: "#ffc619" };

// Nivel del piloto y talentos. Los talentos valen en cualquier nave.
export default function PilotTab({ prof, info, catalog }: TabProps) {
  const { t } = useI18n();
  const need = catalog.xpToNext[prof.level];
  const maxed = prof.level >= catalog.maxLevel;
  const trees = [...new Set(Object.values(catalog.talents).map((x) => x.tree))];

  return (
    <div className="flex flex-1 flex-col gap-5">
      <section className="gs-panel flex flex-wrap items-center gap-6 p-5">
        <span className="font-display text-[34px] font-black leading-none text-gs-gold-bright">{t("pilot.level", { n: prof.level })}</span>
        <div className="min-w-[220px] flex-1">
          <div className="h-2.5 rounded-sm bg-gs-rule/15">
            <div className="h-full rounded-sm bg-gs-gold-bright" style={{ width: `${maxed ? 100 : (prof.xp / need) * 100}%` }} />
          </div>
          <span className="mt-1.5 block text-[13px] text-gs-grey-3">
            {maxed ? t("online.max") : t("pilot.xp", { n: prof.xp, total: need })}
          </span>
        </div>
        <span className={`text-[17px] font-bold ${info.points ? "text-gs-gold-bright" : "text-gs-grey-3"}`}>
          {t("pilot.points", { n: info.points })}
        </span>
        <button
          className="gs-btn gs-btn-ghost"
          disabled={!Object.keys(prof.talents).length || prof.credits < info.respec}
          onClick={() => onlineSend("respec")}
        >
          {t("pilot.respec")} · {money(info.respec)}
        </button>
      </section>

      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
        {trees.map((tree) => {
          const list = Object.entries(catalog.talents).filter(([, x]) => x.tree === tree);
          const spent = list.reduce((s, [id]) => s + (prof.talents[id] ?? 0), 0);
          return (
            <section key={tree} className="gs-panel flex flex-col gap-2.5 p-4" style={{ borderTop: `3px solid ${TREE_COLORS[tree]}` }}>
              <h2 className="m-0 font-display text-[19px] font-extrabold" style={{ color: TREE_COLORS[tree] }}>{t(`tree.${tree}`)}</h2>
              <p className="m-0 text-[13px] text-gs-grey-3">{t(`tree.${tree}.desc`)}</p>
              {list.map(([id, x]) => {
                const level = prof.talents[id] ?? 0;
                const locked = spent < x.gate;
                return (
                  <button
                    key={id}
                    className={`gs-seg text-left ${level > 0 ? "is-active" : ""}`}
                    disabled={locked || level >= x.max || info.points <= 0}
                    onClick={() => onlineSend("talent", { id })}
                  >
                    <span className="block text-[15px] font-bold">{t(`talent.${id}`)}</span>
                    <span className="mt-0.5 block text-[13px] font-normal leading-snug text-gs-grey-2">
                      {locked ? t("pilot.gate", { n: x.gate }) : t(`talent.${id}.desc`, { n: +(x.step * 100).toFixed(1) })}
                    </span>
                    <Pips level={level} max={x.max} />
                  </button>
                );
              })}
            </section>
          );
        })}
      </div>

      <section className="gs-panel flex flex-col gap-3 p-5">
        <h2 className="m-0 text-[17px] font-bold">{t("log.title")} ({prof.logs.length}/{info.logs})</h2>
        <p className="m-0 text-[14px] text-gs-grey-3">{t("log.desc")}</p>
        {prof.logs.map((n) => (
          <div key={n}>
            <h3 className="m-0 text-[15px] font-bold text-gs-gold-bright">{t(`log.${n}`)}</h3>
            <p className="m-0 mt-0.5 max-w-[75ch] text-[14px] leading-relaxed text-gs-grey-2">{t(`log.${n}.sub`)}</p>
          </div>
        ))}
      </section>
    </div>
  );
}
