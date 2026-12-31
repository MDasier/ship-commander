# Modo Online PvPvE: hoja de ruta

Objetivo: un mundo persistente con la lógica de Star Citizen en 2D, en el que una
sesión de 20 minutos sea divertida. Los modos actuales (co-op y práctica) no cambian.

## Decisiones tomadas

| Tema | Decisión |
|---|---|
| Mundo | Un sistema de zonas conectadas por saltos rápidos |
| PvP | Zonas seguras y zonas sin ley, con reputación criminal |
| Muerte | Se pierde la carga y se paga la reparación. Las mejoras equipadas se recuperan pagando un extra opcional |
| Cuentas | Solo con Discord o Google, para no guardar más datos de los necesarios |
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
- [x] 1.16 Cabina en 3D para todas las naves del Online, con altura real y vuelo vertical
- [x] 1.17 Rocas a distintas alturas, y rocas que explotan si se abusa de la zona roja
- [x] 1.14 Láser con encendido por clic y potencia con la rueda; cada roca pide la suya
- [x] 1.15 Minerales propios de cada zona y rocas con dos vetas
- [x] 1.18 Vuelo más claro: cámara que se aleja y se adelanta, asistente de vuelo, aviso de
  roca en el rumbo, mira adelantada y más sensación de velocidad en cabina
- [x] 1.13 Tripulación: subir a la nave de un compañero y ocupar una torreta

**Terminada cuando:** en 20 minutos se puede salir, minar, saltar, sobrevivir a un
ataque, vender y comprar una mejora.

## Fase 2: cuentas y guardado

Se guardan solo el identificador del proveedor y la partida. Para activarlo hay que crear
las claves y la base de datos: pasos en `DEPLOY.md`, apartado «Cuentas».

- [x] 2.1 Acceso con Discord o Google, cerrar sesión y borrar los datos
- [x] 2.2 Guardar y recuperar el progreso (Postgres, o ficheros en local)

## Fase 3: oficios, ley y reputación

- [x] 3.1 Tablón de misiones por piloto, con tres facciones, rangos y ventajas
- [x] 3.2 Seguro de armas, criminales, multas y recompensas por jugadores en zonas sin ley
- [x] 3.3 Cazarrecompensas (objetivos con nombre) y mercenario (asaltos por oleadas y convoyes)
- [x] 3.4 Salvaging: restos tras los combates, pecios y nave Magpie
- [x] 3.5 Transporte de contenedores y carguero Mule, con segunda estación (Last Light)
- [x] 3.6 Nivel de piloto y talentos en cuatro ramas
- [x] 3.8 Mercado vivo: precios por estación que varían, bajan al vender mucho y suben por escasez
- [x] 3.9 Comercio entre estaciones, con almacén limitado y contrabando con registros
- [x] 3.10 Refinería con tres métodos y encargos que esperan en la estación
- [x] 3.11 Desguace por partes (casco, bodega y núcleo) y módulos para las naves
- [ ] 3.7 Patrullas de la Harbor Watch que persigan a los criminales

## Fase 4: trinidad y jefes

- [x] 4.1 Talentos de tanque, daño y reparación
- [x] 4.2 Nave sanadora Mender: rayo y pulso de reparación
- [x] 4.3 Amenaza y provocación: los enemigos eligen objetivo según el rol
- [x] 4.4 Grupos de hasta 4 pilotos y compañeros contratados de la IA
- [x] 4.5 The Veil y Varga, jefe con tres fases
- [x] 4.7 Mecánicas de Varga: marca, canalización, pilones, nova y rayo
- [ ] 4.6 Más jefes y botín propio

## Fase 5: mundo vivo

- [x] 5.1 Exploración: señales ocultas, escáner y bitácora
- [x] 5.2 Eventos en The Rift: convoy, tormenta solar y asalto pirata
- [x] 5.3 Tráfico civil en Dawn Harbor
- [x] 5.4 Personajes e historia principal (seis capítulos)
- [ ] 5.5 Historias secundarias por facción

Las animaciones (láseres, motores, impactos, explosiones) se mejoran dentro de cada
fase, junto a la mecánica que las usa.

## Límites de los planes gratuitos (consultados el 2026-12-30)

- **Render:** se duerme tras 15 minutos sin tráfico y tarda alrededor de un minuto en
  arrancar. El disco no es permanente, así que nada se puede guardar en ficheros. No
  permite enviar correo por SMTP (puertos 25, 465 y 587).
- **Tráfico de Render:** 5 GB de salida al mes, y los mensajes del juego cuentan. Sin tarjeta
  asociada, al agotarse se para el servicio hasta el mes siguiente; con tarjeta, cobra
  0,15 $ por GB. Medido con los mensajes comprimidos: unos 15-20 MB por hora y jugador en el
  Online (antes 275) y unos 60-85 en co-op y práctica.
- **Render Postgres:** caduca a los 30 días. Descartado.
- **Supabase:** 500 MB. Se pausa tras una semana sin uso. Descartado: sin contraseñas ni
  correos, su sistema de cuentas no hace falta.
- **Neon:** 1 GB, no se pausa por inactividad. Es la opción elegida.
