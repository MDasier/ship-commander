// ── Entrada del jugador: teclado + ratón ──────────────────────────────
// Estado de teclas pulsadas + registro de todos los listeners de input.
//
// Los handlers están fuertemente acoplados a funciones de game.ts (disparo,
// rayo, objetivo, autodestrucción, mobiglass…). En vez de importarlas (lo que
// crearía un ciclo con el monolito @ts-nocheck), game.ts las inyecta vía
// `installInput(deps)`. Los SFX y constantes sí se importan directamente.
//
// `keys` se exporta porque también lo lee el render loop (thrust → partículas)
// y el envío de input. `bindings` y `sdState` viven en game.ts y se mutan allí,
// así que se leen a través de getters en `deps` (siempre el valor vigente).

import { S } from "./state";
import { ws } from "./net";
import { PING_COOLDOWN_MS, CFG_RESPAWN_DELAY } from "./constants";
import { lockNearestAim } from "./render/sensors";
import { shipOnScreen } from "./render/flight";
import { hasTool, nextSection, nudgePower, toggleTool } from "./actions";
import {
  initAudio, playMissileSound, playAlertSound,
  playPingSound, playBeamReadySound, playAbilityReadySound,
} from "../sounds.js";

// Estado de teclas pulsadas (lectura compartida con el render loop).
export const keys: Record<string, boolean> = {};

// Suelta todas las teclas a la vez (evita inputs "atascados" al perder el foco,
// alt-tab, abrir el chat o un panel). El movimiento se lee de este estado.
export function clearKeys() {
  for (const k in keys) keys[k] = false;
}

// Dependencias inyectadas desde game.ts (funciones/estado del monolito).
interface InputDeps {
  canvas: HTMLCanvasElement;
  getBindings: () => Record<string, string | null>;
  getSdState: () => string | null;
  getMe: () => any;
  isCapitalPilot: () => boolean;
  fireWeapon: () => void;
  stopAutoFire: () => void;
  startBeamCharge: () => void;
  releaseBeamCharge: (cancel?: boolean) => void;
  cycleTargetByRadar: () => void;
  cycleSpectator: () => void;
  triggerPingEffect: (x: number, y: number) => void;
  openChat: () => void;
  openMobiglass: () => void;
  closeMobiglass: () => void;
  cancelSd: () => void;
  startSdCharge: () => void;
  startSuicideCharge: () => void;
  toggleCockpit: () => void;
}

// Registra todos los listeners de input. Se llama una vez desde game.ts tras
// definir las funciones inyectadas.
export function installInput(deps: InputDeps) {
  const {
    canvas, getBindings, getSdState, getMe, isCapitalPilot,
    fireWeapon, stopAutoFire, startBeamCharge, releaseBeamCharge,
    cycleTargetByRadar, cycleSpectator, triggerPingEffect,
    openChat, openMobiglass, closeMobiglass, cancelSd, startSdCharge, startSuicideCharge,
    toggleCockpit,
  } = deps;

  const notice = (key: string) => window.dispatchEvent(new CustomEvent("game-notice", { detail: { key } }));

  // Misil (clic derecho) al objetivo fijado. En el Online, sin objetivo se fija el que esté
  // más cerca de la mira, y si no se puede disparar se dice por qué.
  function launchMissile(me: any) {
    if (S.online) {
      if (me.docked) return;
      if (!(me.maxMissiles > 0)) { notice("missile.none"); return; }
      if (!S.targetId && !lockNearestAim()) { notice("missile.noTarget"); return; }
    }
    const ready = S.targetId && (me.missileCooldown ?? 0) <= 0 && (me.missilesActive ?? 0) < (me.maxMissiles ?? 0);
    if (!ready) { playAlertSound("noMissile"); return; }      // sin objetivo, sin misiles o en recarga
    ws.send(JSON.stringify({ type: "missile", targetId: S.targetId }));
    playMissileSound();
  }

  // Si la ventana pierde el foco o se oculta la pestaña, soltamos todo.
  addEventListener("blur", clearKeys);
  document.addEventListener("visibilitychange", () => { if (document.hidden) clearKeys(); });

  // ── Ratón ──
  canvas.addEventListener("mousemove", e => {
    S.mouseX = e.clientX;
    S.mouseY = e.clientY;
  });

  document.addEventListener("contextmenu", e => e.preventDefault());

  canvas.addEventListener("mousedown", e => {
    if (!S.inGame) return;
    const me = getMe();
    if (!me || me.dead) return;
    if (e.button === 0) {
      if (hasTool()) { initAudio(); toggleTool(); return; }
      if (isCapitalPilot()) { startBeamCharge(); return; }
      stopAutoFire();
      S.mouseLeftHeld = true;
      fireWeapon();
    } else if (e.button === 2) {
      launchMissile(me);
    }
  });

  canvas.addEventListener("mouseup", e => {
    if (e.button === 0) { releaseBeamCharge(); stopAutoFire(); }
  });

  // El ratón sale del canvas: cancelar la carga (no disparar) para no soltar el rayo sin querer
  canvas.addEventListener("mouseleave", () => { releaseBeamCharge(true); stopAutoFire(); });

  // Rueda: potencia del láser (en Windows, Mayús convierte la rueda en deltaX)
  canvas.addEventListener("wheel", e => {
    if (!S.inGame || !hasTool()) return;
    e.preventDefault();
    const delta = e.deltaY || e.deltaX;
    if (delta) nudgePower(delta < 0 ? 1 : -1, e.shiftKey);
  }, { passive: false });

  // Perder el foco de la ventana (alt-tab, clic fuera): cancelar la carga del rayo
  addEventListener("blur", () => { releaseBeamCharge(true); stopAutoFire(); });

  // ── Teclado ──
  addEventListener("keydown", e => {
    const tag = document.activeElement?.tagName;
    if (tag === "INPUT" || tag === "TEXTAREA" || (document.activeElement as HTMLElement)?.isContentEditable) return;

    const bindings = getBindings();
    const key = e.key.toLowerCase();
    keys[key] = true;

    // Evita que teclas de juego desplacen la página (espacio y flechas hacen scroll)
    if (key === " " || key === "spacebar" || key.startsWith("arrow")) e.preventDefault();

    if (bindings.scan && key === bindings.scan) {
      const me = getMe();
      const now = performance.now();
      if (me && !me.dead && now >= S.nextPingAt) {
        S.nextPingAt = now + PING_COOLDOWN_MS;   // 1 ping cada 3 s
        S.scanUntil = now + 8000;
        S.pingEnemiesUntil = now + 2000;
        triggerPingEffect(me.x, me.y);
        if (S.online) ws.send(JSON.stringify({ type: "online", action: "scan" }));   // revela señales
        initAudio();         // asegura el contexto de audio en este gesto de tecla
        playPingSound();     // sonar tipo Star Citizen
      }
    }

    if (bindings.inertiaDamp && key === bindings.inertiaDamp) {
      const me = getMe();
      if (me && !me.dead) S.inertiaDampActive = !S.inertiaDampActive;
    }

    // Fijar objetivo: cada pulsación pasa al siguiente y tras el último lo quita
    if (bindings.lock && key === bindings.lock && !e.repeat) {
      const meL = getMe();
      if (meL && !meL.dead && !meL.docked) {
        const had = S.targetId;
        cycleTargetByRadar();
        if (S.online && !had && !S.targetId) notice("missile.noTarget");
      }
    }

    // Tab: scoreboard (mantener) — en modo espectador cicla cámaras
    if (e.key === "Tab") {
      e.preventDefault();
      const meNow = getMe();
      if (meNow && meNow.dead) {
        cycleSpectator();
      } else if (!S.showScoreboard) {
        S.showScoreboard = true;
        window.dispatchEvent(new CustomEvent("scoreboard", { detail: true }));
      }
    }

    if (bindings.respawn && key === bindings.respawn) {
      const meNow = getMe();
      // Vidas: en oleadas hace falta pool del equipo > 0; en PVP/vuelo libre es infinito
      const canRespawn = S.waveMode ? (S.teamLives ?? 0) > 0 : true;
      if (meNow && meNow.dead && canRespawn) {
        const elapsed = S.clientDeadAt ? Date.now() - S.clientDeadAt : 99999;
        if (elapsed >= (CFG_RESPAWN_DELAY * 1000)) {
          ws.send(JSON.stringify({ type: "respawn" }));
        }
      }
    }

    if (key === "enter" && !S.chatInputOpen) {
      e.preventDefault();
      const meNow = getMe();
      if (meNow && !meNow.dead) openChat();
    }

    if (bindings.flare && key === bindings.flare) {
      const meF = getMe();
      if (meF && !meF.pilotingFor && (meF.flaresLeft ?? 1) <= 0) {
        playAlertSound("noFlare");     // sin bengalas en el pool de esta vida
      } else {
        ws.send(JSON.stringify({ type: "flare" }));
      }
    }

    // Seguro de las armas: sin él se puede dañar a otros pilotos en zonas sin ley
    if (S.online && bindings.weapons && key === bindings.weapons && !e.repeat) {
      ws.send(JSON.stringify({ type: "online", action: "weapons", on: !getMe()?.weaponsFree }));
    }

    if (bindings.section && key === bindings.section && !e.repeat) nextSection();

    if (bindings.cockpit && key === bindings.cockpit && !e.repeat) toggleCockpit();

    // Modo Online: atracar / saltar; dentro del hangar, despegar
    if (S.online && bindings.interact && key === bindings.interact && !e.repeat) {
      ws.send(JSON.stringify({ type: "online", action: S.docked ? "undock" : "interact" }));
    }

    // Habilidad especial (EMP del Disruptor / mina del Interceptor)
    if (bindings.special && key === bindings.special) {
      const meNow = getMe();
      if (meNow && !meNow.dead && !meNow.pilotingFor) {
        ws.send(JSON.stringify({ type: "special" }));
      }
    }

    if (e.key === "F1") {
      e.preventDefault();
      initAudio();
      if (S.mobiOpen) closeMobiglass();
      else openMobiglass();
    }

    if (e.key === "Delete") {
      if (e.repeat) return;
      e.preventDefault();
      if (S.chatInputOpen) return;
      const meNow = getMe();
      if (!meNow || meNow.dead) return;
      // Torretero (pilotingFor): Del = suicidio (Regla 3), no autodestrucción.
      if (meNow.pilotingFor) {
        if (!getSdState()) startSuicideCharge();
      } else {
        if (getSdState() === "countdown") cancelSd();
        else if (!getSdState()) startSdCharge();
      }
    }
  });

  addEventListener("keyup", e => {
    // El estado de tecla SIEMPRE se limpia, aunque el foco esté en un input;
    // de lo contrario una tecla soltada mientras se escribe se quedaría "pegada".
    keys[e.key.toLowerCase()] = false;

    const tag = document.activeElement?.tagName;
    if (tag === "INPUT" || tag === "TEXTAREA" || (document.activeElement as HTMLElement)?.isContentEditable) return;

    if (e.key === "Tab" && S.showScoreboard) {
      S.showScoreboard = false;
      window.dispatchEvent(new CustomEvent("scoreboard", { detail: false }));
    }
    if (e.key === "Delete" && getSdState() === "charging") cancelSd();
  });

  // ── Envío de input al servidor (~30/s) + avisos de voz por flanco ──
  setInterval(() => {
    if (!S.inGame) return;
    const me = getMe();
    if (!me || me.dead) { S.beamHeld = false; S.beamWasReady = false; S.abilityWasReady = true; return; }  // evita carga "atascada" tras morir
    // Aviso eléctrico al quedar el rayo totalmente cargado (solo en el flanco de subida)
    const beamReady = me.shipType === "capital" && (me.beamCharge ?? 0) >= 0.999;
    if (beamReady && !S.beamWasReady) playBeamReadySound();
    S.beamWasReady = beamReady;
    // Aviso al quedar lista la habilidad [X] (EMP / mina), solo en el flanco de subida
    const hasAbility = !me.pilotingFor && (me.shipType === "emp" || me.shipType === "interceptor");
    const abilityCd = me.shipType === "emp" ? (me.empCooldown ?? 0) : (me.mineCooldown ?? 0);
    const abilityReady = hasAbility && abilityCd <= 0;
    if (abilityReady && !S.abilityWasReady) playAbilityReadySound();
    S.abilityWasReady = abilityReady;
    const bindings = getBindings();
    const ship = shipOnScreen();       // la cámara no siempre está centrada en la nave
    const targetAngle = S.cockpitOn ? S.heading : Math.atan2(S.mouseY - ship.y, S.mouseX - ship.x);
    ws.send(JSON.stringify({
      type: "input",
      thrust: !!(bindings.thrust && keys[bindings.thrust]),
      reverse: !!(bindings.reverse && keys[bindings.reverse]),
      strafeLeft: !!(bindings.strafeLeft && keys[bindings.strafeLeft]),
      strafeRight: !!(bindings.strafeRight && keys[bindings.strafeRight]),
      inertiaDamp: S.inertiaDampActive,
      ...(S.cockpitOn && {
        fp: true,
        pitch: S.pitch,
        up: !!(bindings.ascend && keys[bindings.ascend]),
        down: !!(bindings.descend && keys[bindings.descend]),
      }),
      relStrafe: S.cockpitOn,      // en cabina A/D van a los lados de la nave, no de la pantalla
      targetAngle
    }));
  }, 33);
}
