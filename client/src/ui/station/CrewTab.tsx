import { useI18n } from "../../hooks/useI18n";
import { onlineSend } from "../../game";
import { ShipPreview } from "../ds";
import type { TabProps } from "./types";

// Mi tripulación, si la nave tiene torretas, y las naves con plaza libre.
export default function CrewTab({ info, ships }: TabProps) {
  const { t } = useI18n();
  return (
    <div className="grid flex-1 content-start gap-5 lg:grid-cols-2">
      <section className="gs-panel flex flex-col gap-3 p-5">
        <h2 className="m-0 text-[17px] font-bold">{t("online.crew")}</h2>
        <p className="m-0 text-[14px] text-gs-grey-2">
          {info.seats > 0 ? t("online.crewSeats", { n: info.crew.length, total: info.seats }) : t("online.noSeats")}
        </p>
        {info.crew.map((c) => (
          <div key={c.id} className="flex items-center gap-3">
            <span className="flex-1 truncate text-[15px] font-bold">{c.name}</span>
            <button className="gs-btn gs-btn-danger px-3 py-2 text-[14px]" onClick={() => onlineSend("kick", { id: c.id })}>
              {t("online.kick")}
            </button>
          </div>
        ))}
      </section>

      <section className="gs-panel flex flex-col gap-3 p-5">
        <h2 className="m-0 text-[17px] font-bold">{t("online.boardTitle")}</h2>
        {info.boardable.length === 0 && <p className="m-0 text-[14px] text-gs-grey-3">{t("online.noBoardable")}</p>}
        {info.boardable.map((o) => (
          <div key={o.id} className="flex items-center gap-3">
            <ShipPreview type={o.shipType} w={70} h={42} />
            <div className="min-w-0 flex-1">
              <div className="truncate text-[15px] font-bold">{o.name}</div>
              <div className="text-[13px] text-gs-grey-3">
                {ships[o.shipType]?.label} · {t("online.freeSeats", { n: o.free })}
              </div>
            </div>
            <button className="gs-btn px-4 py-2 text-[14px]" onClick={() => onlineSend("board", { id: o.id })}>
              {t("online.board")}
            </button>
          </div>
        ))}
      </section>
    </div>
  );
}
