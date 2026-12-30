import { useEffect, useState } from "react";
import { useI18n } from "../hooks/useI18n";
import { getAccount } from "../game";
import DiscordName from "./DiscordName";

// Acceso con Discord o Google. Si el servidor no los tiene configurados no se muestra nada
// y se juega como invitado, igual que siempre.

type Account = { login: string[]; account: string | null; result: string | null; names: string | null };
const NAMES: Record<string, string> = { discord: "Discord", google: "Google" };

export default function AccountBar({ onName }: { onName: (name: string) => void }) {
  const { t } = useI18n();
  const [state, setState] = useState<Account>(() => getAccount());
  const [confirming, setConfirming] = useState(false);
  const [failed, setFailed] = useState(false);
  const [naming, setNaming] = useState(() => getAccount().names === "ok");

  useEffect(() => {
    const sync = () => setState({ ...getAccount() });
    window.addEventListener("ships-init", sync);
    return () => window.removeEventListener("ships-init", sync);
  }, []);

  // Al salir o borrar se recarga: la identidad va ligada a la conexión con el servidor
  const post = async (action: "logout" | "delete") => {
    setFailed(false);
    try {
      const r = await fetch(`/auth/${action}`, { method: "POST" });
      if (!r.ok) throw new Error();
      location.replace("/");
    } catch {
      setFailed(true);
    }
  };

  if (!state.login.length) return null;

  return (
    <section className="w-full max-w-[560px]" aria-label={t("account.title")}>
      {state.account ? (
        <div className="gs-panel flex flex-wrap items-center gap-3 px-5 py-4">
          <Logo name={state.account} />
          <span className="min-w-[180px] flex-1 text-[15px]">
            {t("account.signedIn", { name: NAMES[state.account] })}
            <span className="block text-[13px] text-gs-grey-3">{t("account.saved")}</span>
          </span>
          {confirming ? (
            <>
              <span className="w-full text-[14px] text-[#ff8a84]">{t("account.deleteConfirm")}</span>
              <button className="gs-btn gs-btn-ghost px-4 py-2 text-[14px]" onClick={() => setConfirming(false)}>{t("account.keep")}</button>
              <button className="gs-btn gs-btn-danger px-4 py-2 text-[14px]" onClick={() => void post("delete")}>{t("account.delete")}</button>
            </>
          ) : (
            <>
              <button className="gs-btn px-4 py-2 text-[14px]" onClick={() => void post("logout")}>{t("account.signOut")}</button>
              <button className="gs-btn gs-btn-ghost px-3 py-2 text-[13px]" onClick={() => setConfirming(true)}>{t("account.delete")}</button>
            </>
          )}
        </div>
      ) : (
        <div className="flex flex-col gap-3">
          <p className="m-0 text-[14px] leading-relaxed text-gs-grey-2">{t("account.why")}</p>
          <div className="grid gap-3 sm:grid-cols-2">
            {state.login.map((name) => (
              <a
                key={name}
                href={`/auth/${name}`}
                className={`flex min-h-12 items-center justify-center gap-3 rounded-gs border px-4 py-3 text-[15px] font-bold no-underline transition-all duration-200 ease-gs ${
                  name === "discord" ? "border-transparent bg-gs-discord text-white hover:brightness-110" : "border-transparent bg-white text-[#1f1f1f] hover:brightness-95"
                }`}
              >
                <Logo name={name} />
                {t("account.signIn", { name: NAMES[name] })}
              </a>
            ))}
          </div>
        </div>
      )}
      {state.account === "discord" && (naming
        ? <DiscordName onPick={onName} onClose={() => setNaming(false)} />
        : (
          <p className="m-0 mt-3 text-[14px] leading-relaxed text-gs-grey-2">
            <a className="font-bold text-gs-gold-bright" href="/auth/discord/names">{t("discordName.open")}</a>
            {" · "}{t("discordName.why")}
          </p>
        ))}
      {(failed || state.result === "error" || state.names === "error") && <p role="alert" className="m-0 mt-2 text-[14px] text-[#ff8a84]">{t("account.failed")}</p>}
    </section>
  );
}

function Logo({ name }: { name: string }) {
  if (name === "discord") {
    return (
      <svg viewBox="0 0 24 24" width="22" height="22" fill="currentColor" aria-hidden="true">
        <path d="M20.3 4.4A19.8 19.8 0 0 0 15.4 2.9l-.6 1.3a18.3 18.3 0 0 0-5.5 0L8.6 2.9a19.7 19.7 0 0 0-4.9 1.5C.5 9 -.3 13.6.1 18.1a19.9 19.9 0 0 0 6 3l1.3-2.1a13 13 0 0 1-2-1l.5-.4a14.2 14.2 0 0 0 12.2 0l.5.4a12.3 12.3 0 0 1-2 1l1.3 2.1a19.8 19.8 0 0 0 6-3c.5-5.2-.8-9.7-3.6-13.7zM8 15.3c-1.2 0-2.2-1.1-2.2-2.4s1-2.4 2.2-2.4 2.2 1.1 2.2 2.4-1 2.4-2.2 2.4zm8 0c-1.2 0-2.2-1.1-2.2-2.4s1-2.4 2.2-2.4 2.2 1.1 2.2 2.4-1 2.4-2.2 2.4z" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 48 48" width="22" height="22" aria-hidden="true">
      <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
      <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
      <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
      <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
    </svg>
  );
}
