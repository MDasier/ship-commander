// ── Estado mutable del cliente (centralizado) ─────────────────────────
// Un único objeto mutable `S` que reúne todo el estado top-level que antes
// vivían como `let` sueltos en game.ts. En ES modules no se pueden reasignar
// imports, así que el estado compartido entre módulos (net, input, render…)
// vive aquí y se MUTA (S.x = …), nunca se reasigna la referencia `S`.
//
// El dominio del juego es complejo y llega como JSON del servidor; usamos
// shapes laxos (`any`) a propósito: el objetivo es centralizar, no tipar el
// protocolo entero. Lo importante es que haya una única fuente de verdad.

// Entidad de jugador / proyectil tal como llega del servidor (campos dinámicos).
type Entity = Record<string, any>;

// Snapshot del buffer de interpolación.
interface StateSnapshot {
  time: number;
  players: Record<string, Entity>;
  bullets: Entity[];
  missiles: Entity[];
  flares: Entity[];
}

export const S = {
  // ── Identidad / sala ──
  uiState: "lobby" as string,
  currentRoomId: null as string | null,
  myId: null as string | null,
  roomData: null as any,
  roomList: [] as any[],
  login: [] as string[],         // proveedores de acceso que ofrece el servidor
  account: null as string | null, // con cuál se ha entrado (null = invitado)
  shipMeta: null as any,
  worldPresets: null as any,   // { small|medium|large|huge: { w, h, asteroids, label } } del init del servidor

  // ── Entidades del mundo (estado interpolado / difundido) ──
  players: {} as Record<string, Entity>,
  bullets: [] as Entity[],
  beams: [] as Entity[],
  empPulses: [] as Entity[],
  mines: [] as Entity[],
  asteroids: [] as Entity[],
  missiles: [] as Entity[],
  flares: [] as Entity[],
  world: { width: 10000, height: 10000 } as { width: number; height: number },
  mineMax: 4 as number,  // ranuras de mina del Interceptor; lo difunde el server (CFG.MINE_MAX_ACTIVE)

  // Deduplicación de efectos de sonido por id de pulso/rayo.
  prevPulseIds: new Set<string>(),
  prevBeamIds: new Set<string>(),

  // ── Modo oleadas (solo práctica) ──
  soloMode: false,
  waveMode: false,
  teamLives: null as number | null,
  waveNum: 0,
  waveTotal: 0,
  enemiesLeft: 0,
  waveBanner: null as any,
  waveBannerSig: null as string | null,
  waveBannerShownAt: 0,

  // ── Modo Online (null fuera de él) ──
  online: null as any,           // { zone, catalog } del último mensaje "zone"
  wrecks: [] as Entity[],
  profile: null as any,          // { online, station } del último mensaje "profile"
  docked: false,
  toolOn: false,                 // láser de minado / desguace / reparación encendido
  toolPower: 0.28,               // 0..1 (valor inicial: MINING_POWER del servidor)
  toolAt: 0,                     // última orden dada al láser
  // Vista de cabina (render/cockpit.ts)
  cockpit: false,                // el jugador la quiere activada
  cockpitOn: false,              // y ahora mismo se puede mostrar
  pitch: 0,                      // y cabeceo
  hazards: [] as Entity[],       // burbujas y marcas de las mecánicas de jefe
  bursts: [] as Entity[],        // explosiones de roca recientes { x, y, z, power, at }
  heading: 0,                    // rumbo al que se mira en cabina
  lastShotAt: 0,
  event: null as any,            // { kind, x, y }: suceso en curso en la zona
  banner: null as any,           // { key, vars, tone, at }: aviso grande a toda la zona
  zoneAt: 0,                     // performance.now() al entrar en la zona (rótulo/destello)

  // ── Objetivo / radar / sensores ──
  targetId: null as string | null,
  scanUntil: 0,
  pingEnemiesUntil: 0,
  nextPingAt: 0,
  inertiaDampActive: true,

  // ── Resultado de partida ──
  winner: null as string | null,
  prevWinner: null as string | null,

  // ── Interpolación cliente ──
  stateBuffer: [] as StateSnapshot[],

  // ── Estado de vida / espectador / UI en partida ──
  deadIds: new Set<string>(),
  specTargetId: null as string | null,
  killFeed: [] as any[],
  chatLog: [] as any[],
  shakeMag: 0,
  clientDeadAt: null as number | null,
  showScoreboard: false,

  // ── Input (ratón) ──
  mouseX: 0,
  mouseY: 0,

  // ── Flags de overlays / juego ──
  inGame: false,
  mobiOpen: false,
  chatInputOpen: false,

  // ── Sistema de calor de arma ──
  weaponHeat: 0,
  mouseLeftHeld: false,
  weaponOverheated: false,

  // Avisos de voz por flanco.
  voiceFuelLow: false,
  voiceShieldDown: false,

  // ── Rayo de la Capital ──
  beamHeld: false,
  beamWasReady: false,
  abilityWasReady: true,

  // ── Nombre del jugador ──
  playerName: "" as string,

  // ── Conexión / reconexión ──
  connLost: false,
  everConnected: false,

  // Handle del timer que difiere el game over 2.5 s (compartido loop ↔ game.ts).
  gameOverTimer: null as ReturnType<typeof setTimeout> | null,

  // ── Autodestrucción (compartido: lógica en game.ts, UI en render) ──
  sdState: null as null | "charging" | "countdown",
  sdMode: "selfdestruct" as "selfdestruct" | "suicide",   // tipo de la carga activa
  sdCountdown: 0,
  sdHoldStart: 0,
};
