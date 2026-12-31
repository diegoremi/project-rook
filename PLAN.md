# Project Rook — Implementation Plan

**Estado:** Draft  
**Estrategia:** Vertical slices verificables  
**Regla principal:** Implementar una sola fase por vez  
**Versión:** 0.2

---

## 1. Objetivo del plan

Construir la isla inicial de Project Rook mediante fases verticales.

La meta de [PRD §21](PRD.md#21-multijugador) es que los jugadores compartan un único Havenreach persistente. Las fases indican el orden de implementación. Los objetivos de capacidad se comprueban dentro del mismo mundo y no habilitan por sí solos trabajo de fases posteriores.

Cada fase deberá:

- Entregar una experiencia ejecutable.
- Cruzar cliente y servidor cuando corresponda.
- Incluir pruebas.
- Tener criterios de aceptación manuales.
- Poder demostrarse antes de comenzar la siguiente fase.
- Evitar implementar anticipadamente funcionalidades de fases futuras.

OpenCode deberá detenerse al completar cada fase y presentar:

1. Resumen de cambios.
2. Archivos principales modificados.
3. Comandos ejecutados.
4. Resultado de tests.
5. Instrucciones de prueba manual.
6. Deuda técnica conocida.
7. Confirmación de que no implementó fases futuras.

---

## 2. Stack técnico

### Cliente

- TypeScript.
- Phaser 3.
- Vite.
- HTML y CSS para paneles externos al canvas.
- Vitest.
- Playwright cuando existan flujos end-to-end relevantes.

### Servidor

- .NET 10.
- ASP.NET Core.
- SignalR para conexión en tiempo real.
- REST para autenticación y operaciones no relacionadas con el game loop.
- EF Core.
- PostgreSQL.
- xUnit.
- FluentAssertions.
- Testcontainers para pruebas de integración cuando se introduzca PostgreSQL.

### Herramientas

- Tiled Map Editor.
- Docker Compose.
- ESLint.
- Prettier.
- EditorConfig.
- GitHub Actions en una fase posterior.

---

## 3. Arquitectura

Se usará un monolito modular.

No se crearán microservicios.

Módulos previstos:

- Accounts.
- Characters.
- World.
- Movement.
- Combat.
- Creatures.
- Items.
- Inventory.
- NPCs.
- Trading.
- Quests.
- Progression.
- Realtime.

### 3.1 Autoridad

El servidor será autoritativo.

El cliente:

- Captura input.
- Envía intenciones.
- Renderiza snapshots y eventos.
- Mantiene estado visual temporal.

El servidor:

- Valida acciones.
- Mantiene el estado canónico.
- Ejecuta la simulación.
- Calcula combate.
- Modifica inventario.
- Guarda persistencia.
- Publica eventos a clientes relevantes.

### 3.2 Game loop

El servidor utilizará un game loop explícito.

Responsabilidades:

- Procesar comandos pendientes.
- Actualizar criaturas.
- Resolver persecuciones.
- Resolver ataques.
- Ejecutar respawns.
- Publicar cambios.

El game loop no deberá:

- Realizar consultas directas a PostgreSQL en cada tick.
- Ejecutar operaciones lentas.
- Contener lógica de interfaz.
- Depender de SignalR directamente.

### 3.3 Comunicación

Tipos de mensajes:

- Commands: intención enviada por el cliente.
- Events: hecho ocurrido en el servidor.
- Snapshots: estado necesario para sincronización inicial o recuperación.

Ejemplos:

```txt
MoveRequested
AttackRequested
ItemMoveRequested
NpcMessageSent

PlayerMoved
CreatureMoved
DamageApplied
CreatureDied
ItemAdded
QuestAdvanced
```

### 3.4 Evolución hacia un mundo compartido

El servidor .NET ya cuenta con decisiones sobre [visibilidad](docs/decisions/0002-multiplayer-synchronization-model.md), [simulación](docs/decisions/0003-game-loop-and-creature-ai.md) y [cuentas](docs/decisions/0005-accounts-and-persistence.md). La [prueba externa en dúo](docs/decisions/0014-exploration-duo.md) ejecuta otra simulación en TypeScript con WebSockets y un Durable Object de Cloudflare por sala. Sus claves de navegador y guardados SQLite pertenecen a esa sala. Ambos entornos mantienen datos separados.

**Desde ahora**, al modificar una mecánica, identificar qué entidad actúa, quién conserva el estado y qué jugadores deben recibir el resultado. Mantener las reglas de dos plazas dentro del modo dúo. Conservar sus invitaciones, reconexión y partidas guardadas mientras siga en uso. Aplicar estas pautas al trabajo solicitado sin adelantar una migración.

**Cuando se apruebe integrar la exploración en el mundo compartido**, seguir este orden dentro de las fases correspondientes.

1. **Elegir la autoridad.** Revisar qué ofrece el servidor existente y qué reglas faltan. Documentar en una decisión de arquitectura (ADR) qué servidor resolverá cada acción, cómo versionar el protocolo y cómo conservar, migrar o mantener separados los guardados anteriores. Probar la recuperación antes de cambiar el servicio activo.
2. **Separar identidad y conexión.** Distinguir cuenta, personaje, sesión y entidad del mundo. Registrar los participantes por ID. Al reconectar, reemplazar la conexión y recuperar al personaje sin duplicarlo. Mantener el grupo como relación opcional para después del MVP.
3. **Sincronizar por proximidad.** Representar zona, piso y posición. Calcular el área de interés (AOI) en el servidor. Enviar el estado inicial al entrar o resincronizar, después altas, cambios y bajas de entidades visibles. Empezar con un radio simple. Añadir un índice por sectores si las mediciones lo justifican.
4. **Resolver interacciones compartidas.** Identificar por ID a quien actúa y a su objetivo. Validar ataques, apoyo, seguimiento y recogida en el servidor. Separar inventarios privados y contenedores del mundo. Resolver una sola muerte y un único reparto por derrota, incluso con acciones simultáneas o reintentos.
5. **Verificar continuidad.** Guardar los cambios confirmados fuera del bucle de simulación. Probar la desconexión del último jugador, el reinicio y el retorno. Reconstruir los plazos necesarios sin ejecutar cada tick mientras el mundo esté vacío.

### 3.5 Escala y transiciones entre pisos

Aplicar [PRD §24.1](PRD.md#241-escala-visual-y-escaleras) en la exploración local y en dúo. Los módulos siguientes viven en `client/src/explore/`.

- `zoom.ts` calcula la escala a partir del tamaño de la ventana y la preferencia local. `scene.ts` puede desplazar el encuadre sin cambiar esa escala. A 1366 × 768 y 100 %, una casilla de 32 unidades mide aproximadamente 39 píxeles en pantalla en ambos pisos.
- Al medir el terreno compuesto en caché, tomar como referencia la textura completa de 1536 × 1024 de cada piso actual. Si `scale` es el zoom efectivo de la cámara, la casilla mide `32 * scale` píxeles de pantalla. Comprobarlo con la cuadrícula en vez de contar llamadas de dibujo por casilla.
- `frames.ts` define el tamaño y el anclaje a los pies de ambos jugadores. `stairway.ts` comparte la silueta, el último peldaño y el área interactiva. Solo cambian el interior del arco y la indicación de dirección.
- `havenreach.ts` toma el peldaño de Tiled y valida que tanto el peldaño como la llegada sean transitables. Ambas escaleras actuales miran al sur. La llegada se calcula una casilla al sur del marcador de destino. `expedition.ts` y la simulación en `duo.ts` usan esa misma regla.

Coordenadas actuales para comprobar el recorrido, en orden X, Y, Z. Los marcadores del mapa son la fuente de estas posiciones.

| Piso de destino | Último peldaño | Llegada |
| --- | --- | --- |
| Cavernas | `StairsUp` (23, 16, −1) | (23, 17, −1) |
| Havenreach | `StairsDown` (23, 13, 0) | (23, 14, 0) |

**Prueba de regresión antes de publicar cambios de cámara, mapas o escaleras**

1. Empezar en el cruce (23, 16, 0), bajar con `V`, subir con el botón y repetir pulsando los arcos. Verificar las dos llegadas y que detenerse no provoque otra transición.
2. Comparar capturas con la cuadrícula (`G`) en escritorio y en móvil vertical y horizontal. Mantener la ventana fija para cada comparación. Comprobar tamaño de casilla, personaje y arco al 80 %, 100 % y 120 %, acceso a los controles y visibilidad de ambas guaridas al entrar en escritorio al 100 %.
3. Recargar con un zoom distinto del predeterminado, comprobar el porcentaje en `H` y restablecerlo con `0` o tocando el porcentaje.
4. En dos navegadores, activar seguimiento con `P`, cruzar, combatir y volver. Comprobar que el zoom de un jugador no cambia la vista del otro y que al reconectar dentro del plazo de gracia de la sala activa (15 segundos) se conservan el piso y la posición confirmados.
5. En las cavernas, probar 667 × 375 y 844 × 390 en horizontal. Comparar la invitación y el panel de compañero mientras patrullan ambos dragones. Verificar que los controles no tapen el nombre, la vida ni el aviso de ataque de cada dragón visible y que tocar su nombre siga seleccionando el objetivo correcto. Repetir al girar la pantalla y al cambiar el zoom.

### 3.6 Aggro en las cavernas

La simulación de exploración resuelve [PRD §11.5](PRD.md#115-elección-de-objetivo-de-los-dragones-aggro) en local y en el servidor de dúo. Cada dragón conserva su propio estado temporal en `client/src/explore/dragon-aggro.ts`. El campo opcional `BattleView.aggro` comunica el ID del personaje perseguido por cada dragón o `null`. Solo la interfaz de dúo traduce al otro jugador como **Aliado**.

- **Detección.** El dragón detecta jugadores visibles a 8 casillas y puede seguirlos a una distancia de hasta 10. La guarida abarca 10 casillas alrededor del punto de aparición. Si pierde de vista al objetivo y no hay otro candidato, recuerda la última casilla vista durante 2,4 s. Salir de la guarida o del piso corta la persecución.
- **Revisión.** Cada 2 s para el Dragón y 1,5 s para el Magno, sumar el daño efectivo desde la última decisión, restar 12 puntos por casilla de distancia y dar 12 puntos extra al objetivo actual. Conservarlo en empate. Las diagonales cuentan como una casilla.
- **Provocación.** Un impacto de Torbellino con daño da prioridad al guerrero durante 2,5 s mientras siga visible y dentro de la guarida. Al vencer el plazo, volver a evaluar a los candidatos. Desde el pasillo, si el guerrero no tiene un ataque en curso ni eligió otro objetivo, se acerca al dragón que persigue al compañero.

**Prueba de regresión**

1. En dúo, bajar con `V` y dejar que el sacerdote ataque primero al Dragón. Comprobar **Tú** para el sacerdote y **Aliado** para el guerrero. Pulsar `T` desde el pasillo como guerrero y comprobar que al golpear se invierten los indicadores sin mover el cono ya marcado. Repetir con el Magno.
2. Retirarse ambos a la escalera y comprobar el regreso del dragón. En local, ordenar a la arquera que ataque al Magno desde el pasillo y verificar que entra en la guarida antes de disparar. Tras derrotarlo, comprobar que reaparece sin heredar el objetivo anterior.

### 3.7 Chat y voz de proximidad

Las etapas 1 a 3 de [PRD §22](PRD.md#22-chat-y-voz-de-proximidad) corresponden al dúo en línea de la fase 10. Las etapas 4 a 6 también se aplican a la exploración local. Mantener estas pruebas separadas del servidor .NET.

1. **Chat local.** `room-comms.ts` toma la identidad de la conexión y comprueba el piso y la distancia de Chebyshev entre casillas confirmadas. Aplicar radios de 2 para susurrar, 7 para hablar y 14 para gritar. Limpiar el texto, limitarlo a 200 caracteres cada 500 ms y confirmar la entrega al emisor. Mostrar burbujas e historial temporal con avisos del sistema.
2. **Voz opcional.** Empezar con la voz apagada. Autorizar el enlace cuando ambos la activen en el mismo piso a un máximo de 7 casillas. Revocarlo al salir del radio, usar escaleras, desactivar la voz, desconectarse o reemplazar la conexión. Ofrecer solo escucha sin micrófono, pulsación sostenida de `M` o del botón táctil y detección automática por umbral de sonido.
3. **Mezcla local.** Interpolar el volumen según la distancia y orientar la voz en estéreo. Usar ganancia 1 a 1–2 casillas y 0,85 / 0,70 / 0,50 / 0,30 / 0,15 a 3 / 4 / 5 / 6 / 7. Tras una pared, aplicar paso bajo y multiplicar por 0,35. Añadir eco leve bajo tierra. La interpolación no modifica el alcance autorizado.

**Transporte y crecimiento.** El WebSocket lleva texto y señalización. `room-sfu.ts` gestiona las sesiones de Cloudflare Realtime SFU fuera del bucle de simulación. El audio viaja exclusivamente por WebRTC al SFU, sin P2P. Si falta `SFU_APP_ID` o `SFU_APP_SECRET` como secreto del Worker, deshabilitar la voz. Mantener ambos fuera de Git y de `VITE_*`. No registrar conversaciones ni señalización. Al ampliar el mundo (§3.4), filtrar por zona, piso y área de interés, suscribir solo a las voces cercanas por ID y medir ancho de banda, latencia y coste antes de fijar un máximo simultáneo por oyente.

**Prueba de regresión.** Ejecutar las pruebas de `client` y [verificar el dúo](README.md#verify-locally) con dos perfiles. Comprobar los bordes de cada radio, el cambio de piso, la reconexión y la escritura sin activar atajos. Revisar burbujas y controles en escritorio y móvil. Probar la ausencia de secretos y la denegación del micrófono. Con el SFU configurado, confirmar audio real en ambos sentidos, silencios, panorámica, paredes y eco.

**Habitantes de Havenreach**

4. **Ambiente.** Usar los marcadores de superficie de `world/havenreach.tmj` y los identificadores de `villagers.json` para Bran (`bran`), Maren (`maren`) y Aldren (`guardian`). En `room-npcs.ts`, comprobar el movimiento confirmado y la línea de visión. Elegir al habitante más próximo entre los disponibles a 4 casillas o menos. Alternar dos frases y respetar 45 s de espera por habitante y 10 s de silencio general por oyente. No interrumpir una conversación.
5. **Conversación.** Al tocar el nombre o la figura, o pulsar `N` para elegir al más cercano, caminar hasta una casilla adyacente. Comprobar el interlocutor, la acción, el piso, la visibilidad y la distancia de cada intercambio. Aceptar temas solo en la conversación abierta y espaciar las respuestas 250 ms, permitiendo despedirse de inmediato.
6. **Guion y voz.** Mantener por habitante dos frases ambientales, dos saludos, una bienvenida de regreso, dos reacciones (heridas y victoria), dos respuestas por cada uno de los tres temas y una despedida. Priorizar vida al 50 % o menos, luego un dragón pendiente de reaparecer y después la secuencia de visitas. Preparar los 14 MP3 por voz en español antes de publicar. En `villager-audio.ts`, cargar el clip solicitado y conservar solo el último decodificado para repetirlo. Usar un canal local con atenuación, panorámica estéreo y silencio independiente. Conservar los subtítulos aunque falle el audio. No usar el micrófono ni servicios de generación en la partida.

**Integración.** En línea, anunciar `npcs: true` en la bienvenida del Worker y esperar `npc-ready` antes de enviar eventos para mantener la compatibilidad con clientes anteriores. El Worker valida cada acción a partir de la conexión activa y envía al solicitante únicamente los identificadores del NPC y de la frase. Reiniciar el diálogo y los contadores al desconectar, sin cambiar el guardado de la sala. En local, aplicar las mismas reglas a la posición y vida del personaje y al estado de los dragones de la simulación local.

**Compatibilidad de partidas.** Si una casilla ocupada por un habitante tenía objetos antes de la actualización, `Loot.restore` traslada la pila completa a la casilla libre y accesible más cercana. Preservar los huecos, las mochilas y su contenido, sin fusionar pilas. Comprobar que ambos jugadores pueden cargar la sala y recuperar sus pertenencias, y que siguen sin poder soltar objetos en casillas bloqueadas.

**Prueba de regresión de NPC**

1. Ejecutar `npm test` y `npm run check:duo` en `client` según el [README](README.md#verify-locally). Comprobar que se rechazan peticiones con identidad o posición inventadas, fuera de alcance, desde otro piso y sin conversación abierta para ese tema.
2. Con dos perfiles, acercarse de 5 a 4 casillas, detenerse y volver a entrar antes y después de los plazos. Verificar subtítulos, distancia, obstáculos y silencio en las cavernas. Hablar ambos con el mismo NPC y comprobar que cada uno recibe solo sus propias respuestas.
3. Probar los tres personajes con ratón, `N` y pantalla táctil en escritorio, móvil vertical y horizontal. Revisar nombres, retratos, lectura, selección de temas y cierre. Repetir una frase, silenciar y recargar. Comprobar que el texto funciona sin audio y que el silencio de los NPC no afecta a la voz entre jugadores.
4. Repetir temas y visitas en local y en dúo. Probar el umbral de vida y la reaparición del dragón. Reconectar y verificar que no se recuperan conversaciones ni se altera el progreso.

**Ampliaciones futuras.** Reservar la entrada de voz para una acción explícita dirigida al NPC, sin transcripción ambiental y con alternativa escrita. Mantener el comercio, la curación y las misiones fuera de este diálogo de prueba. Cualquier operación futura que cambie el progreso requiere validación del servidor y confirmación del jugador.

### 3.8 Fluidez y respuesta al movimiento

Aplicar [PRD §9.3](PRD.md#93-respuesta-al-movimiento-en-havenreach) y [§26.1](PRD.md#261-rendimiento-inicial) a la exploración de la fase 10.

- **Entrada.** En dúo, `WalkingKeys` anticipa el primer rumbo desde reposo mientras espera hasta 26 ms para combinar dos teclas. Si llega la perpendicular, sustituir la vista provisional por la diagonal y enviar un solo rumbo. Una pulsación breve debe recorrer una sola casilla libre.
- **Predicción.** `WalkView` usa una copia de `Motion` para dibujar al jugador y mover la cámara. Reutilizar rutas, obstáculos, esquinas y botas con los tiempos base de 200 ms y 300 ms. Limitar el adelanto a una casilla de Chebyshev. Corregir hacia el estado confirmado ante un bloqueo, un cambio de ruta o 650 ms sin noticias válidas de la marcha. Interpolar el seguimiento y la aproximación automática entre muestras confirmadas. Reiniciar la vista al cambiar de piso, perder el foco o desconectar.
- **Confirmación.** En la sala en línea, `command.seq` es un entero positivo creciente por conexión. Devolver el último procesado en `frame.ack` solo al emisor, incluso si el paso quedó bloqueado. Una muestra anterior a la orden pendiente no cancela la predicción. Entre dos pasos, `frame.continuing` indica que aún hay una dirección válida aunque falte la siguiente reserva. Mantener compatibles los mensajes sin estos campos.
- **Dibujo.** Usar `requestAnimationFrame` de Phaser y tiempo transcurrido real, con una meta de 60 FPS y 16,7 ms por fotograma. Conservar la simulación en línea a 20 Hz y el dúo local con SharedWorker a 40 Hz. Componer una vez por piso las capas fijas de fondo de hasta 2048 × 2048 y conservar el dibujo por capas si la textura no cabe. Mantener en vivo los elementos que se ordenan por profundidad. Reutilizar las piezas de la cola de cada dragón y animar sus articulaciones. En mapas mayores, limitar la caché por sectores y respetar el área de interés del servidor (§3.4).
- **Medición.** Con el monitor visible (`F3` o `H` → **Monitor**), calcular cada segundo los FPS y el P95 de los intervalos reales entre cuadros. Si la sala anuncia `welcome.probe`, enviar un `probe` cada 2 s y medir el RTT por el `echo` privado correspondiente. El Worker acepta como máximo uno por segundo y conexión, fuera de la simulación. Suspender las muestras al ocultar la pestaña o el monitor. Mostrar `—` cuando falte la medición.

**Prueba de regresión antes de publicar**

1. En `client`, ejecutar `npm test` y `npm run dev:duo`. Con Wrangler local activo, ejecutar `npm run check:duo` en otra terminal. Comparar ambas versiones compiladas en el mismo navegador, equipo y modo de aceleración, a 1366 × 768 y 100 %, con la pestaña visible.
2. En el cruce (23, 16, 0) y la llegada a las cavernas (23, 17, −1), dejar terminar la entrada y medir por separado reposo, seis pulsaciones alternas derecha/izquierda y dos recorridos manteniendo cada tecla unos 700 ms. Repetir con un retardo variable de 60 a 75 ms por sentido en el WebSocket local, preservando el orden de entrega. Identificar el retardo como simulado.
3. Registrar los FPS, el P95 y los intervalos mayores de 33,4 ms por escenario. Para medir la respuesta, tomar una muestra por cuadro tras centrar la cámara. Comparar el tiempo desde `keydown` hasta el primer cambio de posición del personaje, de la cámara y de la posición confirmada. Contar avances por casilla, retrocesos y error final al detenerse. Separar estas mediciones del RTT.
4. Comprobar diagonales, esquinas bloqueadas, botas, clic, toque, seguimiento, combate y una pausa de red superior a 650 ms. Verificar que al reconectar se recupera la posición confirmada. Repetir §3.5 en escritorio y móvil con el monitor visible y oculto. Revisar profundidad, colas y avisos de ambos dragones.

**Referencia del 31 de diciembre de 2026**

Chromium sin interfaz ni GPU, Canvas 2D, CPU virtual AMD EPYC 9V74, 1366 × 768, zoom al 100 %, Wrangler local y monitor oculto. Se comparó la versión `157b2bb` con tres pasadas de la nueva versión. Cada pasada incluye seis pulsaciones por piso con 60–75 ms de retardo simulado por sentido. Se muestran las medianas por pasada para FPS y P95, y por pulsación para los tiempos de respuesta.

| Piso | FPS antes → ahora | P95 antes → ahora | Primer movimiento del personaje y la cámara | Primer movimiento confirmado ahora |
| --- | --- | --- | --- | --- |
| Plaza | 59,7 → 59,7 | 19,3 → 16,9 ms | 227 → 5 ms | 198 ms |
| Cavernas | 52,6 → 60,0 | 22,9 → 17,1 ms | 239 → 7 ms | 201 ms |

El primer movimiento se mide dentro del juego, antes de presentar la imagen en la pantalla física. El movimiento pasó de 4 a 13 avances visuales por casilla. En las tres pasadas con pulsaciones y retardo hubo 5 intervalos superiores a 33,4 ms en la plaza y 1 en las cavernas. Se observaron cero retrocesos y cero píxeles de error final. Una interrupción de 880 ms confirmó el límite de una casilla y la recuperación al reconectar.

Dos comprobaciones adicionales con monitor visible dieron 60 FPS al caminar en los dos pisos, una a 844 × 390 con móvil emulado y otra a 1366 × 768 con un segundo jugador conectado por WebSocket en modo seguimiento. Los resultados dependen del equipo y la carga. Queda pendiente contrastarlos en teléfonos físicos.

---

## 4. Estructura inicial del repositorio

```txt
project-rook/
├── AGENTS.md
├── PRD.md
├── PLAN.md
├── README.md
├── .editorconfig
├── .gitignore
├── docker-compose.yml
├── opencode.json
├── client/
│   ├── package.json
│   ├── vite.config.ts
│   ├── src/
│   │   ├── game/
│   │   │   ├── scenes/
│   │   │   ├── entities/
│   │   │   ├── networking/
│   │   │   ├── input/
│   │   │   └── rendering/
│   │   ├── ui/
│   │   ├── application/
│   │   └── main.ts
│   └── tests/
├── server/
│   ├── ProjectRook.sln
│   ├── src/
│   │   ├── ProjectRook.Api/
│   │   ├── ProjectRook.Game/
│   │   ├── ProjectRook.Domain/
│   │   ├── ProjectRook.Infrastructure/
│   │   └── ProjectRook.Contracts/
│   └── tests/
│       ├── ProjectRook.UnitTests/
│       └── ProjectRook.IntegrationTests/
├── content/
│   ├── maps/
│   ├── creatures/
│   ├── items/
│   ├── npcs/
│   ├── quests/
│   └── loot/
└── docs/
    ├── architecture/
    ├── decisions/
    └── testing/
```

No deberán crearse proyectos adicionales sin una necesidad concreta.

---

# FASE 0 — Walking Skeleton

## Objetivo

Demostrar que cliente, servidor y suite de tests pueden ejecutarse.

## Experiencia entregada

El usuario abre el navegador y ve una pantalla de Project Rook que muestra el estado de conexión con el servidor.

## Alcance

- Crear el monorepo.
- Crear cliente Phaser + TypeScript + Vite.
- Crear solución .NET.
- Crear API.
- Crear endpoint `GET /health`.
- Crear SignalR Hub.
- Conectar el cliente al Hub.
- Mostrar:
  - `Connecting`.
  - `Connected`.
  - `Disconnected`.
- Crear una escena vacía de Phaser.
- Agregar lint y format.
- Agregar tests mínimos.
- Crear README con comandos locales.
- Crear Docker Compose únicamente si es necesario para servicios externos.

## No incluir

- PostgreSQL.
- Login.
- Personajes.
- Movimiento.
- Mapas reales.
- Combate.

## Criterios de aceptación

- `dotnet test` pasa.
- Tests del cliente pasan.
- El servidor inicia.
- El cliente inicia.
- `/health` responde correctamente.
- El navegador muestra conexión activa.
- Al detener el servidor, el cliente indica desconexión.
- No existen warnings evitables.

## Prueba manual

1. Iniciar servidor.
2. Iniciar cliente.
3. Abrir navegador.
4. Confirmar estado conectado.
5. Detener servidor.
6. Confirmar estado desconectado.

---

# FASE 1 — Entrar y explorar

## Objetivo

Permitir que un jugador invitado entre al mundo y se mueva por una zona pequeña.

## Experiencia entregada

El jugador abre el juego, pulsa `Enter World`, aparece en Harbor Village y puede caminar.

## Alcance

- Crear un mapa original pequeño en Tiled.
- Cargar mapa y tileset placeholder.
- Implementar colisiones.
- Crear sesión temporal de invitado.
- Crear entidad Player en memoria.
- Implementar movimiento ortogonal.
- Validar movimiento en el servidor.
- Emitir `PlayerMoved`.
- Renderizar al jugador.
- Agregar cámara centrada.
- Mostrar coordenadas de debug.
- Reconectar creando una nueva sesión temporal.

## Reglas

- El cliente no podrá modificar directamente la posición canónica.
- El mapa deberá cargarse desde un formato documentado.
- Las colisiones deberán validarse en el servidor.
- Solo habrá un nivel de altura.

## No incluir

- Otros jugadores visibles.
- Chat.
- Base de datos.
- Combate.
- Inventario.
- NPC.

## Criterios de aceptación

- El jugador entra en una posición válida.
- WASD y flechas permiten moverse.
- No puede atravesar paredes.
- No puede salir del mapa.
- El servidor registra movimientos inválidos sin caerse.
- El cliente refleja la posición confirmada por el servidor.
- Tests unitarios cubren validación de movimiento.

## Prueba manual

- Recorrer toda la zona.
- Intentar atravesar cada tipo de colisión.
- Mantener una tecla presionada.
- Desconectar y volver a entrar.
- Enviar manualmente un movimiento inválido y comprobar que se rechaza.

---

# FASE 2 — Dos jugadores y chat local

## Objetivo

Validar el núcleo multijugador antes de agregar sistemas complejos.

## Experiencia entregada

Dos navegadores pueden entrar al mismo mundo, verse, moverse y hablar. Dos es el mínimo para comprobar la interacción. La prueba de capacidad incluye más participantes.

## Alcance

- Sincronizar aparición de jugadores.
- Sincronizar movimiento.
- Eliminar jugadores desconectados.
- Implementar áreas de interés simples.
- Implementar chat local.
- Mostrar nombre sobre el personaje.
- Mostrar mensajes en panel de chat.
- Rate limiting básico.
- Sanitización de mensajes.
- Identificador visual distinto para cada sesión.

## No incluir

- Cuentas persistentes.
- Combate.
- Private messages.
- Channels.
- Friends.

## Criterios de aceptación

- Dos clientes se ven mutuamente.
- El movimiento se actualiza en ambos.
- Al cerrar un cliente, desaparece del otro.
- El chat local funciona.
- Los mensajes fuera de rango no se reciben.
- El spam excesivo se limita.
- Diez clientes locales pueden conectarse al mismo mundo, moverse y cruzar el límite de visibilidad sin errores.

## Prueba manual

- Abrir dos ventanas.
- Mover ambos personajes.
- Hablar estando cerca.
- Alejarse y confirmar que el mensaje ya no llega.
- Cerrar una ventana.
- Confirmar que el personaje desaparece.

---

# FASE 3 — Primera criatura y combate

## Objetivo

Crear un ciclo completo de combate en tiempo real.

## Experiencia entregada

El jugador encuentra una criatura, la selecciona, combate, recibe daño, la mata y obtiene experiencia temporal.

## Contenido inicial

Criatura provisional:

```txt
Name: Cave Beetle
Level: 1
Behavior: Wander, detect, chase, attack, return
```

## Alcance

- Crear definición de criatura mediante datos.
- Crear sistema de spawn.
- Crear IA mínima.
- Crear target selection.
- Crear ataque melee.
- Crear health.
- Crear damage events.
- Crear muerte.
- Crear respawn.
- Crear experiencia en memoria.
- Mostrar health bars.
- Mostrar floating damage.
- Mostrar battle list mínima.

## Reglas

- El servidor calcula todo el daño.
- Una criatura no podrá atacar desde fuera de rango.
- Una criatura tendrá una zona máxima de persecución.
- Un enemigo muerto no podrá recibir daño.
- La experiencia solo se otorgará una vez.

## No incluir

- Loot.
- Inventario.
- Equipamiento.
- Persistencia.
- Skills.
- Ataques mágicos.

## Criterios de aceptación

- La criatura camina.
- Detecta al jugador.
- Persigue al jugador.
- Ataca en rango.
- El jugador puede atacarla.
- La criatura muere una sola vez.
- La experiencia se asigna una sola vez.
- La criatura reaparece.
- Dos jugadores pueden atacar la misma criatura sin corromper el estado.
- Un tercer observador cercano ve la misma vida, muerte y reaparición. Incorporarse al combate no crea otra criatura.
- Las fórmulas tienen tests unitarios.

## Prueba manual

- Combatir una criatura.
- Escapar de su zona.
- Matarla.
- Esperar su respawn.
- Atacarla con dos jugadores.
- Intentar atacar un ID inexistente.

---

# FASE 4 — Loot, inventario y equipamiento

## Objetivo

Completar el ciclo de recompensa del combate.

## Experiencia entregada

El jugador mata una criatura, abre su cuerpo, recoge objetos, los guarda y equipa un arma.

## Alcance

- Crear catálogo de items mediante datos.
- Crear loot tables.
- Crear cadáver como contenedor temporal.
- Crear slots de equipamiento.
- Crear backpack.
- Mover objetos entre contenedores.
- Recoger objetos.
- Equipar y desequipar.
- Crear stacks.
- Mostrar inventario.
- Mostrar equipo.
- Modificar combate según arma.
- Proteger operaciones contra duplicación.
- Mantener estado en memoria.

## Items iniciales

- Rusty Sword.
- Wooden Shield.
- Cloth Tunic.
- Beetle Shell.
- Copper Coin.
- Small Health Flask.
- Worn Backpack.

## No incluir

- PostgreSQL.
- Shops.
- Trade entre jugadores.
- Capacidad por peso, salvo que sea necesaria para el modelo.

## Criterios de aceptación

- El cadáver contiene loot generado por el servidor.
- Un objeto no puede recogerse dos veces.
- Los stacks se combinan correctamente.
- Los stacks pueden dividirse.
- No existen ciclos de contenedores.
- Equipar un arma modifica el ataque.
- Dos jugadores no pueden duplicar el mismo loot.
- Ante recogidas simultáneas, el servidor confirma un único destino para el objeto y actualiza el contenedor compartido sin divulgar las mochilas privadas.
- Las operaciones críticas tienen tests.

## Prueba manual

- Matar varias criaturas.
- Abrir cadáveres.
- Recoger monedas.
- Combinar stacks.
- Equipar espada y escudo.
- Intentar mover un objeto a un slot inválido.
- Intentar recoger simultáneamente el mismo objeto.

---

# FASE 5 — Cuentas y persistencia

## Objetivo

Permitir que el progreso sobreviva a la desconexión.

## Experiencia entregada

El jugador crea una cuenta y un personaje, juega, se desconecta y continúa con el mismo inventario y progreso.

## Alcance

- Agregar PostgreSQL.
- Agregar EF Core.
- Crear migraciones.
- Crear Account.
- Crear Character.
- Crear registro.
- Crear login.
- Crear autenticación segura.
- Crear selección y creación de personaje.
- Persistir:
  - Posición segura.
  - Salud.
  - Experiencia.
  - Nivel.
  - Inventario.
  - Equipamiento.
- Guardar al desconectar.
- Crear guardado periódico.
- Manejar desconexiones inesperadas.
- Agregar tests de integración con base real en contenedor.

## Reglas

- No guardar en cada tick.
- No almacenar contraseñas en texto plano.
- No devolver entidades de EF directamente.
- No permitir dos sesiones activas del mismo personaje inicialmente.
- Las migraciones deberán versionarse.

## Criterios de aceptación

- Registro y login funcionan.
- El nombre del personaje es único.
- El inventario persiste.
- El equipo persiste.
- El nivel y la experiencia persisten.
- Una caída de conexión no duplica objetos.
- Tras cerrar todas las sesiones y reiniciar el servidor, el personaje recupera el progreso confirmado desde otro dispositivo con su cuenta.
- Las migraciones crean la base desde cero.
- Los tests de integración pasan.

## Prueba manual

- Crear cuenta.
- Crear personaje.
- Obtener objetos.
- Desconectarse.
- Reiniciar servidor.
- Volver a entrar.
- Confirmar el mismo progreso.

---

# FASE 6 — NPC, tiendas y economía

## Objetivo

Crear interacción social con el mundo y uso del dinero.

## Experiencia entregada

El jugador habla con un NPC, consulta productos, compra equipo y vende loot.

## Alcance

- Crear entidades NPC.
- Crear diálogos por palabras clave.
- Crear sesiones de conversación.
- Crear NPC merchant.
- Comprar objetos.
- Vender objetos.
- Validar distancia.
- Validar precio.
- Validar dinero.
- Persistir transacciones.
- Crear mensajes claros de error.
- Definir NPC y tiendas mediante datos.

## NPC iniciales

- Harbor Keeper.
- Equipment Merchant.
- Healer.
- Island Warden.

## Criterios de aceptación

- `hi` inicia conversación.
- El NPC responde a palabras clave.
- El NPC no interactúa desde lejos.
- Comprar descuenta dinero y entrega el objeto una sola vez.
- Vender elimina el objeto y entrega dinero una sola vez.
- Reiniciar servidor no revierte una compra confirmada.
- Los casos de concurrencia relevantes están cubiertos.

## Prueba manual

- Hablar con un NPC.
- Preguntar por mercancías.
- Comprar.
- Vender.
- Intentar comprar sin dinero.
- Alejarse durante la conversación.
- Enviar dos compras simultáneas.

---

# FASE 7 — Primera misión completa

## Objetivo

Crear una misión de principio a fin.

## Experiencia entregada

El jugador acepta una misión, combate criaturas, reúne objetos, vuelve al NPC y recibe una recompensa.

## Misión

**Cellar Infestation**

Flujo:

1. Hablar con Harbor Keeper.
2. Preguntar por trabajo.
3. Aceptar limpiar los Old Cellars.
4. Conseguir cinco Beetle Shells.
5. Entregarlas.
6. Recibir monedas y equipo.
7. Desbloquear una puerta o acceso.

## Alcance

- Crear definiciones de quests mediante datos.
- Crear estados de quest.
- Crear objetivos de recolección.
- Integrar inventario.
- Integrar NPC.
- Entregar recompensa.
- Persistir progreso.
- Mostrar quest log básico.
- Evitar reclamar recompensa dos veces.

## Criterios de aceptación

- La misión puede aceptarse.
- El progreso se guarda.
- Los objetos requeridos se consumen.
- La recompensa se entrega una vez.
- El acceso se desbloquea.
- Desconectarse no pierde el progreso.
- No es posible completar la misión sin requisitos.

## Prueba manual

- Completar la misión normalmente.
- Desconectarse a mitad.
- Intentar entregar con cuatro objetos.
- Intentar cobrar dos veces.
- Comprobar el acceso desbloqueado.

---

# FASE 8 — Progresión, skills, muerte y nivel 8

## Objetivo

Completar el ciclo de crecimiento y riesgo.

## Experiencia entregada

El jugador desarrolla skills, sube de nivel, puede morir, reaparece y progresa hasta nivel 8.

## Alcance

- Crear tabla de experiencia.
- Implementar level up.
- Implementar skills:
  - Sword.
  - Axe.
  - Club.
  - Distance.
  - Shielding.
- Integrar skills con combate.
- Implementar muerte del personaje.
- Implementar respawn.
- Implementar pérdida moderada de experiencia.
- Proteger niveles iniciales.
- Agregar capacidad y peso.
- Mostrar progreso en UI.
- Persistir todo.

## Criterios de aceptación

- La experiencia necesaria aumenta por nivel.
- Subir de nivel modifica estadísticas.
- Los skills avanzan según acciones.
- Morir termina correctamente el combate.
- El personaje reaparece en la ciudad.
- Se aplica una penalización consistente.
- El jugador puede llegar a nivel 8.
- Todos los cálculos importantes tienen tests deterministas.

## Prueba manual

- Subir varios niveles.
- Avanzar skill.
- Morir.
- Confirmar penalización.
- Desconectarse después de morir.
- Llegar a nivel 8.

---

# FASE 9 — Havenreach completa

## Objetivo

Convertir los sistemas existentes en una isla inicial coherente y terminable.

## Experiencia entregada

Un jugador nuevo puede completar Havenreach desde nivel 1 hasta nivel 8.

## Alcance

- Construir mapa completo original.
- Agregar las áreas previstas.
- Agregar variedad de criaturas.
- Agregar equipo progresivo.
- Crear varias tiendas.
- Crear cadena principal.
- Crear misiones secundarias.
- Crear accesos bloqueados.
- Crear Sunken Ruins.
- Crear enemigo final.
- Crear misión de salida.
- Agregar tutorial contextual mínimo.
- Ajustar economía y experiencia.
- Mejorar UI.
- Agregar efectos visuales.
- Agregar sonidos opcionales.
- Realizar pruebas de recorrido completo.

## Cantidad objetivo inicial

- 1 ciudad.
- 5 zonas de aventura.
- 8 a 12 tipos de criatura.
- 30 a 50 tipos de item.
- 8 a 12 NPC.
- 1 cadena principal.
- 4 a 8 misiones secundarias.
- 1 enemigo final.

## Criterios de aceptación

- Un personaje nuevo puede completar la isla.
- No existen bloqueos de progresión.
- La economía permite comprar equipo razonable.
- Se puede alcanzar nivel 8 sin grinding excesivo.
- El enemigo final puede derrotarse con preparación adecuada.
- La salida requiere nivel 8 y misión final.
- El recorrido completo se prueba desde una base vacía.
- El contenido no usa propiedad intelectual copiada.

---

# FASE 10 — Hardening y despliegue inicial

## Objetivo

Preparar una versión jugable para pruebas externas pequeñas.

## Alcance

- CI con GitHub Actions.
- Build reproducible.
- Dockerfiles.
- Configuración por ambientes.
- Logs estructurados.
- Métricas básicas.
- Health checks.
- Rate limiting.
- Backups de PostgreSQL.
- Manejo de errores consistente.
- Pruebas de carga básicas.
- Despliegue en un único servidor o plataforma sencilla.
- Documentación de operaciones.

## No incluir

- Kubernetes.
- Microservicios.
- Autoescalado complejo.
- Kafka.
- Redis obligatorio.
- Infraestructura multi-región.

## Criterios de aceptación

- El pipeline compila y prueba.
- Puede desplegarse desde cero.
- La exploración supera el recorrido visual de [§3.5](#35-escala-y-transiciones-entre-pisos) cuando cambian la cámara, los mapas o las escaleras.
- Veinte jugadores activos comparten un mundo con 100 criaturas activas y cumplen el objetivo local de PRD §26.1. La prueba externa en dúo se evalúa por separado.
- El servidor se recupera limpiamente.
- Existe procedimiento de backup y restauración.
- Los secretos están fuera del repositorio.

---

## 5. Estrategia de pruebas

### Unit tests

Usar para:

- Fórmulas de daño.
- Experiencia.
- Progresión de skills.
- Colisiones.
- Loot.
- Stacks.
- Equipamiento.
- Quest transitions.
- Precios.
- Penalización de muerte.

### Integration tests

Usar para:

- Persistencia.
- Login.
- Creación de personajes.
- Inventario.
- Compras.
- Misiones.
- Reconexión.
- Transacciones.

### Realtime tests

Usar para:

- Conexión SignalR.
- Movimiento.
- Eventos de jugadores.
- Combate.
- Desconexión.
- Sincronización.

### Pruebas de capacidad

Cada escalón mide personajes activos a la vez en **un mismo mundo**. Las pruebas de salas privadas sirven para verificar el modo dúo por separado.

| Escalón | Escenario y criterio de avance |
| --- | --- |
| 10 jugadores | Entrar por separado, moverse y reunirse. Verificar visibilidad, cambios de piso cuando estén disponibles y chat de proximidad. |
| 20 jugadores y 100 criaturas activas | Objetivo local del MVP. Probar exploración dispersa y combate concentrado, disputa de botín, salidas y reconexiones. Comprobar estabilidad del tick y consistencia de los resultados. |
| 50 jugadores | Después del MVP, repetir ambos escenarios y medir el efecto de la densidad sobre la simulación y el tráfico de cada cliente. |
| 100 o más jugadores | Aumentar la carga por pasos. Reunir a los jugadores en una zona concurrida y después dispersarlos. Verificar los límites sostenidos de latencia, recursos y coste antes de ampliar el acceso. |

- **Antes de probar**, fijar la duración, la frecuencia de acciones, el intervalo del tick y los límites de latencia y coste para el entorno elegido.
- **Durante la prueba**, registrar versión, entorno, jugadores y criaturas activos, duración del tick y latencia entre acción y confirmación (p95 y p99), tráfico por cliente, desconexiones, errores y consumo de recursos.
- **Para avanzar**, comprobar que se cumplen los límites acordados y que no hay retraso acumulado, pérdida de progreso, duplicación de recompensas ni exposición de inventarios ajenos.

Si falla un escalón, identificar el cuello de botella y repetir la misma prueba tras corregirlo. Para la primera validación basta una autoridad de simulación. Se puede evaluar un Durable Object por mundo o el servidor .NET con SignalR y PostgreSQL. Cambiar de alojamiento, dedicar un servidor o distribuir la simulación por regiones requerirá mediciones y una ADR. Si se divide el trabajo por regiones, cada entidad tendrá una sola autoridad al cruzar el límite y los jugadores seguirán compartiendo el mundo.

### End-to-end

Agregar solamente cuando exista un flujo estable.

Flujos prioritarios:

1. Login y entrada al mundo.
2. Matar criatura y recoger loot.
3. Comprar un item.
4. Completar una quest.
5. Desconectar y continuar.

---

## 6. Reglas de avance entre fases

No comenzar una fase hasta que:

- La fase actual cumpla sus criterios.
- Los tests pasen.
- La prueba manual haya sido documentada.
- Los errores conocidos estén registrados.
- El usuario haya aceptado continuar.

Cuando algo de una fase futura sea necesario para la arquitectura actual:

1. Crear la abstracción mínima.
2. No implementar la funcionalidad futura.
3. Documentar la decisión.
4. Continuar con la fase actual.

---

## 7. Decisiones que deben registrarse como ADR

Crear un ADR cuando se decida:

- Formato del mapa.
- Frecuencia del game tick.
- Modelo de sincronización.
- Estrategia de persistencia.
- Modelo de inventario.
- Distribución de experiencia.
- Propiedad del loot.
- Política de reconexión.
- Estrategia de guardado.
- Modelo de quests.
- Elección del servidor que mantendrá el estado del mundo y tratamiento de las partidas existentes.
- Distribución de la simulación entre regiones, si las mediciones la justifican.

Formato:

```txt
Context
Decision
Consequences
Alternatives considered
```

---

## 8. Cómo retomar el trabajo

Identificar el modo y la fase que corresponden a la solicitud, contrastando el [README](README.md), las decisiones vigentes y las pruebas existentes. La exploración en dúo forma parte de las pruebas externas de la fase 10. Su despliegue no acredita que se hayan cumplido todos los criterios del MVP.

En cada cambio pertinente, revisar la sección 3.4 y las [reglas de desarrollo](AGENTS.md#56-shared-world-compatibility). El siguiente objetivo de capacidad es validar 20 jugadores con 100 criaturas en el mismo mundo, tras comprobar el escalón de 10. Iniciar ese trabajo solo cuando se solicite.
