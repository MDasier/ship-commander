import { useEffect, useState } from "react";
import { useI18n } from "../hooks/useI18n";
import { getAccount, getAllShips, getMe, getOnline, onlineSend, roomLeave } from "../game";
import { ShipPreview } from "./ds";
import CrewTab from "./station/CrewTab";
import HangarTab from "./station/HangarTab";
import MarketTab from "./station/MarketTab";
import MissionsTab from "./station/MissionsTab";
import PilotTab from "./station/PilotTab";
import RefineryTab from "./station/RefineryTab";
import { money, type Catalog, type OnlineShip, type Pilot } from "./station/types";

// Interfaz de la estación en el modo Online: se muestra mientras la nave está atracada.
// Todo lo decide el servidor; aquí solo se envía la acción y se refleja lo que vuelve.

const TABS = { hangar: HangarTab, missions: MissionsTab, market: MarketTab, refinery: RefineryTab, pilot: PilotTab, crew: CrewTab };
type TabId = keyof typeof TABS;

export default function Station() {
  const { t } = useI18n();
  const [me, setMe] = useState<Pilot | undefined>(() => getMe());
  const [tab, setTab] = useState<TabId>("hangar");
  const online = getOnline();
  const ships = getAllShips() as Record<string, OnlineShip> | null;

  // El estado llega 30 veces/s; el panel se refresca a un ritmo legible.
  useEffect(() => {
    const id = setInterval(() => setMe(getMe()), 150);
    return () => clearInterval(id);
  }, []);

  if (!me?.online || !me.station || !me.market || !online || !ships) return null;
  const info = me.station;

  // A bordo de la nave de otro: solo queda esperar a que despegue, o bajarse
  if (info.pilot) {
    return (
      <div className="fixed inset-0 z-[350] flex animate-gs-fade items-center justify-center bg-gs-void/96 px-6 font-body text-white">
        <section className="gs-panel flex w-full max-w-[520px] flex-col items-center gap-5 p-8 text-center">
          <h1 className="m-0 font-display text-[28px] font-black">{t("online.aboard", { name: info.pilot.name })}</h1>
          <ShipPreview type={info.pilot.shipType} w={340} h={200} />
          <p className="m-0 text-[15px] text-gs-grey-2">{t("online.aboardSub")}</p>
          <button className="gs-btn w-full" onClick={() => onlineSend("leaveCrew")}>{t("online.leaveCrew")}</button>
        </section>
      </div>
    );
  }

  const Body = TABS[tab];
  // Avisos junto a la pestaña: misiones por cobrar y puntos de talento sin gastar
  const badges: Partial<Record<TabId, number>> = {
    missions: info.missions.filter((m) => m.claimable).length,
    refinery: info.refinery.jobs.filter((j) => j.left === 0 && j.zone === online.zone.id).length,
    pilot: info.points,
    crew: info.invite ? 1 : 0,
  };

  return (
    <div className="gs-scroll fixed inset-0 z-[350] animate-gs-fade overflow-y-auto bg-gs-void/96 font-body text-white">
      <div className="mx-auto flex min-h-full max-w-[1240px] flex-col gap-5 px-6 pt-7">
        <header className="flex flex-wrap items-end justify-between gap-4">
          <h1 className="m-0 font-display text-[34px] font-black leading-tight">{t(`station.${online.zone.id}`)}</h1>
          <span className="gs-hud-mono text-[26px] font-bold text-gs-gold-bright">{money(me.online.credits)}</span>
          {/* Con acceso disponible, avisar a quien juega sin cuenta de que no se guarda */}
          {getAccount().login.length > 0 && !getAccount().account && <p className="m-0 w-full text-[14px] text-gs-grey-2">{t("account.guest")}</p>}
        </header>

        <nav className="flex flex-wrap gap-2 border-b border-gs-rule/15" aria-label={t(`station.${online.zone.id}`)}>
          {(Object.keys(TABS) as TabId[]).map((id) => (
            <button
              key={id}
              aria-current={tab === id ? "page" : undefined}
              onClick={() => setTab(id)}
              className={`-mb-px cursor-pointer border-0 border-b-[3px] bg-transparent px-5 py-3 font-display text-[17px] font-extrabold transition-colors duration-200 ${
                tab === id ? "border-gs-gold-bright text-gs-gold-bright" : "border-transparent text-gs-grey-2 hover:text-white"
              }`}
            >
              {t(`tab.${id}`)}
              {!!badges[id] && (
                <span className="ml-2 rounded-full bg-gs-gold-bright px-2 py-0.5 text-[13px] font-black text-gs-void">{badges[id]}</span>
              )}
            </button>
          ))}
        </nav>

        <Body me={me} prof={me.online} info={info} catalog={online.catalog as Catalog} ships={ships} market={me.market} zone={online.zone.id} />

        <footer className="sticky bottom-0 -mx-2 flex flex-wrap gap-3 bg-gs-void px-2 py-4">
          <button className="gs-btn gs-btn-ghost" onClick={() => roomLeave()}>{t("online.exit")}</button>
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
