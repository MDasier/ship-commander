import { useI18n } from "../../hooks/useI18n";
import { onlineSend } from "../../game";
import { chapterText, chapterTitle, missionDesc, missionStatus, missionTitle, type Mission } from "../../game/missions";
import { money, rankOf, type TabProps } from "./types";

const FACTION_COLORS: Record<string, string> = { deepcore: "#e08a4a", watch: "#66bcff", drifters: "#b48cff" };

const CONTACT_FACTION: Record<string, string> = { mara: "deepcore", renn: "watch", wick: "drifters" };

// Retrato sencillo del personaje: silueta sobre el color de su facción.
function Portrait({ contact }: { contact: string }) {
  const color = FACTION_COLORS[CONTACT_FACTION[contact]];
  return (
    <svg viewBox="0 0 80 80" width={92} height={92} className="flex-none rounded-gs" aria-hidden="true" style={{ background: `${color}26` }}>
      <circle cx="40" cy="31" r="14" fill={color} />
      <path d="M12 80c2-22 13-32 28-32s26 10 28 32z" fill={color} />
      {contact === "mara" && <path d="M23 27a17 17 0 0 1 34 0h5v4H18v-4z" fill="#ffc619" />}
      {contact === "renn" && <path d="M24 25l16-9 16 9-3 5H27z M40 56l3 6 6 1-4.5 4.5 1 6.5-5.5-3-5.5 3 1-6.5-4.5-4.5 6-1z" fill="#171227" />}
      {contact === "wick" && <path d="M26 28h28v7c0 2-5 4-8 1l-6-3-6 3c-3 3-8 1-8-1z" fill="#171227" />}
    </svg>
  );
}

// Tablón: encargos en curso arriba y ofertas de cada facción debajo.
export default function MissionsTab({ prof, info, catalog }: TabProps) {
  const { t, lang } = useI18n();
  const state = Object.fromEntries(info.missions.map((m) => [m.id, m]));
  const offers = prof.board?.offers ?? [];

  const chapter = info.story.next;
  const inStory = prof.missions.find((m) => m.story != null);

  const card = (m: Mission, active: boolean) => {
    const s = state[m.id];
    return (
      <article key={m.id} className="gs-panel flex flex-col gap-3 p-5" style={{ borderTop: `3px solid ${FACTION_COLORS[m.faction]}` }}>
        <div className="flex items-center justify-between gap-3 text-[13px]">
          <span className="font-bold" style={{ color: FACTION_COLORS[m.faction] }}>{t(`faction.${m.faction}`)}</span>
          <span className="text-gs-gold-bright" aria-label={t("mission.difficulty", { n: m.tier })}>
            {"◆".repeat(m.tier)}<span className="text-gs-rule/20">{"◆".repeat(3 - m.tier)}</span>
          </span>
        </div>
        <h3 className="m-0 font-display text-[19px] font-extrabold leading-snug">{missionTitle(m, lang)}</h3>
        <p className="m-0 flex-1 text-[14px] leading-relaxed text-gs-grey-2">{missionDesc(m, lang)}</p>
        <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
          <span className="gs-hud-mono text-[18px] font-bold text-gs-gold-bright">{money(m.credits)}</span>
          <span className="text-[13px] text-gs-grey-3">{t("mission.rewards", { rep: m.rep, xp: m.xp })}</span>
        </div>
        {active ? (
          <div className="flex items-center gap-3">
            <span className="gs-hud-mono flex-1 text-[14px]">{missionStatus(m, s?.have ?? 0)}</span>
            <button className="gs-btn gs-btn-ghost px-3 py-2 text-[14px]" onClick={() => onlineSend("missionDrop", { id: m.id })}>
              {t("mission.drop")}
            </button>
            <button
              className="gs-btn gs-btn-primary px-4 py-2 text-[14px]"
              disabled={!s?.claimable}
              onClick={() => onlineSend("missionClaim", { id: m.id })}
            >
              {t("mission.claim")}
            </button>
          </div>
        ) : (
          <button className="gs-btn" onClick={() => onlineSend("missionAccept", { id: m.id })}>{t("mission.accept")}</button>
        )}
      </article>
    );
  };

  return (
    <div className="flex flex-1 flex-col gap-6">
      <div className="grid gap-3 md:grid-cols-3">
        {Object.keys(catalog.factions).map((f) => {
          const rep = prof.rep[f] ?? 0;
          const r = rankOf(catalog.ranks, rep);
          const next = catalog.ranks[r + 1];
          const from = catalog.ranks[r];
          return (
            <div key={f} className="gs-panel p-4">
              <div className="flex items-baseline justify-between gap-2">
                <span className="text-[15px] font-bold" style={{ color: FACTION_COLORS[f] }}>{t(`faction.${f}`)}</span>
                <span className="text-[13px] text-gs-grey-2">{t(`rank.${r}`)}</span>
              </div>
              <div className="mt-2 h-1.5 rounded-sm bg-gs-rule/15">
                <div
                  className="h-full rounded-sm"
                  style={{ width: `${next ? ((rep - from) / (next - from)) * 100 : 100}%`, background: FACTION_COLORS[f] }}
                />
              </div>
              <p className="m-0 mt-2 text-[13px] text-gs-grey-3">
                {r === 0 && `${t("mission.nextRank")}: `}
                {t(`faction.${f}.perk`, { n: Math.round(Math.max(1, r) * catalog.factions[f].perk * 100) })}
              </p>
            </div>
          );
        })}
      </div>

      {/* Historia principal */}
      <section className="gs-panel flex flex-wrap items-center gap-5 border-gs-gold-bright/40 p-5">
        {chapter && <Portrait contact={chapter.contact} />}
        <div className="min-w-[260px] flex-1">
          <h2 className="m-0 font-display text-[21px] font-extrabold text-gs-gold-bright">
            {chapter ? chapterTitle(chapter.mission, lang) : inStory ? chapterTitle(inStory, lang) : t("story.end.title")}
          </h2>
          <p className="m-0 mt-1.5 max-w-[70ch] text-[15px] leading-relaxed text-gs-rule">
            {chapter ? chapterText(chapter.mission, lang) : inStory ? chapterText(inStory, lang) : t("story.end.text")}
          </p>
          {chapter && (
            <p className="m-0 mt-2 text-[14px] text-gs-grey-2">
              <strong className="text-white">{t(`contact.${chapter.contact}`)}</strong> · {missionTitle(chapter.mission, lang)} · {money(chapter.mission.credits)}
            </p>
          )}
        </div>
        {chapter && (
          <button className="gs-btn gs-btn-primary" onClick={() => onlineSend("missionAccept", { id: chapter.mission.id })}>
            {t("mission.accept")}
          </button>
        )}
      </section>

      {prof.missions.length > 0 && (
        <section className="flex flex-col gap-3">
          <h2 className="m-0 text-[16px] font-bold">{t("mission.active")} ({prof.missions.length}/3)</h2>
          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">{prof.missions.map((m) => card(m, true))}</div>
        </section>
      )}
      <section className="flex flex-col gap-3">
        <h2 className="m-0 text-[16px] font-bold">{t("mission.offers")}</h2>
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">{offers.map((m) => card(m, false))}</div>
      </section>
      <section className="gs-panel flex flex-col gap-2 p-5">
        <h2 className="m-0 text-[16px] font-bold">{t("law.board")}</h2>
        <p className="m-0 text-[14px] text-gs-grey-3">{t("law.boardDesc")}</p>
        {info.wanted.map((w) => (
          <div key={w.id} className="flex items-center gap-3 text-[15px]">
            <span className="flex-1 font-bold text-[#ff8a84]">{w.name}</span>
            <span className="text-gs-grey-2">{t(`zone.${w.zone}`)}</span>
            <span className="gs-hud-mono font-bold text-gs-gold-bright">{money(w.n)}</span>
          </div>
        ))}
      </section>
    </div>
  );
}
