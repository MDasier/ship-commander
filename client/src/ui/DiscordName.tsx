import { useEffect, useState } from "react";
import { useI18n } from "../hooks/useI18n";

// Elegir como TAG el nombre de Discord: el general o el apodo en un servidor. Se abre al
// volver de dar permiso en Discord.

type Names = { own: string; guilds: { id: string; name: string }[] };
const OWN = "own";

export default function DiscordName({ onPick, onClose }: { onPick: (name: string) => void; onClose: () => void }) {
  const { t } = useI18n();
  const [names, setNames] = useState<Names | null>(null);
  const [guild, setGuild] = useState(OWN);
  const [nick, setNick] = useState<string | null | undefined>(undefined);   // undefined = cargando
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let on = true;
    getJson("/auth/names").then((n) => on && setNames(n), () => on && setFailed(true));
    return () => { on = false; };
  }, []);

  useEffect(() => {
    if (guild === OWN) return;
    let on = true;
    getJson(`/auth/names/${guild}`).then((r) => on && setNick(r.nick), () => on && setFailed(true));
    return () => { on = false; };
  }, [guild]);

  const choose = (id: string) => { setFailed(false); setNick(undefined); setGuild(id); };
  const finish = (name?: string) => {
    void fetch("/auth/names", { method: "POST" }).catch(() => {});
    if (name) onPick(name);
    onClose();
  };

  // Sin apodo en ese servidor, Discord muestra el nombre general
  const result = !names || (guild !== OWN && nick === undefined) ? "" : (guild !== OWN && nick) || names.own;

  return (
    <div className="gs-panel mt-3 flex flex-col gap-3 px-5 py-4">
      <label className="flex flex-col gap-2 text-[15px]">
        {t("discordName.from")}
        <select className="gs-input" value={guild} disabled={!names} onChange={(e) => choose(e.target.value)}>
          <option className="bg-gs-void" value={OWN}>{t("discordName.own")}</option>
          {names?.guilds.map((g) => <option className="bg-gs-void" key={g.id} value={g.id}>{g.name}</option>)}
        </select>
      </label>
      <p className="m-0 min-h-[22px] text-[15px] text-gs-grey-2" aria-live="polite">
        {failed ? <span className="text-[#ff8a84]">{t("discordName.failed")}</span>
          : result ? <>{t("discordName.result")} <strong className="text-white">{result}</strong>{guild !== OWN && !nick && ` · ${t("discordName.noNick")}`}</>
          : names && (guild === OWN || nick !== undefined) ? t("discordName.unusable")
          : t("discordName.loading")}
      </p>
      <div className="flex flex-wrap gap-3">
        <button className="gs-btn gs-btn-primary px-4 py-2 text-[14px]" disabled={!result || failed} onClick={() => finish(result)}>{t("discordName.use")}</button>
        <button className="gs-btn gs-btn-ghost px-4 py-2 text-[14px]" onClick={() => finish()}>{t("discordName.cancel")}</button>
      </div>
    </div>
  );
}

async function getJson(url: string) {
  const r = await fetch(url);
  if (!r.ok) throw new Error(String(r.status));
  return r.json();
}
