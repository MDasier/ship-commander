import { useI18n } from "../../hooks/useI18n";
import { onlineSend } from "../../game";
import { ShipPreview } from "../ds";
import { money, type TabProps } from "./types";

const ROLE_SHIPS: Record<string, string> = { tank: "gunship", dps: "fighter", healer: "medic" };
const ROLE_COLORS: Record<string, string> = { tank: "#66bcff", dps: "#ff6a64", healer: "#29cc7a" };

// Con quién se vuela: compañeros contratados, grupo de pilotos y tripulación de la nave.
export default function CrewTab({ prof, info, ships }: TabProps) {
  const { t } = useI18n();
  const full = info.wings.length >= info.hire.max;

  return (
    <div className="flex flex-1 flex-col gap-5">
      <section className="gs-panel flex flex-col gap-4 p-5">
        <div>
          <h2 className="m-0 text-[17px] font-bold">{t("wing.title")} ({info.wings.length}/{info.hire.max})</h2>
          <p className="m-0 mt-1 text-[14px] text-gs-grey-2">{t("wing.desc")}</p>
        </div>
        <div className="grid gap-4 md:grid-cols-3">
          {info.hire.roles.map((role) => {
            const mine = info.wings.filter((w) => w.role === role);
            return (
              <div key={role} className="flex flex-col gap-2.5 rounded-gs bg-black/25 p-4" style={{ borderTop: `3px solid ${ROLE_COLORS[role]}` }}>
                <div className="flex items-center gap-3">
                  <ShipPreview type={ROLE_SHIPS[role]} w={78} h={48} />
                  <div>
                    <div className="text-[16px] font-bold" style={{ color: ROLE_COLORS[role] }}>{t(`role.${role}`)}</div>
                    <div className="text-[13px] text-gs-grey-3">{ships[ROLE_SHIPS[role]]?.label}</div>
                  </div>
                </div>
                <p className="m-0 flex-1 text-[14px] text-gs-grey-2">{t(`role.${role}.desc`)}</p>
                {mine.map((w) => (
                  <button key={w.id} className="gs-btn gs-btn-ghost min-h-9 py-2 text-[14px]" onClick={() => onlineSend("dismiss", { id: w.id })}>
                    {t("wing.dismiss", { name: w.name })}
                  </button>
                ))}
                <button
                  className="gs-btn py-2 text-[14px]"
                  disabled={full || prof.credits < info.hire.price}
                  onClick={() => onlineSend("hire", { id: role })}
                >
                  {t("wing.hire")} · {money(info.hire.price)}
                </button>
              </div>
            );
          })}
        </div>
      </section>

      <div className="grid content-start gap-5 lg:grid-cols-2">
        <section className="gs-panel flex flex-col gap-3 p-5">
          <h2 className="m-0 text-[17px] font-bold">{t("group.title")}</h2>
          <p className="m-0 text-[14px] text-gs-grey-2">{t("group.desc")}</p>
          {info.invite && (
            <div className="flex items-center gap-3 rounded-gs border border-gs-gold-bright/50 p-3">
              <span className="flex-1 text-[15px]">{t("group.invited", { name: info.invite })}</span>
              <button className="gs-btn gs-btn-primary px-4 py-2 text-[14px]" onClick={() => onlineSend("groupAccept")}>{t("mission.accept")}</button>
            </div>
          )}
          {info.group.map((m) => (
            <div key={m.id} className="text-[15px] font-bold text-gs-green">{m.name}</div>
          ))}
          {info.group.length > 0 && (
            <button className="gs-btn gs-btn-ghost self-start px-3 py-2 text-[14px]" onClick={() => onlineSend("groupLeave")}>{t("group.leave")}</button>
          )}
          {info.pilots.map((o) => (
            <div key={o.id} className="flex items-center gap-3">
              <span className="min-w-0 flex-1 truncate text-[15px]">{o.name} <span className="text-gs-grey-3">· {t("pilot.level", { n: o.level })}</span></span>
              <button className="gs-btn px-3 py-2 text-[14px]" onClick={() => onlineSend("groupInvite", { id: o.id })}>{t("group.invite")}</button>
            </div>
          ))}
          {info.pilots.length === 0 && info.group.length === 0 && <p className="m-0 text-[14px] text-gs-grey-3">{t("group.nobody")}</p>}
        </section>

        <section className="gs-panel flex flex-col gap-3 p-5">
          <h2 className="m-0 text-[17px] font-bold">{t("online.crew")}</h2>
          <p className="m-0 text-[14px] text-gs-grey-2">
            {info.seats > 0 ? t("online.crewSeats", { n: info.crew.length, total: info.seats }) : t("online.noSeats")}
          </p>
          {info.crew.map((c) => (
            <div key={c.id} className="flex items-center gap-3">
              <span className="flex-1 truncate text-[15px] font-bold">{c.name}</span>
              <button className="gs-btn gs-btn-danger px-3 py-2 text-[14px]" onClick={() => onlineSend("kick", { id: c.id })}>{t("online.kick")}</button>
            </div>
          ))}
          {info.boardable.length === 0 && <p className="m-0 text-[14px] text-gs-grey-3">{t("online.noBoardable")}</p>}
          {info.boardable.map((o) => (
            <div key={o.id} className="flex items-center gap-3">
              <ShipPreview type={o.shipType} w={70} h={42} />
              <div className="min-w-0 flex-1">
                <div className="truncate text-[15px] font-bold">{o.name}</div>
                <div className="text-[13px] text-gs-grey-3">{ships[o.shipType]?.label} · {t("online.freeSeats", { n: o.free })}</div>
              </div>
              <button className="gs-btn px-4 py-2 text-[14px]" onClick={() => onlineSend("board", { id: o.id })}>{t("online.board")}</button>
            </div>
          ))}
        </section>
      </div>
    </div>
  );
}
