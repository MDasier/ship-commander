// Manejo de los mensajes WebSocket entrantes. handleMessage(ws, player, msg)
// recibe el mensaje ya parseado y muta el estado de la sala correspondiente.
// El ciclo de conexión (alta/baja del socket) vive en wsServer.ts.

const CFG = require("../config");
const { WORLD_PRESETS, MAX_PLAYERS, FPS } = require("../constants.ts");
const { rooms } = require("../state.ts");
const { send, broadcastRoom, broadcastRoomList, notifyPlayer } = require("./broadcast.ts");
const {
  createRoom, joinRoom, removeFromRoom, roomList, detachGunner,
} = require("../rooms/rooms.ts");
const { startGame, restartRoom } = require("../rooms/lifecycle.ts");
const { applyShipStats, killPlayer } = require("../entities/player.ts");
const { spawnPos, spawnSafePos, createAsteroids } = require("../entities/spawn.ts");
const { fireEmpPulse, dropMine, fireCapitalBeam } = require("../sim/weapons.ts");
const { setWaveBanner, TEAM_LIVES } = require("../ai/waves.ts");
const { handleOnlineMessage } = require("../online/online.ts");

// Naves elegibles en co-op y práctica (las del modo Online solo se usan allí).
const isRoomShip = (type: string): boolean =>
  !!CFG.SHIP_TYPES[type] && !CFG.SHIP_TYPES[type].onlineOnly;

// Disparo desde la cabina en el modo Online: la bala sube o baja con la mira. `flat` es lo
// que queda de su velocidad en el plano. En las partidas no hay altura.
function tilt(room: Room, shooter: Player, ship: Player, speed: number): { flat: number; z?: number; vz?: number } {
  if (!room.online) return { flat: 1 };
  const pitch = shooter.input?.fp ? Math.max(-1.2, Math.min(1.2, shooter.input.pitch ?? 0)) : 0;
  const z = ship.z ?? 0, heading = shooter.pilotingFor ? shooter.input?.targetAngle ?? ship.angle : ship.angle;
  let vz = Math.sin(pitch) * speed + (ship.vz ?? 0);
  // Ayuda vertical: si la mira pasa cerca de un enemigo, la bala corrige la altura (no el rumbo)
  let best = 0.16;
  for (const q of Object.values(room.players)) {
    if (q.dead || q.team === shooter.team) continue;
    const dx = q.x - ship.x, dy = q.y - ship.y, d = Math.hypot(dx, dy), dz = (q.z ?? 0) - z;
    const yaw = Math.atan2(dy, dx) - heading;
    const off = Math.abs(Math.atan2(Math.sin(yaw), Math.cos(yaw))) + Math.abs(Math.atan2(dz, d) - pitch);
    if (d < 1100 && off < best) { best = off; vz = dz / Math.max(1, d / (speed * Math.cos(pitch))); }
  }
  return { flat: Math.cos(pitch), z, vz };
}

function handleMessage(ws: any, player: Player, msg: any): void {
  if (handleOnlineMessage(player, rooms[player.roomId as string], msg)) return;

  if (msg.type === "getRooms") {
    send(ws, { type: "rooms", rooms: roomList() });
    return;
  }

  if (msg.type === "setName") {
    const raw = String(msg.name || "").trim();
    player.name = raw.replace(/[^\w\sÀ-ɏ\-\.]/g, "").slice(0, 16) || "Pilot";
    const room = rooms[player.roomId];
    if (room && !room.online) broadcastRoom(room, { type: "roomUpdate", room });
    return;
  }

  if (msg.type === "leaveRoom") {
    removeFromRoom(player);
    broadcastRoomList();
    return;
  }

  if (msg.type === "createRoom") {
    const room = createRoom(player.id, player.name);
    if (typeof msg.allowJoinMidGame === "boolean") room.allowJoinMidGame = msg.allowJoinMidGame;
    joinRoom(player, room);
    send(ws, { type: "roomJoined", roomId: room.id });
    broadcastRoom(room, { type: "roomUpdate", room });
    broadcastRoomList();
    return;
  }

  // Práctica en solitario: sala privada (no listada ni unible) que arranca al instante
  // con un solo jugador y un temporizador configurable.
  if (msg.type === "startSolo") {
    const room = createRoom(player.id, player.name);
    room.solo = true;
    room.name = "Práctica";
    // Tamaño de mundo
    const preset = WORLD_PRESETS[msg.size] || WORLD_PRESETS.medium;
    room.worldSize = WORLD_PRESETS[msg.size] ? msg.size : "medium";
    room.worldW = preset.w; room.worldH = preset.h;
    room.asteroids = createAsteroids(preset.asteroids, preset.w, preset.h);
    // Duración (s): >0 acota a [30, 3600]; 0 o vacío = prácticamente ilimitada
    const secs = Number(msg.durationS);
    room.durationS = (Number.isFinite(secs) && secs > 0) ? Math.min(3600, Math.max(30, secs)) : 999999;

    joinRoom(player, room);
    player.team = "green";
    if (isRoomShip(msg.shipType)) player.shipType = msg.shipType;
    send(ws, { type: "roomJoined", roomId: room.id });
    startGame(room);          // arranca ya (1 jugador); gameValid=false → sin condición de victoria

    // Modo oleadas: enemigos por rondas escaladas hasta el jefe (Capital)
    if (msg.mode === "waves") {
      room.waveMode  = true;
      room.wave      = 0;
      room.waveState = "intermission";
      room.waveTimer = 5 * FPS;     // primera oleada en ~5s
      room.teamLives = TEAM_LIVES();  // pool de vidas compartido
      setWaveBanner(room, "PREPÁRATE...", 2000);
    }

    broadcastRoomList();
    return;
  }

  if (msg.type === "joinRoom") {
    const room = rooms[msg.roomId];
    if (!room || room.solo || room.online) return;
    if (room.status === "playing" && !room.allowJoinMidGame) return;
    if (Object.keys(room.players).length >= MAX_PLAYERS) return;
    joinRoom(player, room);
    send(ws, { type: "roomJoined", roomId: room.id });
    broadcastRoom(room, { type: "roomUpdate", room });
    broadcastRoomList();

    // Mid-game spawn: inicializar el jugador directamente en partida
    if (room.status === "playing") {
      const allP = Object.values(room.players) as Player[];
      const greenCount = allP.filter(p => p.team === "green" && !p.dead).length;
      const redCount   = allP.filter(p => p.team === "red"   && !p.dead).length;
      if (player.team !== "green" && player.team !== "red") {
        player.team = greenCount <= redCount ? "green" : "red";
      }
      applyShipStats(player);
      player.dead = false;
      player.fuel = 100;
      player.vx = 0; player.vy = 0; player.angle = 0;
      player.kills = 0; player.deaths = 0;
      player.respawnsLeft = CFG.RESPAWN_COUNT ?? 3;
      player.deadAt = null; player.respawnReadyAt = 0;
      player.missileCooldown = 0; player.bulletCooldown = 0;
      const sp = spawnPos(player.team, room);
      player.x = sp.x; player.y = sp.y;
      send(ws, { type: "gameStarted" });
    }
    return;
  }

  if (msg.type === "toggleMidGameJoin") {
    const room = rooms[player.roomId];
    if (!room || room.ownerId !== player.id) return;
    room.allowJoinMidGame = !room.allowJoinMidGame;
    broadcastRoom(room, { type: "roomUpdate", room });
    broadcastRoomList();
    return;
  }

  // Modo co-op vs IA: todos los jugadores en un equipo (verde) contra oleadas de bots
  if (msg.type === "toggleCoop") {
    const room = rooms[player.roomId];
    if (!room || room.ownerId !== player.id || room.status !== "waiting") return;
    room.coopMode = !room.coopMode;
    if (room.coopMode) {
      room.enforceBalance = false;
      // Todos al equipo verde (humanos juntos contra la IA)
      Object.values(room.players).forEach((p: Player) => { p.team = "green"; });
    }
    broadcastRoom(room, { type: "roomUpdate", room });
    broadcastRoomList();
    return;
  }

  if (msg.type === "setWorldSize") {
    const room = rooms[player.roomId];
    if (!room || room.ownerId !== player.id || room.status !== "waiting") return;
    const preset = WORLD_PRESETS[msg.size];
    if (!preset) return;
    room.worldSize = msg.size;
    room.worldW    = preset.w;
    room.worldH    = preset.h;
    // Regenerar asteroides con el nuevo tamaño
    room.asteroids = createAsteroids(preset.asteroids, preset.w, preset.h);
    broadcastRoom(room, { type: "roomUpdate", room });
    broadcastRoomList();
    return;
  }

  if (msg.type === "setRoomName") {
    const room = rooms[player.roomId];
    if (!room || room.ownerId !== player.id || room.status !== "waiting") return;
    room.name = String(msg.name || "").trim().slice(0, 28) || "Nueva sala";
    broadcastRoom(room, { type: "roomUpdate", room });
    broadcastRoomList();
    return;
  }

  if (msg.type === "toggleEnforceBalance") {
    const room = rooms[player.roomId];
    if (!room || room.ownerId !== player.id || room.status !== "waiting") return;
    room.enforceBalance = !room.enforceBalance;
    broadcastRoom(room, { type: "roomUpdate", room });
    return;
  }

  if (msg.type === "ready") {
    const room = rooms[player.roomId];
    if (!room || room.status !== "waiting") return;

    player.ready = !player.ready;
    broadcastRoom(room, { type: "roomUpdate", room });

    const list = Object.values(room.players) as Player[];
    if (list.length >= 1 && list.every(p => p.ready)) {
      if (room.enforceBalance) {
        const gc = list.filter(p => p.team === "green").length;
        const rc = list.filter(p => p.team === "red").length;
        if (gc !== rc) {
          broadcastRoom(room, { type: "balanceError", green: gc, red: rc });
          return;
        }
      }
      startGame(room);
      broadcastRoomList();
    }
    return;
  }

  if (msg.type === "switchTeam") {
    const room = rooms[player.roomId];
    if (!room) return;
    if (room.coopMode) return;   // en co-op todos van juntos vs IA, sin cambio de equipo
    if (room.status === "playing") {
      if (!player.dead) return;
      player.team = player.team === "green" ? "red" : "green";
      return;
    }
    player.team   = player.team === "green" ? "red" : "green";
    player.dead   = false;
    player.hp     = 100;
    player.fuel   = 100;
    player.vx     = 0;
    player.vy     = 0;
    player.targetId = null;
    // Sincronizar equipo de todos los artilleros
    if (player.gunnerId) {
      const gunner = room.players[player.gunnerId];
      if (gunner) gunner.team = player.team;
    }
    if (player.gunnerIds) {
      player.gunnerIds.filter(Boolean).forEach((gid: string | null) => {
        const g = room.players[gid as string];
        if (g) g.team = player.team;
      });
    }
    broadcastRoom(room, { type: "roomUpdate", room });
    return;
  }

  if (msg.type === "selectShip") {
    const room = rooms[player.roomId];
    if (!room) return;
    if (!isRoomShip(msg.shipType)) return;
    const inLobby = room.status === "waiting";
    const deadInGame = room.status === "playing" && player.dead;
    if (!inLobby && !deadInGame) return;
    // Expulsar artilleros al cambiar de nave multi-crew (solo en lobby)
    if (inLobby) {
      if (player.gunnerId && player.shipType === "gunship" && msg.shipType !== "gunship") {
        const gunner = room.players[player.gunnerId];
        if (gunner) {
          gunner.pilotingFor = null; gunner.turretIndex = undefined;
          notifyPlayer(gunner.id, "notice.kickedFromTurret");   // Regla 5: avisar en lobby
        }
        player.gunnerId = null;
      }
      if (player.gunnerIds && player.shipType === "capital" && msg.shipType !== "capital") {
        player.gunnerIds.forEach((gid: string | null, idx: number) => {
          if (!gid) return;
          const g = room.players[gid];
          if (g) {
            g.pilotingFor = null; g.turretIndex = undefined;
            notifyPlayer(g.id, "notice.kickedFromTurret");      // Regla 5: avisar en lobby
          }
          player.gunnerIds![idx] = null;
        });
        player.turretAngles = {};
      }
    }
    // Si estaba muerto con una torreta reservada y ahora elige nave propia, soltar la plaza
    if (deadInGame && player.pilotingFor) detachGunner(room, player);
    player.shipType = msg.shipType;
    if (inLobby) broadcastRoom(room, { type: "roomUpdate", room });
    return;
  }

  if (msg.type === "boardShip") {
    const room = rooms[player.roomId];
    if (!room) return;
    // Permitido en el lobby, o en partida si el jugador está muerto (elige reaparecer
    // de torretero en una nave aliada con torreta libre).
    const inLobby     = room.status === "waiting";
    const deadInGame  = room.status === "playing" && player.dead;
    if (!inLobby && !deadInGame) return;

    const target = room.players[msg.targetId];
    if (!target || target.dead) return;          // no se aborda una nave destruida
    if (player.id === msg.targetId) return;
    // En partida solo se aborda una nave del propio equipo
    if (deadInGame && target.team !== player.team) return;

    // Si ya tenía una plaza reservada (o su piloto murió), liberarla antes de reasignar
    if (player.pilotingFor) detachGunner(room, player);

    if (target.shipType === "gunship") {
      if (target.gunnerId) return;
      target.gunnerId    = player.id;
      player.pilotingFor = target.id;
      if (inLobby) player.team = target.team;
    } else if (target.shipType === "capital") {
      if (!target.gunnerIds) target.gunnerIds = [null, null, null];
      const slot = target.gunnerIds.indexOf(null);
      if (slot === -1) return;  // nave llena
      target.gunnerIds[slot] = player.id;
      player.pilotingFor  = target.id;
      player.turretIndex  = slot;
      if (inLobby) player.team = target.team;
      if (!target.turretAngles) target.turretAngles = {};
    } else {
      return;
    }
    broadcastRoom(room, { type: "roomUpdate", room });
    return;
  }

  if (msg.type === "leaveShip") {
    const room = rooms[player.roomId];
    if (!room || !player.pilotingFor) return;
    detachGunner(room, player);
    broadcastRoom(room, { type: "roomUpdate", room });
    return;
  }

  if (msg.type === "input") { player.input = msg; return; }

  if (msg.type === "flare") {
    const room = rooms[player.roomId];
    if (!room || player.flaredCooldown > 0 || player.empDisabled) return;
    if ((player.flaresLeft ?? 0) <= 0) return;   // pool de bengalas agotado
    room.flare = room.flare || [];
    room.flare.push({
      id: Date.now() + Math.random(),
      x: player.x,
      y: player.y,
      life: CFG.FLARE_LIFE,
      team: player.team
    });
    player.flaredCooldown = CFG.FLARE_COOLDOWN;
    player.flaresLeft     = Math.max(0, (player.flaresLeft ?? 0) - 1);
  }

  if (msg.type === "missile") {
    const room = rooms[player.roomId];
    if (!room || player.dead) return;
    if (player.empDisabled || (player.pilotingFor && room.players[player.pilotingFor]?.empDisabled)) return;
    if (player.missileCooldown > 0) return;
    const active = room.missiles.filter((m: Missile) => m.ownerId === player.id).length;
    if (active >= (player.maxMissiles ?? CFG.MISSILE_MAX_ACTIVE)) return;

    // Artillero lanza desde la posición del piloto con ángulo de su torreta
    const origin = player.pilotingFor ? room.players[player.pilotingFor] : player;
    if (!origin || origin.dead) return;
    const fireAngle = player.pilotingFor
      ? ((origin.shipType === "capital" && origin.turretAngles)
          ? (origin.turretAngles[player.id] ?? 0)
          : (origin.turretAngle ?? 0))
      : player.angle;

    // Origen: artillero de Capital lanza desde el hardpoint de su torreta
    let mox = origin.x, moy = origin.y;
    if (player.pilotingFor && origin.shipType === "capital") {
      const slot = (origin.gunnerIds || []).indexOf(player.id);
      const hp = (CFG.SHIP_TYPES.capital.turretHardpoints || [])[slot];
      if (hp) {
        const ca = Math.cos(origin.angle), sa = Math.sin(origin.angle);
        mox = origin.x + hp[0] * ca - hp[1] * sa;
        moy = origin.y + hp[0] * sa + hp[1] * ca;
      }
    }

    room.missiles.push({
      x:        mox,
      y:        moy,
      // Hereda la velocidad de la nave lanzadora (origin) para no salir "atrás"
      // cuando la nave va rápida; luego el guiado lo acelera hasta su máximo.
      vx:       Math.cos(fireAngle) * CFG.MISSILE_SPEED_INIT + (origin.vx ?? 0),
      vy:       Math.sin(fireAngle) * CFG.MISSILE_SPEED_INIT + (origin.vy ?? 0),
      team:     player.team,
      targetId: msg.targetId,
      ownerId:  player.id,
      life:     CFG.MISSILE_LIFE,
      torpedo:  !!player.firesTorpedoes,   // Disruptor lanza torpedos (más grandes y dañinos)
    });

    player.missileCooldown = player.missileCooldownBase ?? CFG.MISSILE_COOLDOWN;
  }

  if (msg.type === "selfDestruct") {
    const room = rooms[player.roomId];
    if (!room || room.status !== "playing" || player.dead) return;
    killPlayer(player, null, "self", room);
    return;
  }

  // Suicidio de torretero (Regla 3): a diferencia de la autodestrucción, libera
  // su torreta (Regla 2/4) antes de morir, dejando la plaza libre en la nave
  // aliada viva para que pueda reabordarla o salir como nave propia.
  if (msg.type === "suicide") {
    const room = rooms[player.roomId];
    if (!room || room.status !== "playing" || player.dead) return;
    detachGunner(room, player);
    killPlayer(player, null, "self", room);
    return;
  }

  if (msg.type === "respawn") {
    const room = rooms[player.roomId];
    if (!room || room.status !== "playing" || !player.dead) return;
    if (Date.now() < (player.respawnReadyAt ?? 0)) return;
    // Vidas: en modo oleadas (co-op / solo-oleadas) hay un pool compartido del equipo;
    // en PVP normal / vuelo libre el respawn es infinito (hasta que acabe el tiempo).
    if (room.waveMode) {
      if ((room.teamLives ?? 0) <= 0) return;
      room.teamLives--;
    }
    // ¿Tiene una torreta reservada en una nave aliada viva? (eligió "ir de torretero")
    const seatPilot = player.pilotingFor ? room.players[player.pilotingFor] : null;
    const seatValid = seatPilot && !seatPilot.dead && seatPilot.team === player.team &&
      (((seatPilot.gunnerIds || []).includes(player.id)) || seatPilot.gunnerId === player.id);

    player.dead   = false;
    player.deadAt = null;

    if (seatValid) {
      // Reaparece directamente como artillero de la nave aliada
      player.team           = seatPilot.team;
      player.hp = 1; player.maxHp = 1;         // muere con el piloto
      player.shield = 0; player.maxShield = 0;
      player.maxMissiles    = CFG.GUNNER_MISSILES ?? 20;
      player.missileCooldownBase = CFG.GUNNER_MISSILE_COOLDOWN ?? 55;
      player.missileCooldown = 0; player.bulletCooldown = 0; player.turretCooldown = 0;
      player.x = seatPilot.x; player.y = seatPilot.y;
      player.vx = 0; player.vy = 0; player.angle = seatPilot.angle;
      if (seatPilot.shipType === "capital") {
        if (!seatPilot.turretAngles) seatPilot.turretAngles = {};
        seatPilot.turretAngles[player.id] = seatPilot.angle;
      }
    } else {
      // Sin reserva válida: eyectar como caza independiente (mantiene la nave elegida)
      detachGunner(room, player);
      if (!CFG.SHIP_TYPES[player.shipType]) player.shipType = "fighter";
      applyShipStats(player);
      player.vx = 0; player.vy = 0; player.angle = 0;
      player.missileCooldown = 0; player.bulletCooldown = 0;
      player.fuel = 100;
      //const rsp = spawnPos(player.team, room);
      const rsp = spawnSafePos(player.team, room);
      player.x = rsp.x; player.y = rsp.y;
    }
    return;
  }

  if (msg.type === "restartGame") {
    const room = rooms[player.roomId];
    if (!room || room.ownerId !== player.id || room.status !== "playing") return;
    if (room.solo) return;   // las salas de práctica no se reinician (se sale al lobby)
    restartRoom(room);
    broadcastRoomList();
    return;
  }

  if (msg.type === "chat") {
    const room = rooms[player.roomId];
    if (!room || room.status !== "playing") return;
    const text = String(msg.text || "").trim().slice(0, 60);
    if (!text) return;
    broadcastRoom(room, { type: "chat", name: player.name, team: player.team, text });
    return;
  }

  if (msg.type === "shoot") {
    const room = rooms[player.roomId];
    if (!room || player.dead) return;

    if (player.pilotingFor) {
      // Artillero: disparo de torreta
      const pilot = room.players[player.pilotingFor];
      if (!pilot || pilot.dead) return;
      if (pilot.empDisabled) return;   // nave apagada por EMP
      if (player.turretCooldown > 0) return;
      player.turretCooldown = CFG.TURRET_COOLDOWN;
      // Ángulo: Capital usa turretAngles por artillero; Gunship usa turretAngle único
      const fireAngle = (pilot.shipType === "capital" && pilot.turretAngles)
        ? (pilot.turretAngles[player.id] ?? 0)
        : (pilot.turretAngle ?? 0);
      // Origen de la bala: la Capital dispara desde el hardpoint de la torreta
      // (rotado con el casco); el Gunship desde el centro.
      let ox = pilot.x, oy = pilot.y;
      if (pilot.shipType === "capital") {
        const slot = (pilot.gunnerIds || []).indexOf(player.id);
        const hp = (CFG.SHIP_TYPES.capital.turretHardpoints || [])[slot];
        if (hp) {
          const ca = Math.cos(pilot.angle), sa = Math.sin(pilot.angle);
          ox = pilot.x + hp[0] * ca - hp[1] * sa;
          oy = pilot.y + hp[0] * sa + hp[1] * ca;
        }
      }
      const { flat, ...rise } = tilt(room, player, pilot, CFG.TURRET_BULLET_SPEED);
      room.bullets.push({
        ...rise,
        x: ox, y: oy,
        // Hereda la velocidad del carrier (pilot) para que la bala no se quede atrás.
        vx: Math.cos(fireAngle) * CFG.TURRET_BULLET_SPEED * flat + (pilot.vx ?? 0),
        vy: Math.sin(fireAngle) * CFG.TURRET_BULLET_SPEED * flat + (pilot.vy ?? 0),
        team: player.team, ownerId: player.id,
        damage: CFG.TURRET_DAMAGE * (player.damageMult ?? 1),
      });
    } else if (player.shipType === "capital") {
      // La Capital no dispara balas: su arma principal es el rayo cargado
      // (gestionado por los mensajes "beamCharge"). Ignorar "shoot".
      return;
    } else {
      // Piloto: disparo normal
      if (player.empDisabled) return;   // nave apagada por EMP
      if (player.bulletCooldown > 0) return;
      player.bulletCooldown = CFG.BULLET_COOLDOWN;
      const { flat, ...rise } = tilt(room, player, player, CFG.BULLET_SPEED);
      room.bullets.push({
        ...rise,
        x: player.x, y: player.y,
        // Hereda la velocidad de la nave para que no la adelante al ir rápido.
        vx: Math.cos(player.angle) * CFG.BULLET_SPEED * flat + (player.vx ?? 0),
        vy: Math.sin(player.angle) * CFG.BULLET_SPEED * flat + (player.vy ?? 0),
        team: player.team, ownerId: player.id,
        damage: player.bulletDamage ?? CFG.BULLET_DAMAGE,
      });
    }
  }

  // ── Habilidad especial (tecla X): depende del tipo de nave
  if (msg.type === "special") {
    const room = rooms[player.roomId];
    if (!room || player.dead || player.pilotingFor || player.empDisabled) return;
    if (player.shipType === "emp") {
      if ((player.empCooldown ?? 0) > 0) return;
      player.empCooldown = CFG.EMP_PULSE_COOLDOWN;
      fireEmpPulse(player, room);
    } else if (player.shipType === "interceptor") {
      if ((player.mineCooldown ?? 0) > 0) return;
      player.mineCooldown = CFG.MINE_COOLDOWN;
      dropMine(player, room);
    }
    return;
  }

  // ── Carga del rayo de la Capital (mantener pulsado para cargar, soltar para disparar)
  if (msg.type === "beamCharge") {
    const room = rooms[player.roomId];
    if (!room || player.dead || player.pilotingFor) return;
    if (player.shipType !== "capital") return;

    if (msg.charging) {
      player.beamCharging = true;
    } else {
      // Al soltar: dispara solo si está totalmente cargado Y no es una cancelación
      // (mouseleave / pérdida de foco / muerte). Así el rayo no se dispara por un
      // release involuntario.
      player.beamCharging = false;
      if (!msg.cancel && (player.beamChargeTicks ?? 0) >= CFG.CAPITAL_BEAM_CHARGE_TIME) {
        fireCapitalBeam(player, room);
      }
      player.beamChargeTicks = 0;
      player.beamCharge = 0;
    }
  }
}

module.exports = { handleMessage };
