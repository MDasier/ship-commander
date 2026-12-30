// Tipos de dominio del servidor (ambiente/global — sin import/export, así están
// disponibles en todos los .ts sin necesidad de importarlos). Solo son anotaciones
// de tipo: Node 24 las borra en tiempo de ejecución (type stripping) y tsc las usa
// para chequear. Este fichero no se carga en runtime.
//
// Nota: el servidor es CommonJS; los módulos se importan con require(), por lo que
// TypeScript ve los límites entre módulos como `any`. El valor del tipado vive
// DENTRO de cada módulo y en estos shapes de dominio.

type Team = "green" | "red";

interface Vec2 {
  x: number;
  y: number;
}

// Input que envía el cliente (~30/s). El servidor también lo fija para los bots.
interface PlayerInput {
  targetAngle?: number;
  left?: boolean;
  right?: boolean;
  thrust?: boolean;
  reverse?: boolean;
  strafeLeft?: boolean;
  strafeRight?: boolean;
  fp?: boolean;             // en cabina: vuela también en vertical
  pitch?: number;
  up?: boolean;
  down?: boolean;
  relStrafe?: boolean;      // strafe relativo a la nave (vista de cabina) en vez de a la pantalla
  inertiaDamp?: boolean;
}

// Puerta de salto entre zonas del modo Online.
interface ZoneGate {
  x: number;
  y: number;
  to: string;
}

// Pieza única sacada de un resto (server/online/modules.ts).
interface ShipModule {
  id: string;
  kind: string;
  tier: number;        // 1..3
  ship?: string;       // nave en la que está montado
  lost?: boolean;      // perdido al morir, recuperable pagando
}

// Restos de una nave (server/online/wrecks.ts).
interface Wreck {
  id: number;
  x: number;
  y: number;
  angle: number;
  shipType: string;
  loot: Record<string, number>;
  max: number;
  until: number;
  derelict: boolean;
  core?: { kind: string; tier: number; work: number } | null;   // módulo del núcleo y avance al extraerlo
  z?: number;
  crack?: number;
}

// Señal sin identificar (server/online/explore.ts).
interface Signal {
  id: string;
  x: number;
  y: number;
  kind: string;
}

// Zona de peligro o refugio de una mecánica de jefe (server/online/boss.ts).
interface Hazard {
  kind: "bubble" | "mark";
  x: number;
  y: number;
  r: number;
  t: number;
  max: number;
  target?: string;
}

// Suceso en curso en una zona (server/online/events.ts).
interface ZoneEvent {
  kind: string;
  at: number;
  x?: number;
  y?: number;
  shipId?: string;
  helpers?: string[];
  waves?: number;
}

// Encargo del tablón (server/online/missions.ts). Los campos opcionales dependen del tipo.
interface Mission {
  id: string;
  type: string;
  faction: string;
  tier: number;
  need: number;
  have: number;
  credits: number;
  rep: number;
  xp: number;
  item?: string;       // mercancía a entregar
  zone?: string;       // dónde ocurre
  from?: string;       // transporte: estación de origen y destino
  to?: string;
  target?: string;     // nombre del objetivo
  x?: number;
  y?: number;
  wave?: number;       // asalto: oleada en curso
  story?: number;      // capítulo de la historia
}

// Progreso del piloto en el modo Online (server/online/profile.ts).
interface OnlineProfile {
  credits: number;
  ship: string;
  owned: string[];
  upgrades: Record<string, Record<string, number>>;   // nave → mejora → nivel
  lost: Record<string, Record<string, number>>;       // mejoras perdidas al morir, recuperables
  cargo: Record<string, number>;                      // mineral → unidades
  rep: Record<string, number>;                        // facción → reputación
  level: number;
  xp: number;                                         // dentro del nivel actual
  talents: Record<string, number>;
  missions: Mission[];
  board: { zone: string; at: number; offers: Mission[] } | null;
  modules: ShipModule[];
  jobs: Array<{ id: string; zone: string; item: string; n: number; startAt: number; readyAt: number; told?: boolean }>;  // refinería
  story: number;                                      // siguiente capítulo
  logs: number[];                                     // entradas de la bitácora encontradas
  wanted: number;                                     // recompensa por su cabeza
  wantedUntil: number;
}

interface Asteroid {
  x: number;
  y: number;
  r: number;
  z: -1 | 0 | 1;   // profundidad: -1 detrás, 0 sólido, 1 flotante (cubre)
  // Solo modo Online
  id?: number;
  ore?: string;
  oreMax?: number;
  oreLeft?: number;
  oreRespawnAt?: number;
  ore2?: string;       // segunda veta y su proporción
  mix?: number;
  h?: number;          // altura del centro sobre el plano (cabina)
  crack?: number;      // 0..1: al llegar a 1 explota
  mass?: number;       // cuánta más potencia pide por tamaño
}

// Cápsula de colisión en coords de mundo: segmento proa(f)→popa(r) + radio.
interface Capsule {
  fx: number; fy: number;
  rx: number; ry: number;
  r: number;
}

interface Bullet {
  x: number; y: number;
  vx: number; vy: number;
  team: Team;
  ownerId: string;
  damage: number;
  z?: number;          // modo Online: altura y velocidad vertical
  vz?: number;
}

interface Missile {
  id?: number;
  x: number; y: number;
  vx: number; vy: number;
  prevX?: number; prevY?: number;
  team: Team;
  targetId: string | null;
  ownerId: string;
  life: number;
  torpedo: boolean;
  flareTarget?: number | null;
}

interface Mine {
  id: number;
  x: number; y: number;
  team: Team;
  ownerId: string;
  arm: number;
  maxArm: number;
  life: number;
  maxLife: number;
}

interface Beam {
  id: number;
  x1: number; y1: number;
  x2: number; y2: number;
  team: Team;
  ownerId: string;
  hit: boolean;
  life: number;
  maxLife: number;
}

interface EmpPulse {
  id: number;
  x: number; y: number;
  r: number;
  team: Team;
  life: number;
  maxLife: number;
  blast?: boolean;
  kind?: "heal" | "taunt";     // habilidades de rol del modo Online
}

interface Flare {
  id: number;
  x: number; y: number;
  life: number;
  team: Team;
}

interface KillFeedEntry {
  killerName: string | null;
  killerTeam: Team | null;
  victimName: string;
  victimTeam: Team | null;
  weapon: string;
  time: number;
}

interface DamageEntry {
  attackerId: string;
  time: number;
}

// Jugador (humano o bot). Muchos campos se añaden dinámicamente según el estado
// de la partida o el rol (artillero, bot), por eso buena parte son opcionales.
interface Player {
  id: string;
  roomId: string | null;
  name: string;
  team: Team | null;
  ready: boolean;
  dead: boolean;
  hp: number;
  fuel: number;
  x: number; y: number;
  vx: number; vy: number;
  angle: number;
  input: PlayerInput;
  shipType: string;

  // Cooldowns / timers
  missileCooldown: number;
  bulletCooldown: number;
  flaredCooldown: number;
  turretCooldown: number;
  missileCooldownBase: number;
  missilesActive: number;
  hitFlash: number;
  beamHit?: number;

  // Stats
  kills: number;
  deaths: number;
  damageDealt: number;
  assists: number;
  maxHp: number;
  maxMissiles: number;
  radarSignature: number;
  recentDamageFrom: DamageEntry[];
  respawnsLeft?: number;
  deadAt?: number | null;
  respawnReadyAt?: number;

  // Derivados de la nave (applyShipStats)
  thrustVal?: number;
  reverseThrustVal?: number;
  turnRateVal?: number;
  dragVal?: number;
  fuelRegenVal?: number;
  bulletDamage?: number;
  firesTorpedoes?: boolean;
  maxFlares?: number;
  flaresLeft?: number;

  // Escudos
  maxShield?: number;
  shield?: number;
  shieldRegenPerTick?: number;
  shieldRegenDelayTicks?: number;
  shieldHitTimer?: number;
  shieldFlash?: number;
  shieldHitAngle?: number | null;

  // Rayo de la Capital
  beamCharging?: boolean;
  beamChargeTicks?: number;
  beamCharge?: number;

  // EMP
  empTimer?: number;
  empMax?: number;
  emp?: number;
  empDisableTicks?: number;
  empDisabled?: boolean;
  empCooldown?: number;

  // Minas
  mineCooldown?: number;

  // Tripulación (crew)
  pilotingFor: string | null;
  gunnerId: string | null;
  gunnerIds?: Array<string | null>;
  turretAngle: number;
  turretAngles?: Record<string, number>;
  turretIndex?: number;

  // Misiles entrantes (marcado por la simulación)
  lockedOnMe: number;
  lockedByMissile?: boolean;
  targetId?: string | null;

  // Modo Online
  z?: number;                  // altura (altitude.ts)
  vz?: number;
  pitch?: number;
  fixedZ?: boolean;
  immune?: boolean;            // no recibe daño (jefe con pilones en pie)
  exposed?: number;            // ticks recibiendo daño extra (jefe interrumpido)
  section?: string;            // parte del resto que se desguaza: hull | bay | core
  mineCrack?: number;          // grieta de la roca que se está minando
  cast?: { kind: string; t: number; max: number; left?: number } | null;
  online?: OnlineProfile;      // no enumerable (ver profile.ts): no se difunde en las partidas
  joining?: boolean;           // cargando su partida guardada
  docked?: boolean;
  ridingWith?: string | null;  // piloto con el que va de tripulante (sobrevive a la muerte de la nave)
  parkedHp?: number;           // casco de su propia nave mientras va en la de otro
  deathSettled?: boolean;      // ya se cobró esta muerte
  killedBy?: string | null;
  wanted?: number;             // copia pública de online.wanted
  weaponsFree?: boolean;       // seguro quitado: puede dañar a otros pilotos
  sheltered?: boolean;         // junto a una estación: ni da ni recibe daño
  profileSent?: string;        // último perfil enviado, para no repetirlo
  maxSpeed?: number;
  damageMult?: number;         // talentos (ver applyOnlineStats)
  missileMult?: number;
  threatMult?: number;
  repairMult?: number;
  heatMult?: number;
  reachMult?: number;
  overcharge?: number;
  healXp?: number;
  // Roles y grupo
  abilityCd?: number;
  guardTicks?: number;         // recibe la mitad de daño
  boostTicks?: number;         // hace más daño (boostMult)
  boostMult?: number;
  groupId?: string | null;
  groupInvite?: { from: string; name: string } | null;
  // Bots con papel propio
  brain?: (bot: Player, room: Room) => void;
  threat?: Record<string, number>;
  tauntedBy?: string;
  tauntTicks?: number;
  wingOf?: string;             // compañero contratado por este piloto
  role?: string;
  inLair?: boolean;            // en la guarida del jefe
  civilian?: boolean;          // nave neutral: tráfico o convoy
  route?: Vec2;
  raider?: boolean;
  bornAt?: number;
  bountyMult?: number;
  // Exploración
  knownSignals?: string[];
  nextScanAt?: number;
  probe?: number;              // 0..1 al investigar una señal
  minion?: boolean;            // refuerzo de un jefe
  boss?: boolean;
  bossPhase?: number;
  bossClock?: Record<string, number>;
  pylonOf?: string;            // pilón de escudo de este jefe
  orbit?: number;              // ángulo del pilón alrededor del jefe
  windup?: number;             // ticks hasta el ataque anunciado
  windupAngle?: number;
  missionId?: string;          // bots: misión de la que es objetivo
  home?: Vec2 | null;          // bots: centro de su patrulla
  bountyPaid?: boolean;        // piratas: recompensa ya entregada
  jumpTicks?: number;          // cuenta atrás del salto en curso
  cargoMax?: number;
  cargoFullWarned?: boolean;
  mining?: boolean;            // láser pulsado
  mineRate?: number;
  mineProgress?: number;
  mineHeat?: number;           // 0..1
  minePower?: number;          // 0..1, la rueda del ratón
  mineGoal?: number;           // calor al que tiende el blanco con esa potencia
  mineSweet?: [number, number];
  mineLock?: number;           // ticks bloqueado tras una sobrecarga
  mineBeam?: { x: number; y: number; z?: number; hit: boolean; kind?: string } | null;

  // Bots (IA)
  isBot?: boolean;
  currentTargetId?: string | null;
  aimJitter?: number;
  orbitDir?: number;
  attackPhase?: "approach" | "break";
  phaseUntil?: number;
  distTarget?: number;
  mode?: "patrol" | "engage" | "retreat";
  waypoint?: Vec2 | null;      // destino de patrulla (bots sin objetivo de oleada)
  waypointUntil?: number;
  waveMember?: boolean;        // pertenece al escuadrón de la oleada actual
}

// Sala / partida. Estructuras de proyectiles y efectos viven aquí.
interface Room {
  id: string;
  status: "waiting" | "playing";
  ownerId: string;
  name: string;
  enforceBalance: boolean;
  worldSize: string;
  worldW: number;
  worldH: number;
  players: Record<string, Player>;
  bullets: Bullet[];
  missiles: Missile[];
  beams: Beam[];
  empPulses: EmpPulse[];
  mines: Mine[];
  flare: Flare[];
  asteroids: Asteroid[];
  winner: Team | "draw" | null;
  killFeed: KillFeedEntry[];
  timeLeft: number;
  allowJoinMidGame: boolean;

  // Opcionales según modo
  solo?: boolean;
  coopMode?: boolean;
  durationS?: number;
  gameValid?: boolean;
  shipsDestroyed?: boolean;

  // Modo Online: zona permanente (server/online/zones.ts)
  online?: boolean;
  zoneId?: string;
  pvp?: boolean;               // se puede atacar a pilotos del mismo bando
  wrecks?: Wreck[];
  ticksSinceSnapshot?: number;
  nextPirateAt?: number;
  nextBossAt?: number;
  signals?: Signal[];
  hazards?: Hazard[];
  event?: ZoneEvent | null;
  nextEventAt?: number;
  lastEvent?: string;

  // Oleadas
  waveMode?: boolean;
  wave?: number;
  waveState?: "intermission" | "active" | null;
  waveTimer?: number;
  teamLives?: number;
  waveObjective?: (Vec2 & { createdAt: number }) | null;   // punto al que avanza el escuadrón
  waveBanner?: unknown;
  waveBannerKey?: string;
  waveBannerN?: number;
  waveBannerUntil?: number;
}
