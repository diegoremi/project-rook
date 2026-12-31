# Project Rook — Product Requirements Document

**Estado:** Draft  
**Producto:** MMORPG 2D inspirado en la experiencia clásica de una isla inicial  
**Nombre provisional del mundo:** Havenreach  
**Plataforma inicial:** Navegador de escritorio  
**Versión:** 0.2

---

## 1. Visión

Project Rook será un MMORPG 2D basado en tiles, inspirado en la sensación de exploración, progresión y peligro de los MMORPG clásicos.

La primera entrega será una isla inicial autosuficiente llamada **Havenreach**. El jugador comenzará como un aventurero sin especialización, aprenderá los sistemas fundamentales del juego, completará misiones, combatirá criaturas, obtendrá equipo y alcanzará el nivel 8.

**Havenreach será un único mundo persistente.** Dos personajes que lleguen por separado a la misma plaza podrán encontrarse. Si uno derrota a un dragón, quien llegue después a esa caverna deberá esperar la misma reaparición. La meta a largo plazo es reunir a 100 o más jugadores simultáneos en ese mundo.

Al completar la isla, el personaje estará preparado para viajar al continente principal, que quedará fuera del alcance inicial del proyecto.

El objetivo no es reproducir Tibia de forma exacta. El proyecto recreará algunos de sus principios de diseño:

- Mundo basado en tiles.
- Movimiento deliberado y preciso.
- Combate persistente en tiempo real.
- Progresión mediante experiencia y uso de habilidades.
- Criaturas que reaparecen en el mundo.
- Botín físico que puede recogerse.
- Inventario basado en contenedores.
- NPC con diálogo mediante palabras clave.
- Misiones integradas al mundo.
- Riesgo real al morir.
- Interacción entre varios jugadores.

Todo el contenido visual, narrativo y geográfico deberá ser original.

---

## 2. Objetivos del producto

### 2.1 Objetivo principal

Crear una isla inicial completamente jugable que permita validar el núcleo técnico y jugable de un MMORPG 2D antes de construir un continente mayor.

### 2.2 Objetivos secundarios

- Permitir probar el proyecto después de cada fase de desarrollo.
- Validar movimiento, combate, persistencia y multijugador desde etapas tempranas.
- Mantener una arquitectura sencilla que pueda evolucionar.
- Crear herramientas y formatos que permitan agregar contenido sin modificar constantemente el código.
- Mantener el servidor como autoridad sobre el estado del juego.
- Permitir jugar desde un navegador sin instalar un cliente nativo.

### 2.3 Objetivos de aprendizaje

El proyecto también servirá para practicar:

- Desarrollo de videojuegos con Phaser.
- Comunicación en tiempo real con WebSockets.
- Servidores autoritativos.
- Simulación mediante game ticks.
- Persistencia con EF Core y PostgreSQL.
- Diseño de sistemas de inventario y combate.
- Arquitectura modular en .NET.
- Pruebas unitarias, de integración y end-to-end.
- Desarrollo asistido por agentes mediante OpenCode.

---

## 3. Restricciones de propiedad intelectual

Project Rook podrá inspirarse en mecánicas generales de MMORPG clásicos, pero no deberá incluir:

- El mapa de Rookgaard.
- Sprites extraídos de Tibia.
- Sonidos extraídos de Tibia.
- Textos o diálogos copiados.
- Misiones copiadas literalmente.
- Nombres propios de ciudades, NPC, objetos o criaturas distintivas.
- Logotipos, fuentes o elementos de interfaz copiados.
- Archivos obtenidos mediante extracción del cliente original.

Todos los mapas, diálogos, nombres, sprites, sonidos y misiones deberán ser originales o proceder de recursos con una licencia compatible.

Durante el desarrollo se permitirán placeholders básicos creados específicamente para el proyecto.

---

## 4. Público objetivo

### 4.1 Jugador principal

Jugador de MMORPG clásicos que valora:

- Exploración sin excesiva guía.
- Progresión visible.
- Combate sencillo pero con riesgo.
- Cooperación espontánea.
- Descubrimiento de secretos.
- Recolección y comercio.
- Mundos persistentes.

### 4.2 Desarrollador principal

Un desarrollador que necesita:

- Implementar el producto por fases verificables.
- Comprender la arquitectura.
- Evitar infraestructura innecesaria.
- Trabajar con OpenCode sin perder el control del alcance.
- Poder ejecutar todo localmente.

---

## 5. Principios de diseño

### 5.1 Mundo antes que menús

La mayor parte del juego debe ocurrir dentro del mundo, no mediante pantallas separadas.

### 5.2 Acciones legibles

El jugador debe entender:

- A qué criatura está atacando.
- Cuánto daño recibió.
- Qué objeto recogió.
- Por qué no puede moverse.
- Por qué una acción falló.

### 5.3 Servidor autoritativo

El cliente solicita acciones, pero el servidor decide:

- Posición válida.
- Daño.
- Experiencia.
- Botín.
- Inventario.
- Estado de criaturas.
- Estado de misiones.
- Resultado de compras.
- Muerte y reaparición.

### 5.4 Progresión gradual

Cada nueva zona deberá introducir:

- Criaturas más peligrosas.
- Mejores recompensas.
- Nuevos riesgos.
- Nuevas mecánicas.

### 5.5 Riesgo controlado

Morir debe tener una consecuencia, pero la isla inicial no debe castigar excesivamente al jugador nuevo.

### 5.6 Contenido dirigido por datos

Siempre que sea razonable, criaturas, objetos, NPC, tiendas, diálogos, spawns y misiones deberán definirse mediante archivos de datos y no mediante lógica hardcodeada.

---

## 6. Bucle principal

El bucle principal será:

1. Explorar el mapa.
2. Encontrar criaturas, recursos, NPC o lugares.
3. Combatir o interactuar.
4. Obtener experiencia, dinero u objetos.
5. Mejorar equipo y habilidades.
6. Desbloquear zonas o misiones.
7. Volver a la ciudad para curarse, vender y prepararse.
8. Alcanzar el nivel 8.
9. Completar la misión final de la isla.
10. Desbloquear el viaje al continente.

---

## 7. Alcance del MVP

El MVP será considerado completo cuando un jugador pueda:

- Crear una cuenta.
- Crear un personaje.
- Entrar al mundo.
- Moverse por un mapa basado en tiles.
- Ver a otros jugadores.
- Hablar mediante chat local.
- Combatir criaturas.
- Recibir y causar daño.
- Morir y reaparecer.
- Obtener experiencia.
- Subir de nivel.
- Recoger botín.
- Mover objetos entre contenedores.
- Equipar armas, armaduras y escudos.
- Comprar y vender objetos.
- Hablar con NPC.
- Completar una cadena de misiones.
- Guardar su progreso.
- Desconectarse y continuar posteriormente.
- Alcanzar el nivel 8.
- Completar la misión de salida de Havenreach.

---

## 8. Mundo inicial

### 8.1 Havenreach

Havenreach será una isla pequeña con una ciudad central y varias áreas de aventura.

Áreas previstas:

1. **Harbor Village**
   - Zona inicial.
   - Templo o punto de reaparición.
   - Tiendas.
   - Entrenadores.
   - NPC principales.

2. **Greenfields**
   - Criaturas débiles.
   - Espacio para aprender movimiento y combate.
   - Recursos básicos.

3. **Old Cellars**
   - Primera zona interior.
   - Enemigos pequeños.
   - Cofres y objetos básicos.

4. **Northwood**
   - Lobos y criaturas de nivel intermedio.
   - Caminos estrechos y obstáculos.

5. **Abandoned Mine**
   - Enemigos más resistentes.
   - Varias habitaciones.
   - Primera zona de riesgo considerable.

6. **Sunken Ruins**
   - Zona final.
   - Acceso mediante misión.
   - Criaturas fuertes.
   - Enemigo final de la isla.

El mapa exacto se diseñará durante las fases de contenido. No se recreará el mapa de Rookgaard.

---

## 9. Movimiento

### 9.1 Requisitos

- El mundo estará dividido en tiles.
- El movimiento principal será ortogonal:
  - Norte.
  - Sur.
  - Este.
  - Oeste.
- En la exploración de Havenreach también se puede caminar en diagonal si están libres las dos casillas laterales y el destino.
- El jugador podrá moverse con teclado.
- En la exploración también se puede marcar un destino con clic o toque.
- No será posible atravesar:
  - Paredes.
  - Objetos sólidos.
  - Tiles bloqueados.
  - Límites del mapa.
- El servidor validará cada movimiento.
- El cliente interpolará las posiciones para evitar movimientos visualmente bruscos.

### 9.2 Velocidad

Cada criatura o personaje tendrá una velocidad base.

La duración del movimiento podrá depender de:

- Velocidad del personaje.
- Tipo de terreno.
- Efectos de estado.
- Equipamiento, como las botas de velocidad de la exploración.

### 9.3 Respuesta al movimiento en Havenreach

El paso base dura **200 ms en línea recta** y **300 ms en diagonal**. Al arrancar desde reposo, dos direcciones perpendiculares pulsadas en un intervalo de 26 ms deben producir un único paso diagonal si el camino está libre.

En dúo, el personaje y la cámara se mueven juntos desde que la sala acepta el paso. Si se retrasa la siguiente actualización, terminan el paso reservado y esperan. Repetir un clic, soltar una tecla o recibir una actualización tardía no debe hacerlos retroceder. La posición confirmada determina el alcance del combate, los objetos, las escaleras, el diálogo, la comunicación por proximidad y el guardado.

---

## 10. Personajes

Cada personaje tendrá inicialmente:

- ID.
- Nombre.
- Posición.
- Dirección.
- Nivel.
- Experiencia.
- Salud actual.
- Salud máxima.
- Capacidad.
- Dinero.
- Inventario.
- Equipamiento.
- Skills.
- Estado de misiones.
- Punto de reaparición.

### 10.1 Creación de personaje

Para el MVP:

- El nombre deberá ser único.
- El nombre tendrá validaciones de longitud y caracteres.
- Se permitirá seleccionar una apariencia básica.
- Todos los personajes comenzarán sin vocación.
- Todos comenzarán en el mismo punto inicial.

### 10.2 Vocaciones

Las vocaciones no formarán parte de la isla inicial.

Al terminar la isla se podrá registrar una elección provisional entre arquetipos, pero su implementación completa corresponderá al continente.

Arquetipos previstos:

- Warrior.
- Ranger.
- Mage.
- Warden.

Estos nombres son provisionales.

---

## 11. Combate

### 11.1 Modelo

El combate será en tiempo real y basado en objetivos.

Flujo:

1. El jugador selecciona una criatura.
2. El servidor valida que el objetivo existe.
3. El personaje intenta acercarse o espera a estar en rango.
4. Se ejecutan ataques según el cooldown del arma.
5. El servidor calcula impacto y daño.
6. El resultado se envía a los clientes cercanos.
7. Cuando la salud llega a cero, la criatura muere.
8. El servidor asigna experiencia y genera botín.

### 11.2 Atributos iniciales

- Salud.
- Ataque.
- Defensa.
- Armadura.
- Rango.
- Velocidad de ataque.
- Velocidad de movimiento.

### 11.3 Tipos de ataque iniciales

- Melee.
- Distance.

La magia activa quedará fuera de las primeras fases.

### 11.4 Comportamiento de criaturas

Una criatura podrá:

- Permanecer inactiva.
- Caminar dentro de su zona.
- Detectar jugadores.
- Perseguir un objetivo.
- Atacar.
- Regresar a su zona.
- Morir.
- Reaparecer.

### 11.5 Elección de objetivo de los dragones (aggro)

En la exploración local y en dúo de la fase 10, cada dragón decide a quién perseguir en su propia guarida.

- Al detectar jugadores, elige al más cercano que pueda ver. Después reconsidera su objetivo según la distancia y el daño reciente que le haya causado cada jugador. En caso de empate mantiene la persecución. Curar y proteger a un compañero no generan amenaza.
- El guerrero puede atraer al dragón durante 2,5 segundos si lo daña con **Torbellino** a su lado. Cambiar de objetivo nunca redirige un aliento ya marcado. Quienes sigan dentro del cono recibirán el ataque.
- Si pierde de vista a su objetivo, el dragón puede perseguir a otro jugador visible. Si no encuentra a nadie, busca brevemente en la última posición conocida y luego regresa. El pasillo de la escalera permite retirarse y prestar apoyo. Para atacar hay que entrar en la guarida.
- Bajo el nombre de cada dragón, **Tú** o **Aliado** indica a quién persigue desde la perspectiva de cada jugador. La indicación desaparece cuando termina la persecución o muere el dragón.

---

## 12. Experiencia y niveles

- Las criaturas concederán experiencia.
- La experiencia será concedida por el servidor.
- La experiencia requerida aumentará por nivel.
- El nivel máximo funcional de la isla será 8.
- El jugador podrá seguir acumulando experiencia, pero no avanzar más allá de la salida de la isla durante el MVP.
- Subir de nivel restaurará parcialmente la salud.
- Los valores estarán centralizados en una tabla de progresión.

---

## 13. Skills

Skills iniciales:

- Sword.
- Axe.
- Club.
- Distance.
- Shielding.

Una skill progresará al realizar acciones relacionadas.

Para el MVP:

- La progresión será simplificada.
- El servidor registrará intentos o acciones válidas.
- El avance no dependerá solamente de causar daño.
- Las fórmulas estarán encapsuladas y cubiertas por pruebas.

La magia y el magic level quedan fuera del MVP inicial.

---

## 14. Objetos

Cada tipo de objeto podrá definir:

- ID estable.
- Nombre.
- Descripción.
- Sprite.
- Peso.
- Stackable.
- Máximo por stack.
- Valor de compra.
- Valor de venta.
- Categoría.
- Slot de equipamiento.
- Ataque.
- Defensa.
- Armadura.
- Container capacity.
- Uso especial.

Categorías iniciales:

- Weapon.
- Shield.
- Armor.
- Helmet.
- Legs.
- Boots.
- Consumable.
- Coin.
- Container.
- Quest item.
- Miscellaneous.

---

## 15. Inventario y equipamiento

### 15.1 Slots de equipamiento

- Head.
- Armor.
- Legs.
- Feet.
- Main hand.
- Off hand.
- Backpack.

### 15.2 Contenedores

- Los objetos podrán existir dentro de contenedores.
- Un contenedor podrá tener una capacidad limitada.
- No se permitirán ciclos de contenedores.
- El servidor validará cada transferencia.
- Los objetos stackable podrán dividirse y combinarse.
- Las monedas serán objetos stackable durante el MVP.

### 15.3 Capacidad

Cada objeto tendrá peso.

El personaje no podrá recoger objetos cuando exceda su capacidad máxima.

La capacidad podrá simplificarse durante las primeras fases, pero deberá existir antes de completar el MVP.

### 15.4 Oficios de Havenreach

La exploración de la fase 10 incluye un piloto de **Minería, Peletería, Pesca y Cocina** en la partida local y en las salas en línea. Cada héroe puede aprender los cuatro oficios. El progreso individual se conserva al cambiar de héroe, salir y volver. Este piloto tiene su propio inventario de exploración y sigue separado de las cuentas y personajes del servidor .NET.

Se abre **Oficios** con `O`, desde el inventario (`B`) o al tocar un marcador del mundo. **Ir allí** lleva al héroe a una casilla contigua, pasando por la escalera si el destino está en el otro piso. El jugador confirma la acción al llegar. Puede interrumpir la ruta y mantiene el riesgo normal de encontrarse con dragones.

Cada uno de los cuatro héroes recibe un pico básico y una caña de uso automático, visibles en el inventario. Ambos son permanentes, dejan el arma equipada y funcionan en partidas anteriores sin mover objetos ni ocupar lugares en la mochila. El anzuelo mejora la caña de ese héroe. Los ingredientes pueden estar en la mochila que lleva puesta o en sus bolsas interiores. El resultado se deposita en la mochila principal. Si no cabe por completo se conservan los materiales, las cargas y el progreso anterior.

**Recolección y progreso**

- Cada extracción, captura o elaboración completada suma un punto en el oficio correspondiente. El rango inicial es Aprendiz. A los 5 puntos se alcanza Oficial y a los 15, Maestro. El hierro requiere Oficial de Minería. Los demás ascensos otorgan un título durante el piloto.
- Hay tres vetas de cobre en la superficie y una de hierro en las cavernas. Cada veta tiene dos cargas compartidas. Una extracción dura 2,5 s, reserva la veta para una persona y entrega una unidad. Tras la segunda extracción vuelve a llenarse en 90 s. El terreno conserva sus colisiones.
- El muelle del oeste y el remanso del puente ofrecen dos puestos de pesca cada uno. Cada pescador tiene su flotador. Tras lanzar hay que esperar de 2 a 5 s hasta que pique una trucha y pulsar **Recoger** en los siguientes 2 s. El anzuelo de cobre amplía ese plazo a 3 s. Fallar el intento permite volver a lanzar.
- Tanto al minar como al pescar, moverse, recibir daño, cambiar de héroe o piso, cancelar o desconectarse libera el puesto y anula el intento pendiente. El inventario y los puntos confirmados se mantienen.

**Recetas del piloto**

| Oficio y lugar | Resultado | Materiales | Utilidad |
| --- | --- | --- | --- |
| Peletería en el banco de Bran | Morral de explorador | 2 unidades de cobre, 1 cuero y 3 escamas de dragón | Bolsa de 12 espacios |
| Minería en el banco de Bran | Anzuelo de cobre | 2 unidades de cobre | Mejora permanente de la caña, una por héroe |
| Peletería en el banco de Bran | Morral del Magno | 2 unidades de hierro, 2 cueros y 5 escamas de dragón magno | Bolsa de 16 espacios |
| Cocina en la fogata | Trucha asada | 1 trucha | +2 de vida por segundo al regenerar |
| Cocina en la fogata | Jamón ahumado | 1 jamón de dragón | +1 de maná por segundo al regenerar |
| Cocina en la fogata | Guiso de expedición | 1 trucha y 1 jamón de dragón | Dos raciones con ambos efectos |

El desuello de un solo dragón común aporta el cuero y las escamas del primer morral. El del Magno aporta los del segundo. Cortar carne permite conseguir el jamón. Los morrales son contenedores transportables dentro de la mochila de 60 espacios.

**Comer** consume una ración y activa su efecto durante 5 minutos reales. Comer otra reemplaza el efecto anterior. La vida conserva los 3 s de espera tras recibir daño y la regeneración respeta los máximos del personaje. Se puede compartir una ración soltándola en el suelo. El plazo continúa al salir de la sala.

**Oficios futuros.** Herrería podrá transformar metales en armas y armaduras cuando haya una forja. Sastrería necesitará fuentes de fibras y tela. Herboristería ofrecerá plantas para preparar pociones mediante Alquimia. Carpintería podrá usar madera para muebles cuando se diseñen las viviendas. Estas ampliaciones quedan pendientes de aprobación.

---

## 16. Botín

Al morir, una criatura podrá generar:

- Monedas.
- Consumibles.
- Equipo.
- Objetos de misión.
- Contenedores.

La tabla de loot deberá configurarse mediante datos.

Cada entrada tendrá:

- Item ID.
- Probabilidad.
- Cantidad mínima.
- Cantidad máxima.

Durante el MVP, el cuerpo o contenedor de botín podrá pertenecer temporalmente al jugador que obtuvo la recompensa.

El servidor determinará quién puede recoger cada objeto, verificará la distancia y aplicará el plazo de exclusividad si corresponde. Si varios personajes intentan recoger la misma unidad a la vez, solo una transferencia podrá confirmarse. Todos los observadores cercanos verán el resultado. La distribución de experiencia y los plazos de exclusividad se definirán antes de habilitar esas reglas.

---

## 17. NPC

Los NPC serán entidades persistentes del mundo.

Podrán:

- Saludar.
- Responder a palabras clave.
- Entregar misiones.
- Avanzar misiones.
- Comprar objetos.
- Vender objetos.
- Dar información.
- Curar al jugador.
- Desbloquear accesos.

### 17.1 Diálogo

El diálogo inicial se basará en palabras clave:

```txt
Player: hi
NPC: Greetings, traveler.

Player: mission
NPC: The northern cellar has become infested.

Player: yes
NPC: Bring me five cave beetle shells.
```

Los textos serán originales y configurables mediante archivos de datos.

### 17.2 Habitantes de Havenreach

En la exploración local y en dúo de la fase 10 hay tres habitantes en posiciones fijas de la superficie. En línea, ambos jugadores ven a los mismos personajes y pueden hablar con ellos por separado. Los diálogos usan temas seleccionables y guiones propios, independientemente del sistema de palabras clave del servidor .NET.

| Habitante | Personalidad | Temas |
| --- | --- | --- |
| Bran, comerciante | Bromista y oportunista. Siempre busca la próxima venta. | Equipo, botín y rumores |
| Maren, curandera | Serena y protectora. Le preocupa que los dos aventureros vuelvan a salvo. | Heridas, compañero y su historia |
| Aldren, guardián de las cavernas | Veterano de pocas palabras. Advierte del peligro con órdenes breves. | La cueva, el Magno y su guardia |

Al iniciar la conversación, el habitante reacciona primero a las heridas del visitante si le queda la mitad de la vida o menos. En caso contrario, comenta la caída de un dragón hasta que este reaparezca. Si no se cumple ninguna condición, alterna saludos y reconoce las visitas repetidas durante la sesión. Cada tema tiene dos respuestas que se alternan.

Los habitantes aconsejan y cuentan historias. En esta prueba no comercian, curan, conceden recompensas ni modifican misiones o progreso. Las conversaciones y el recuerdo de visitas se descartan al desconectar.

---

## 18. Tiendas y economía

El jugador podrá:

- Comprar objetos.
- Vender objetos.
- Consultar precios.
- Recibir o gastar monedas.

La economía inicial será cerrada y controlada.

No existirán inicialmente:

- Auction house.
- Mercado global.
- Comercio offline.
- Moneda premium.
- Microtransacciones.

El comercio directo entre jugadores se evaluará después del MVP.

---

## 19. Misiones

Las misiones deberán tener estados explícitos.

Estados posibles:

- Not started.
- Started.
- In progress.
- Ready to complete.
- Completed.

Objetivos iniciales:

- Hablar con un NPC.
- Matar criaturas.
- Recoger objetos.
- Entregar objetos.
- Visitar una ubicación.
- Derrotar una criatura específica.

Cadena principal provisional:

1. Bienvenida a Havenreach.
2. Conseguir equipo básico.
3. Limpiar los Old Cellars.
4. Ayudar a comerciantes locales.
5. Investigar la Abandoned Mine.
6. Conseguir acceso a Sunken Ruins.
7. Derrotar al guardián de las ruinas.
8. Alcanzar nivel 8.
9. Obtener autorización para abandonar la isla.

---

## 20. Muerte y reaparición

Cuando un personaje muera:

- El combate terminará.
- El personaje reaparecerá en Harbor Village.
- Recuperará su salud.
- Perderá una pequeña cantidad de experiencia.
- No perderá niveles por debajo del nivel 2.
- Durante el MVP no perderá equipamiento.
- Se mostrará una explicación clara de la penalización.

La pérdida de objetos se evaluará después del MVP.

---

## 21. Multijugador

### 21.1 Un mundo compartido

La [prueba de exploración en dúo](docs/decisions/0014-exploration-duo.md) usa salas privadas de dos plazas por invitación. Ese límite pertenece a la prueba. En el mundo compartido, cada jugador entrará con su personaje y podrá encontrarse con otros sin depender de una invitación, de un anfitrión conectado o de la pertenencia a un grupo.

Cada criatura, NPC, objeto en el suelo y contenedor compartido tendrá una identidad en el mundo. La vida de una criatura, su muerte, el botín y su reaparición serán los mismos para todos. El servidor resolverá cada muerte una sola vez y aplicará una sola vez la recompensa que corresponda a cada beneficiario.

El inventario, el equipo, el dinero y el progreso de misiones pertenecerán a cada personaje. Un cofre de misión podrá otorgar una recompensa individual cuando la misión así lo defina. Los futuros grupos permitirán coordinarse dentro del mundo y no crearán una copia de la zona.

### 21.2 Visibilidad e interacción

El servidor determinará el **área de interés (AOI)** de cada personaje según la zona, el piso y la proximidad. Al entrar en el área aparecerán las entidades relevantes con su estado actual. Después se comunicarán los cambios y las salidas del área. Cruzar una frontera de sector mantendrá la identidad y la continuidad de la partida.

Cada jugador podrá:

- Ver entrar y salir a otros jugadores.
- Ver su movimiento.
- Ver sus ataques.
- Ver daño y efectos.
- Leer mensajes de chat local.
- Ver criaturas compartidas.
- Competir o colaborar contra criaturas.

Para atacar, sanar, proteger o seguir se elegirá una entidad concreta. El servidor validará el objetivo, el alcance y los permisos al ejecutar la acción. Ver el equipo de otro personaje en el mapa no dará acceso al contenido de su mochila.

El PvP estará deshabilitado durante el MVP.

---

## 22. Chat y voz de proximidad

En la prueba en dúo, dos jugadores pueden comunicarse según su distancia en el **mismo piso**. Se cuentan casillas confirmadas por el servidor. Una diagonal vale una casilla (distancia de Chebyshev). El juego y el chat siguen disponibles sin micrófono.

### 22.1 Comunicación entre jugadores

1. **Chat local.** Abrir con `Enter` o **Chat**. Elegir **Susurrar** (2 casillas), **Hablar** (7) o **Gritar** (14). Mostrar burbujas sobre el personaje y un historial temporal con mensajes del sistema. El emisor puede ver si nadie lo oyó. El servidor identifica al autor, limpia el texto y admite hasta 200 caracteres cada 500 ms.
2. **Voz cercana.** Desactivada al entrar. Ambos jugadores deben activarla y estar a 7 casillas o menos. **Solo escuchar** no pide micrófono. Para hablar, mantener `M` o el botón táctil en **Pulsar para hablar**, o elegir **Detección de voz**. Esta última abre el micrófono según el nivel de sonido y puede transmitir ruido de fondo. Cada jugador controla su volumen y puede silenciar texto y voz por separado.
3. **Sonido espacial.** La voz se desplaza en estéreo hacia el interlocutor. A 1–2 casillas se oye al 100 %. A 3, 4, 5, 6 y 7 se oye al 85 %, 70 %, 50 %, 30 % y 15 %, respectivamente. Una pared aplica un filtro de paso bajo y multiplica la ganancia por 0,35. La cueva añade un eco leve. Al alejarse más, cambiar de piso, desactivar la voz o salir se corta el enlace.

La voz entre jugadores pasa exclusivamente por **Cloudflare Realtime SFU**. Queda inhabilitada si falta cualquiera de los secretos del Worker `SFU_APP_ID` o `SFU_APP_SECRET`. Nunca exponerlos en `VITE_*` ni Git. No establecer conexiones P2P ni grabar conversaciones. Los diagnósticos deben excluir el contenido del chat y el audio.

En el mundo compartido, el servidor seleccionará destinatarios y suscripciones de audio por entidad y área de interés (§21), con un límite de voces cercanas simultáneas. La cantidad de jugadores del mundo no debe determinar cuántas voces recibe cada uno.

### 22.2 Conversaciones con NPC

4. **Frases ambientales.** Al acercarse a un habitante visible a un máximo de 4 casillas en el mismo piso, el jugador puede oír una frase y leerla sobre el personaje. El sonido se atenúa con la distancia. Quedarse quieto no dispara repeticiones. Cada oyente tiene una pausa de 45 segundos por habitante y de 10 segundos entre frases ambientales. Durante el diálogo privado se suspenden estos avisos.
5. **Diálogo privado.** Tocar al personaje o su nombre, o pulsar `N` para acercarse al más cercano. A una casilla y con línea de visión, elegir temas, repetir la frase actual, despedirse o cerrar con `Esc`. Solo el interlocutor recibe las respuestas. El diálogo termina al perder el alcance o cambiar de piso.
6. **Personalidad por reglas.** Cada habitante de [§17.2](#172-habitantes-de-havenreach) tiene una voz sintética original en español y 14 frases pregrabadas. Las 42 frases se distribuyen como archivos MP3 y se reproducen en el navegador con subtítulos. La preferencia de silenciar a los habitantes se guarda en ese navegador y es independiente de la voz entre jugadores. El texto sigue disponible sin audio.

La reproducción funciona sin micrófono, SFU, transcripción ni generación de voz o diálogo en tiempo real. Si en el futuro se admiten preguntas habladas, convertir en palabras clave solo la frase dirigida expresamente al NPC y conservar la alternativa escrita. Nunca transcribir el sonido ambiental. Exigir confirmación del jugador y validación del servidor antes de una compra o un cambio de misión.

---

## 23. Persistencia

La cuenta identifica al propietario y el personaje conserva su progreso entre sesiones y dispositivos. Al reconectar, el servidor restaurará al mismo personaje con una sola sesión activa y sincronizará su entorno actual. Reintentar una acción ya confirmada no volverá a entregar objetos, dinero o experiencia.

El mundo conservará los cambios duraderos aunque salga el último jugador. Podrá suspender la simulación en ausencia de jugadores y reconstruir al volver los plazos persistentes, como una reaparición pendiente. Un reinicio no deberá recrear una recompensa ya cobrada.

Deberán persistirse:

- Cuenta.
- Personajes.
- Posición segura.
- Nivel.
- Experiencia.
- Salud.
- Skills.
- Inventario.
- Equipamiento.
- Dinero.
- Misiones.
- Último acceso.

No será obligatorio persistir inicialmente:

- Posición exacta de criaturas.
- Cadáveres.
- Mensajes de chat.
- Estado efímero de combate.

---

## 24. Interfaz

La interfaz inicial incluirá:

- Vista del mundo.
- Salud.
- Nivel y experiencia.
- Target actual.
- Battle list.
- Inventario.
- Equipamiento.
- Contenedores abiertos.
- Chat.
- Registro de eventos.
- Botones de login y logout.

El estilo visual será funcional y original.

No se copiará la distribución exacta ni el diseño visual del cliente de Tibia.

### 24.1 Escala visual y escaleras

Havenreach y las cavernas son pisos de un mismo mundo. Con la misma ventana y el mismo zoom, una casilla y un personaje conservan su tamaño al cruzar entre pisos. La referencia es una casilla de 32 × 32 píxeles de mundo. Los pies del personaje marcan su posición. Cada observador ve al compañero con las mismas proporciones que a su propio personaje.

- La cámara puede desplazarse para mantener visible el combate. El cambio de piso conserva el zoom. La iluminación, el terreno y los materiales distinguen cada ambiente.
- El zoom personal va del 80 % al 120 % en pasos de 10 puntos. Se ajusta con `+` y `-` o desde **Controles** (`H`). Pulsar `0` o tocar el porcentaje restablece el 100 %. Se recuerda en ese navegador si el almacenamiento está disponible. El zoom no modifica distancias, alcance, colisiones ni qué información envía el servidor.
- Ambos extremos de la escalera comparten arco, ancho y umbral. El pasaje oscuro y la flecha hacia abajo indican la bajada. La luz del exterior y la flecha hacia arriba indican el regreso.
- Al cruzar, el personaje aparece en la casilla transitable inmediatamente delante del último peldaño. Puede quedarse quieto o volver a usar la escalera. El punto de inicio de partida se mantiene independiente.

---

## 25. Audio

El audio no será necesario para las primeras fases.

Posteriormente podrán agregarse:

- Sonidos de ataque.
- Sonidos de impacto.
- Sonidos de criaturas.
- Sonidos ambientales.
- Música de zonas.

Todos los sonidos deberán ser originales o tener licencia compatible.

---

## 26. Requisitos no funcionales

### 26.1 Rendimiento inicial

En la exploración, el objetivo es **60 FPS** en una pantalla de 60 Hz, con unos **16,7 ms por fotograma**. Evaluar por separado la plaza y las cavernas con ambos dragones, en reposo y en movimiento. La frecuencia de dibujo es independiente de la frecuencia de simulación de la sala.

En línea, **Ping … ms** muestra automáticamente el tiempo de ida y vuelta a la sala (RTT). Se actualiza cada 2 s con la pestaña visible y muestra un guion si falta una medición válida. El **monitor de rendimiento** (`F3` o `H` → **Monitor**) añade los FPS y el intervalo en milisegundos que el 95 % de los fotogramas no supera (P95). La [prueba de fluidez](PLAN.md#38-fluidez-y-respuesta-al-movimiento) mide por separado cuánto tarda en verse el primer movimiento.

Objetivo local del MVP en un único mundo compartido:

- 20 personajes conectados y activos simultáneamente.
- 100 criaturas activas.
- Tick estable del servidor.
- Movimiento visual fluido.
- Sin consultas a la base de datos por cada game tick.

La prueba cubrirá tanto jugadores repartidos por el mapa como jugadores reunidos ante la misma criatura. Se validarán primero 10 y después 20 jugadores. Los siguientes objetivos serán 50 y 100 o más, según las [pruebas de capacidad del plan](PLAN.md#pruebas-de-capacidad). Son metas por comprobar. Sumar conexiones de salas independientes no acredita capacidad en un mundo compartido.

### 26.2 Seguridad

- El cliente nunca decide daño, experiencia o loot.
- Las contraseñas deberán almacenarse mediante hashing seguro.
- Toda entrada será validada.
- Los comandos del cliente tendrán rate limiting.
- No se confiará en IDs enviados por el cliente sin validar propiedad y contexto.
- Los secretos no se incluirán en Git.

### 26.3 Observabilidad

El servidor deberá producir logs estructurados para:

- Conexiones.
- Desconexiones.
- Login.
- Errores.
- Muertes.
- Cambios de inventario relevantes.
- Compras.
- Finalización de misiones.

### 26.4 Desarrollo local

Todo el sistema deberá ejecutarse localmente mediante comandos documentados.

PostgreSQL podrá ejecutarse con Docker Compose.

---

## 27. Fuera de alcance del MVP

- Continente principal.
- PvP.
- Guilds.
- Houses.
- Auction house.
- Trade directo seguro.
- Parties.
- Raids.
- Vocaciones completas.
- Sistema completo de magia.
- Runas.
- Mounts.
- Pets.
- Fabricación generalizada y economía de oficios. El [piloto de seis recetas de exploración](#154-oficios-de-havenreach) se limita a la prueba de la fase 10.
- Procedural generation.
- Mobile support.
- Native desktop client.
- Kubernetes.
- Kafka.
- Microservices.
- Redis como requisito.
- Monetización.
- Herramientas completas de game master.
- Anti-cheat avanzado.
- World editor propio.

---

## 28. Criterios de éxito del MVP

El MVP se considerará exitoso cuando:

1. Al menos dos jugadores puedan entrar de forma independiente al mismo mundo y la partida continúe para los demás cuando uno se desconecte.
2. Los jugadores cercanos puedan verse y moverse, y dejen de verse al salir del área de interés.
3. Puedan combatir las mismas criaturas.
4. El loot sea consistente y no pueda duplicarse.
5. El inventario persista después de reconectar.
6. Los personajes puedan comprar y vender.
7. Una misión completa pueda realizarse de principio a fin.
8. El personaje pueda morir y reaparecer correctamente.
9. El jugador pueda progresar desde nivel 1 hasta nivel 8.
10. La misión final permita abandonar Havenreach.
11. Los tests críticos pasen.
12. El proyecto pueda ejecutarse siguiendo únicamente el README.
13. Se haya verificado el objetivo local de 20 jugadores y 100 criaturas de la sección 26.1. Las metas de 50 y 100 o más jugadores corresponden a pruebas posteriores al MVP.

---

## 29. Definición de terminado

Una funcionalidad estará terminada cuando:

- Cumpla sus criterios de aceptación.
- Tenga pruebas apropiadas.
- No dependa de código simulado salvo que la fase lo indique.
- Tenga manejo explícito de errores.
- No introduzca warnings nuevos.
- Respete la autoridad del servidor.
- Se pueda probar manualmente.
- La documentación relevante esté actualizada.
- No incluya assets o contenido copiado.
