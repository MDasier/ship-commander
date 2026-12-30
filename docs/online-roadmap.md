# Modo Online PvPvE: hoja de ruta

Objetivo: un mundo persistente con la lógica de Star Citizen en 2D, en el que una
sesión de 20 minutos sea divertida. Los modos actuales (co-op y práctica) no cambian.

## Decisiones tomadas

| Tema | Decisión |
|---|---|
| Mundo | Un sistema de zonas conectadas por saltos rápidos |
| PvP | Zonas seguras y zonas sin ley, con reputación criminal |
| Muerte | Se pierde la carga y se paga la reparación. Las mejoras equipadas se recuperan pagando un extra opcional |
| Cuentas | Discord, o email y contraseña, con 2FA |
| Primera actividad | Minar → vender → mejorar la nave |
| Roles | Nave especializada más talentos del piloto. Una nave de combate no mina y una minera no hace salvaging |
| Naves nuevas | Minera, salvager, sanadora y carguero, con nombres propios |
| Coste | Todo en planes gratuitos por ahora |

## Fase 1: volar y minar (sin cuentas)

El progreso vive en memoria y se pierde al reiniciar el servidor.

- [x] 1.1 Zona online: sala permanente, sin temporizador ni condición de victoria
- [x] 1.2 Red: enviar a cada jugador solo lo cercano, y los asteroides una sola vez
- [x] 1.3 Botón **Online** el primero del menú, a doble fila y destacado
- [x] 1.4 Estación en zona segura: acoplar, vender, reparar y cambiar de nave
- [x] 1.5 Nave minera: modelo, láser de minado con animación, minerales y bodega
- [x] 1.6 Segunda zona, sin ley y con mejor mineral, y salto de menos de 5 segundos
- [x] 1.7 Piratas que patrullan la zona sin ley y atacan a quien lleva carga
- [x] 1.8 Muerte: pérdida de carga, coste de reparación y reaparición en la estación
- [x] 1.9 Primera mejora comprable, para cerrar el ciclo
- [x] 1.10 Vista de cabina en primera persona, para minar y para usar una torreta
- [ ] 1.11 Ajustes de ritmo y economía tras las primeras pruebas
- [x] 1.12 Ficha de cada roca con mineral, precio y valor, y tabla de precios
- [ ] 1.13 Tripulación: subir a la nave de un compañero y ocupar una torreta

**Terminada cuando:** en 20 minutos se puede salir, minar, saltar, sobrevivir a un
ataque, vender y comprar una mejora.

## Fase 2: cuentas y guardado (se hace la última, después de la fase 5)

El hangar, las naves en propiedad y la recuperación de mejoras ya funcionan en memoria
desde la fase 1. Aquí falta que el progreso se conserve entre sesiones.

- [ ] 2.1 Base de datos y acceso con Discord o con email y contraseña
- [ ] 2.2 2FA y recuperación de cuenta
- [ ] 2.3 Guardar créditos, naves, carga y mejoras

## Fase 3: oficios, ley y reputación

- [ ] 3.1 Tablón de misiones con recompensa y reputación por facción
- [ ] 3.2 Reputación criminal, patrullas de seguridad y recompensas por jugadores
- [ ] 3.3 Cazarrecompensas y mercenario
- [ ] 3.4 Salvaging: restos tras los combates y nave salvager
- [ ] 3.5 Transporte de mercancías y carguero

## Fase 4: trinidad y jefes

- [ ] 4.1 Talentos de piloto: Tank, Heal y DPS
- [ ] 4.2 Nave sanadora: rayo de reparación y recarga de escudos aliados
- [ ] 4.3 Amenaza: los enemigos eligen objetivo según el rol, no solo por cercanía
- [ ] 4.4 Grupos, oleadas y jefes con fases dentro del mundo

## Fase 5: mundo vivo

- [ ] 5.1 Exploración: señales, pecios y zonas ocultas
- [ ] 5.2 Eventos del sistema: convoyes, asaltos y tormentas
- [ ] 5.3 Personajes e historias por facción

Las animaciones (láseres, motores, impactos, explosiones) se mejoran dentro de cada
fase, junto a la mecánica que las usa.

## Límites de los planes gratuitos (consultados el 2026-12-30)

- **Render:** se duerme tras 15 minutos sin tráfico y tarda alrededor de un minuto en
  arrancar. El disco no es permanente, así que nada se puede guardar en ficheros. No
  permite enviar correo por SMTP (puertos 25, 465 y 587).
- **Render Postgres:** caduca a los 30 días. Descartado.
- **Supabase:** 500 MB, con sistema de cuentas incluido. Se pausa tras una semana sin
  uso. Es la opción propuesta, para no programar a mano contraseñas y 2FA. Antes de
  empezar la fase 2 hay que confirmar Discord, 2FA y el límite de correos.
- **Neon:** 1 GB, no se pausa por inactividad. Es la alternativa.
