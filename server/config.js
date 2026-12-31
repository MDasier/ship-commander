const fs = require("fs");
const path = require("path");

const DEFAULTS = {
  // ── Partida
  GAME_DURATION_S: 180,

  // ── Física de nave
  TURN_RATE: 0.08,
  THRUST: 0.25,
  THRUST_FUEL: 0.05,
  REVERSE_THRUST: 0.10,
  REVERSE_FUEL: 0.03,
  FUEL_REGEN: 0.03,
  DRAG: 0.99,

  // ── Balas
  BULLET_SPEED: 10,
  BULLET_COOLDOWN: 5,
  BULLET_DAMAGE: 15,
  BULLET_RADIUS: 15,

  // ── Misiles
  MISSILE_SPEED_INIT: 8,
  MISSILE_SPEED_MAX: 12,
  MISSILE_COOLDOWN: 150,
  MISSILE_LIFE: 100,
  MISSILE_TURN: 0.18,
  MISSILE_THRUST: 0.6,
  MISSILE_DAMAGE: 40,
  MISSILE_RADIUS: 18,
  MISSILE_MAX_ACTIVE: 6,

  // ── Bengalas
  FLARE_LIFE: 90,
  FLARE_COOLDOWN: 100,
  FLARE_RADIUS: 200,
  FLARE_TURN: 0.20,
  FLARE_THRUST: 0.6,
  FLARE_MAX_DEFAULT: 8,   // bengalas por vida si la nave no define maxFlares (se reponen al reaparecer)

  // ── Reaparición
  RESPAWN_DELAY: 5,
  RESPAWN_COUNT: 3,

  // ── Rayo principal (nave Capital) — disparo primario del piloto
  CAPITAL_BEAM_DAMAGE: 150,    // muy potente
  CAPITAL_BEAM_CHARGE_TIME: 75, // ticks (~1.25s) manteniendo pulsado para cargar
  CAPITAL_BEAM_RANGE: 750,     // alcance del rayo (editable en admin → "Rayo Capital")
  CAPITAL_BEAM_HALFWIDTH: 14,  // semianchura para detección de impacto
  CAPITAL_BEAM_LIFE: 8,        // ticks que dura el efecto visual
  EMP_DURATION: 90,            // ticks (~1.5s) de chispas rojas del rayo de la Capital (solo visual)

  // ── Nave EMP (Disruptor): pulso en área que "apaga" naves enemigas
  EMP_PULSE_RADIUS: 340,       // radio del estallido alrededor de la nave EMP
  EMP_PULSE_COOLDOWN: 240,     // ticks (~4s) entre pulsos
  EMP_DISABLE_MIN: 120,        // duración mínima del apagado (ticks, ~2s)
  EMP_DISABLE_MAX: 240,        // duración máxima del apagado (ticks, ~4s)
  EMP_PULSE_LIFE: 18,          // ticks del efecto visual de la onda

  // ── Torpedos (misil grande y más dañino — arma del Disruptor)
  TORPEDO_DAMAGE: 90,
  TORPEDO_RADIUS: 26,

  // ── Minas (arma especial del Interceptor)
  MINE_COOLDOWN: 90,           // ticks entre minas (~1.5s)
  MINE_MAX_ACTIVE: 4,          // minas activas simultáneas por jugador
  MINE_ARM_TIME: 30,           // ticks hasta armarse (~0.5s) — no daña a quien la pone
  MINE_LIFE: 1800,             // ticks de vida (~30s) antes de desactivarse
  MINE_TRIGGER_RADIUS: 60,     // distancia a la que un enemigo la dispara
  MINE_BLAST_RADIUS: 120,      // radio de la explosión
  MINE_DAMAGE: 70,             // daño en el centro (decae con la distancia)

  // ── Torreta (nave Capital)
  TURRET_DAMAGE: 40,
  TURRET_COOLDOWN: 6,
  TURRET_BULLET_SPEED: 14,
  GUNNER_MISSILES: 20,
  GUNNER_MISSILE_COOLDOWN: 55,

  // ── IA / Dificultad (bots del modo oleadas)
  AI_SPEED_MULT: 0.42,          // multiplica el empuje del bot (menor = más lento, más fácil de acertar)
  AI_TURN_MULT: 0.7,            // multiplica el giro del bot (menor = menos esquivo)
  AI_AIM_JITTER: 0.10,          // error de puntería en radianes (mayor = falla más). Ahora apuntan con adelanto (lead)
  AI_FIRE_COOLDOWN_MULT: 1.35,  // multiplica el cooldown de disparo del bot (mayor = dispara menos)
  AI_LEAD_FACTOR: 1.0,          // 0 = apunta a la posición actual; 1 = adelanto completo (predicción) — sube la puntería
  AI_FIRE_CONE: 0.16,           // semiángulo (rad) dentro del cual el bot dispara cañón (menor = más preciso, dispara menos)
  AI_BULLET_RANGE: 820,         // alcance al que el bot abre fuego con cañón (px)
  AI_MISSILE_CHANCE: 0.012,     // probabilidad por tick de lanzar misil cuando está alineado (bomber lo multiplica)
  AI_BOMBER_MISSILE_MULT: 3,    // el bomber lanza misiles con esta probabilidad extra (su rol es misilero)
  AI_FLARE_HEALTH_FRAC: 0.5,    // si su HP+escudo cae por debajo de esto y hay misil enemigo cerca, suelta bengala
  AI_REGROUP_HEALTH_FRAC: 0.35, // por debajo de esta vida el bot huye hacia un aliado en vez de atacar
  AI_PASS_DISTANCE: 260,        // distancia a la que el bot rompe la pasada (deja de acercarse y vira) px
  AI_ATTACK_RUN_TIME: 2600,     // duración (ms) de una pasada de ataque antes de virar y reposicionar
  AI_DETECT_RANGE: 1600,        // si no hay jugador dentro de este radio, los bots patrullan en formación
  AI_FORMATION_SPACING: 150,    // separación lateral entre bots en formación de patrulla (px)

  // ── Asteroides
  ASTEROID_IMPACT_MIN: 3,
  ASTEROID_DAMAGE_FACTOR: 4,

  // ── Audio
  VOL_MASTER: 0.8,
  VOL_MUSIC: 0.2,

  // ── Tipos de nave
  SHIP_TYPES: {
    interceptor: {
      label: "Interceptor",
      desc: "Muy rápido · Poco armado · Baja firma radar · Suelta minas [X]",
      maxHp: 80,
      thrustMult: 1.55,
      turnMult: 1.65,
      dragVal: 0.985,
      fuelRegenMult: 2.7,
      maxMissiles: 3,
      missileCooldown: 110,
      radarSignature: 700,
      maxFlares: 6,
      // Escudos — ágil: escudo pequeño pero recarga rápida (estilo hit-and-run)
      maxShield: 35,
      shieldRegenRate: 7,      // unidades/segundo
      shieldRegenDelay: 3.5,   // segundos sin daño antes de empezar a recargar
      // Cápsula de colisión (eje longitudinal +x = proa). front/rear: extremos del
      // segmento en coords locales; radius: semianchura del casco.
      collider: { front: 8, rear: -12, radius: 14 },
    },
    fighter: {
      label: "L.Fighter",
      desc: "Equilibrado · Polivalente · Buen punto de partida",
      maxHp: 100,
      thrustMult: 1.0,
      turnMult: 1.0,
      dragVal: null,
      fuelRegenMult: 2.0,
      maxMissiles: 6,
      missileCooldown: 150,
      radarSignature: 1000,
      maxFlares: 8,
      // Escudos — equilibrado
      maxShield: 50,
      shieldRegenRate: 6,
      shieldRegenDelay: 4,
      collider: { front: 21, rear: -20.5, radius: 22 },
    },
    bomber: {
      label: "Bomber",
      desc: "Muy resistente · Lento · Alta firma radar · Muchos misiles",
      maxHp: 300,
      thrustMult: 0.60,
      turnMult: 0.55,
      dragVal: 0.996,
      fuelRegenMult: 0.55,
      maxMissiles: 12,
      missileCooldown: 85,
      radarSignature: 2000,
      maxFlares: 14,
      // Escudos — tanque: escudo grande, recarga moderada y largo cooldown
      maxShield: 150,
      shieldRegenRate: 15,
      shieldRegenDelay: 5,
      collider: { front: 19.2, rear: -21.5, radius: 17 },
    },
    gunship: {
      label: "Gunship",
      desc: "2 tripulantes · Torreta artillero · Blindaje extremo",
      maxHp: 600,
      thrustMult: 0.30,
      turnMult: 0.20,
      dragVal: 0.998,
      fuelRegenMult: 2.35,
      maxMissiles: 4 + 20,
      missileCooldown: 240,
      radarSignature: 5000,
      crewCapacity: 2,
      maxFlares: 12,
      // Escudos — fortaleza: escudo enorme, recarga más lenta por su tamaño
      maxShield: 250,
      shieldRegenRate: 10,
      shieldRegenDelay: 6,
      collider: { front: 20, rear: -22, radius: 18 },
    },
    capital: {
      label: "Capital",
      desc: "4 tripulantes · 3 torretas independientes · Blindaje máximo",
      maxHp: 1500,
      thrustMult: 0.18,
      turnMult: 0.10,
      dragVal: 0.999,
      fuelRegenMult: 2.20,
      maxMissiles: 6,
      missileCooldown: 360,
      radarSignature: 9000,
      crewCapacity: 4,
      maxFlares: 20,
      // Escudos — dreadnought
      maxShield: 500,
      shieldRegenRate: 14,
      shieldRegenDelay: 8,
      // Casco alargado tipo Idris-M: cápsula larga que cubre proa→popa.
      collider: { front: 104, rear: -96, radius: 44 },
      // Puntos de montaje de las 3 torretas (coords locales, +x = proa). DEBEN
      // coincidir con SHIP_SHAPES.capital.turretHardpoints en client/game.js para
      // que las balas salgan de donde se dibujan las torretas.
      turretHardpoints: [
        [-13.3, -38.1],
        [-13.3, 38.1],
        [87.1, -0.2],
      ],
    },
    emp: {
      label: "Disruptor",
      desc: "Sigilo extremo · Pulso EMP [X] apaga naves 2-4s · 4 torpedos · Cañón débil",
      maxHp: 150,                 // resistencia de Interceptor
      thrustMult: 1.0,           // velocidad de L.Fighter
      turnMult: 1.0,
      dragVal: null,
      fuelRegenMult: 2.0,
      maxMissiles: 4,            // 4 torpedos (misil grande)
      missileCooldown: 200,
      radarSignature: 150,       // prácticamente indetectable
      maxFlares: 8,
      bulletDamage: 8,           // cañón normal, más débil que el Interceptor
      torpedo: true,             // sus misiles son torpedos
      // Escudos — ligeros
      maxShield: 30,
      shieldRegenRate: 7,
      shieldRegenDelay: 4,
      // Casco triangular ancho y corto (pico en la proa)
      collider: { front: 24, rear: -30.4, radius: 50 },
    },
    // Solo modo Online (onlineOnly): no aparece ni se acepta en co-op / práctica.
    miner: {
      label: "Auger",
      desc: "Minera ligera · Láser de extracción · Sin cañón",
      onlineOnly: true,
      tool: "mine",              // herramienta del clic izquierdo (server/online/tools.ts)
      noGun: true,
      cargo: 40,                 // unidades de mineral
      onlineSpeed: 13,
      maxHp: 220,
      thrustMult: 0.8,
      turnMult: 0.8,
      dragVal: null,
      fuelRegenMult: 2.2,
      maxMissiles: 0,
      missileCooldown: 200,
      radarSignature: 1600,
      maxFlares: 10,
      maxShield: 80,
      shieldRegenRate: 6,
      shieldRegenDelay: 4,
      collider: { front: 24, rear: -24, radius: 22 },
    },
    salvager: {
      label: "Magpie",
      desc: "Recuperadora · Desguaza restos de naves · Sin cañón",
      onlineOnly: true,
      tool: "salvage",
      noGun: true,
      cargo: 50,
      onlineSpeed: 13,
      maxHp: 260,
      thrustMult: 0.75,
      turnMult: 0.8,
      dragVal: null,
      fuelRegenMult: 2.2,
      maxMissiles: 0,
      missileCooldown: 200,
      radarSignature: 1500,
      maxFlares: 10,
      maxShield: 100,
      shieldRegenRate: 7,
      shieldRegenDelay: 4,
      collider: { front: 26, rear: -26, radius: 20 },
    },
    medic: {
      label: "Mender",
      desc: "Sanadora · Rayo y pulso de reparación · Sin cañón",
      onlineOnly: true,
      tool: "repair",
      noGun: true,
      maxHp: 240,
      thrustMult: 0.95,
      turnMult: 1.0,
      dragVal: null,
      fuelRegenMult: 2.2,
      maxMissiles: 0,
      missileCooldown: 200,
      radarSignature: 1300,
      maxFlares: 12,
      maxShield: 160,
      shieldRegenRate: 10,
      shieldRegenDelay: 4,
      collider: { front: 24, rear: -28, radius: 26 },
    },
    // Pilón de escudo del jefe: no es una nave, pero se dispara igual que a una
    pylon: {
      label: "Pylon", desc: "", onlineOnly: true, maxHp: 320, thrustMult: 0, turnMult: 1, dragVal: null,
      fuelRegenMult: 1, maxMissiles: 0, missileCooldown: 999, radarSignature: 3000, maxFlares: 0,
      maxShield: 0, shieldRegenRate: 0, shieldRegenDelay: 99, collider: { front: 8, rear: -8, radius: 30 },
    },
    hauler: {
      label: "Mule",
      desc: "Carguero · Bodega enorme · Cañón ligero",
      onlineOnly: true,
      cargo: 120,
      onlineSpeed: 12,
      maxHp: 420,
      thrustMult: 0.55,
      turnMult: 0.55,
      dragVal: null,
      fuelRegenMult: 2.2,
      maxMissiles: 2,
      missileCooldown: 240,
      radarSignature: 2200,
      maxFlares: 14,
      bulletDamage: 9,
      maxShield: 160,
      shieldRegenRate: 9,
      shieldRegenDelay: 5,
      collider: { front: 30, rear: -30, radius: 24 },
    },
  },

  // ── Modo Online (mundo abierto)
  ONLINE: {
    SNAPSHOT_TICKS: 2,           // un envío de estado cada N ticks (2 = 30/s)
    VIEW_RANGE: 2600,            // px alrededor del piloto que se le envían
    MAX_SPEED: 16,               // px/tick; una nave puede fijar el suyo con onlineSpeed
    // Asistente de vuelo (con la inercia amortiguada). GRIP: parte del derrape que se corrige
    // por tick. KEEP: cuánto de eso pasa a ser avance. BRAKE: frenada ante una roca (px/tick²).
    // MARGIN: a qué distancia de rozarla empieza a actuar.
    ASSIST: { GRIP: 0.055, KEEP: 0.6, BRAKE: 0.35, MARGIN: 8 },
    START_CREDITS: 500,
    SAFE_RADIUS: 900,            // alrededor de las estaciones no hay daño
    BOARD_REFRESH_MS: 300000,    // el tablón de misiones se renueva cada 5 min
    RESPEC_PRICE: 1000,          // reiniciar los talentos
    PIRATE_XP: 25,
    DOCK_RANGE: 280,
    GATE_RANGE: 240,
    JUMP_TICKS: 120,             // carga del salto (~2s)
    RESPAWN_MS: 4000,
    REPAIR_COST_PER_HP: 1,
    RECOVER_FRACTION: 0.4,       // recuperar mejoras perdidas cuesta esta parte de su precio
    // Minería
    MINING_RANGE: 380,
    MINING_RATE: 0.7,            // unidades/s fuera de la franja óptima
    MINING_SWEET_MULT: 3.2,
    MINING_POWER: 0.28,          // potencia inicial del láser (0..1)
    MINING_SPEED: 0.55,          // lo rápido que la roca se acerca al calor que pide la potencia
    MINING_COOL: 0.45,           // calor/s que pierde al apagar el láser
    MINING_RED_MULT: 3.8,        // en la zona roja, mientras la roca aguante
    BLAST_DAMAGE: 60,            // explosión de una roca media y estable
    CEILING: 620,                // altura máxima, arriba y abajo, volando en cabina
    ORE_RESPAWN_MS: 180000,
    // Mercancías. price: precio de catálogo (el mercado lo mueve). hard: cuánta potencia
    // piden sus rocas. unstable: cuánto oscila el calor. sweet: franja óptima. rate: ritmo
    // de extracción (1 si no se indica).
    ORES: {
      ferrite:  { price: 10, hard: 0.55, unstable: 0.03, sweet: [0.45, 0.85] },
      silica:   { price: 12, hard: 0.38, unstable: 0.09, sweet: [0.50, 0.82] },
      cobalt:   { price: 24, hard: 0.78, unstable: 0.05, sweet: [0.52, 0.82] },
      titanite: { price: 28, hard: 0.90, unstable: 0.04, sweet: [0.58, 0.84] },
      heliox:   { price: 48, hard: 0.48, unstable: 0.18, sweet: [0.52, 0.80] },
      umbrite:  { price: 85, hard: 0.90, unstable: 0.20, sweet: [0.60, 0.80], rate: 0.6 },
      scrap:    { price: 16, hard: 0.60, unstable: 0.04, sweet: [0.45, 0.85] },   // de desguace
      parts:    { price: 75, hard: 0.60, unstable: 0.04, sweet: [0.45, 0.85] },
      // Refinados: salen de la refinería
      ferrite_r: { price: 20, refined: true },
      silica_r: { price: 23, refined: true },
      cobalt_r: { price: 47, refined: true },
      titanite_r: { price: 55, refined: true },
      heliox_r: { price: 94, refined: true },
      umbrite_r: { price: 166, refined: true },
      // Comercio: se compran en una estación y se venden en otra. stock: unidades a la vez
      rations:    { price: 18,  trade: true, stock: 160 },
      meds:       { price: 58,  trade: true, stock: 110 },
      chips:      { price: 95,  trade: true, stock: 90 },
      contraband: { price: 150, trade: true, stock: 30, illegal: true },
    },
    MARKET: {
      TICK_MS: 45000,            // cada cuánto se mueven los precios
      SWING: 0.13,               // variación máxima por movimiento
      PULL: 0.08,                // fuerza con la que vuelven a su valor normal
      MIN: 0.5, MAX: 1.8,
      IMPACT: 0.006,             // lo que baja el precio cada unidad vendida
      TRADE_IMPACT: 0.0022,      // en el comercio, que mueve mucho más volumen
      SPREAD: 1.08,              // la estación vende algo más caro de lo que compra
      RESTOCK: 0.12,             // parte del almacén que se repone en cada movimiento
      // Contrabando: riesgo de registro al atracar en puerto seguro
      INSPECT_CHANCE: 0.35, INSPECT_FINE: 0.25, INSPECT_REP: 25,
      SHORTAGE_CHANCE: 0.12,     // por movimiento, en una mercancía de una estación
      SHORTAGE_MULT: 1.7,
      SHORTAGE_MS: 300000,
    },
    // Mejoras por nave. Cada nivel cuesta el doble que el anterior.
    UPGRADES: {
      laser:  { price: 400, max: 3, step: 0.35, ships: ["miner", "salvager"] },
      cargo:  { price: 500, max: 3, step: 0.4,  ships: ["miner", "salvager", "hauler"] },
      shield: { price: 450, max: 3, step: 0.3 },
      engine: { price: 600, max: 3, step: 0.15 },
    },
    SHIP_PRICES: { salvager: 2500, hauler: 3500, interceptor: 4000, medic: 5000, gunship: 6000, bomber: 9000, emp: 12000, capital: 30000 },
    // Roles: reparación, provocación y compañeros contratados
    REPAIR_RANGE: 460,
    REPAIR_RATE: 34,             // puntos/s del rayo de la Mender
    PULSE_RANGE: 520,
    PULSE_HEAL: 90,
    PULSE_COOLDOWN: 1200,        // ticks (20s)
    PROVOKE_RANGE: 1100,
    PROVOKE_TICKS: 480,          // 8s provocando de cada 14s
    PROVOKE_COOLDOWN: 840,
    WING_PRICE: 900,
    MAX_WINGS: 2,
    SHARE_RANGE: 4000,           // distancia a la que el grupo comparte una baja
    BOSS: {
      HP: 6800, SHIELD: 1200, LEASH: 2600, BULLET_SPEED: 13, BULLET_DAMAGE: 13,
      CREDITS: 2500, XP: 600, REP: 60, RESPAWN_MS: 480000,
      // Mecánicas (segundos y puntos de daño)
      PYLON_HP: 320, NOVA_CAST: 6.5, NOVA_DAMAGE: 170, NOVA_RADIUS: 2400, BUBBLE_R: 190,
      SIPHON_CAST: 8, SIPHON_BREAK: 380, SIPHON_HEAL: 0.02, STUN: 6,
      MARK_TIME: 5, MARK_RADIUS: 330, MARK_DAMAGE: 75,
    },
    // Exploración y eventos
    SCAN_RANGE: 4200,
    SIGNAL_RANGE: 190,
    PROBE_SECONDS: 2.5,
    TRAFFIC: 4,                  // naves civiles a la vez en la zona segura
    EVENT_FIRST_MS: 90000,
    EVENT_EVERY_MS: 210000,
    STORM_MS: 70000,
    CONVOY_REWARD: 1100,
    // Módulos de nave: mejora por nivel (1..3), precio de venta y extracción del núcleo
    MODULES: {
      SLOTS: 2, MAX: 24, CORE_WORK: 8,
      BONUS: [0, 0.07, 0.13, 0.21],
      SELL: [0, 450, 1300, 3400],
    },
    // Partes de un resto. Como en las rocas: hard, unstable y sweet
    SECTIONS: {
      hull: { hard: 0.50, unstable: 0.03, sweet: [0.45, 0.85] },
      bay:  { hard: 0.64, unstable: 0.08, sweet: [0.50, 0.80] },
      core: { hard: 0.82, unstable: 0.20, sweet: [0.60, 0.80], rate: 0.6 },
    },
    // Refinería. yield: unidades que salen por cada una que entra. fee: parte del valor
    // que se paga. base + perUnit: segundos que tarda.
    REFINERY: {
      MAX_JOBS: 3,
      METHODS: {
        fast:     { yield: 0.58, fee: 0.05, base: 25, perUnit: 0.5 },
        standard: { yield: 0.68, fee: 0.08, base: 60, perUnit: 1.5 },
        careful:  { yield: 0.80, fee: 0.14, base: 120, perUnit: 3.5 },
      },
    },
    // Restos de naves
    WRECK_LIFE_MS: 240000,
    DERELICTS: 5,                // pecios que hay siempre a la deriva en cada zona sin ley
    // Ley: matar a un piloto sin delitos añade recompensa por tu cabeza
    CRIME_BOUNTY: 400,
    CRIME_MS: 600000,
    // Piratas de la zona sin ley
    PIRATES: 4,
    PIRATE_RESPAWN_MS: 20000,
    PIRATE_BOUNTY: 150,
  },

  // ── Artilleros de Capital (3 torretas)
  CAPITAL_GUNNER_MISSILES:       15,
  CAPITAL_GUNNER_MISSILE_COOLDOWN: 70,

  // ── Oleadas (modo solo / co-op vs IA). Editable desde el panel admin.
  //    Cada oleada: lista de tipos de nave enemiga + si es jefe (boss).
  TEAM_LIVES: 5,   // vidas compartidas del equipo en modo oleadas
  WAVES: [
    { ships: ["interceptor", "fighter"], boss: false },
    { ships: ["fighter", "fighter", "bomber"], boss: false },
    { ships: ["fighter", "bomber", "gunship"], boss: false },
    { ships: ["gunship", "bomber", "fighter", "fighter"], boss: false },
    { ships: ["capital", "gunship", "gunship", "bomber", "fighter", "fighter"], boss: true },
  ],
};

const cfgPath = path.join(__dirname, "config.json");

const isPlainObject = (v) => v && typeof v === "object" && !Array.isArray(v);

// Fusión profunda: las claves guardadas en config.json se aplican sobre los
// defaults SIN borrar claves nuevas de objetos anidados (p.ej. maxFlares por
// nave o turretHardpoints que el config.json antiguo no tenía). Los arrays
// (WAVES) se reemplazan enteros.
function deepMerge(target, source) {
  for (const key of Object.keys(source)) {
    if (isPlainObject(target[key]) && isPlainObject(source[key])) {
      deepMerge(target[key], source[key]);
    } else {
      target[key] = source[key];
    }
  }
  return target;
}

const cfg = JSON.parse(JSON.stringify(DEFAULTS));

try {
  if (fs.existsSync(cfgPath)) {
    deepMerge(cfg, JSON.parse(fs.readFileSync(cfgPath, "utf8")));
  }
} catch (e) { console.warn("config.json inválido, usando defaults"); }

cfg.save = function () {
  const data = { ...cfg };
  delete data.save;
  fs.writeFileSync(cfgPath, JSON.stringify(data, null, 2));
};

// Devuelve una copia profunda de los defaults originales (para "Resetear defaults").
// No enumerable → no se serializa en GET /config ni en save().
Object.defineProperty(cfg, "getDefaults", {
  value: () => JSON.parse(JSON.stringify(DEFAULTS)),
  enumerable: false,
});

module.exports = cfg;
