# Neo — Lista de verificación manual (QA)

Ejecuta esta lista en el servidor de pruebas antes de cada entrega. Ningún flujo se ha probado en un navegador real durante el desarrollo; las pruebas automáticas usan base simulada, y la suite E2E cubre solo el recorrido de acceso.

## Automatizadas
| Qué | Comando |
| --- | --- |
| Unitarias/integración (API, web, validación) | `npm test` |
| Tipos | `npm run typecheck` |
| Compilación | `npm run build` |
| E2E (Playwright) | `npm run test:e2e` |

**E2E, requisitos:** Postgres y Mailpit levantados (`npm run infra:up`), una base desechable (`E2E_DATABASE_URL`, el nombre debe contener `e2e` o `test`; **se borra en cada corrida**) y migraciones commiteadas. Primera vez: `npx playwright install chromium`. Cubre: invitación → activación por correo → login → bloqueo a zona Coach → suspensión; rutas privadas, 401 sin sesión, CSRF, error genérico de login, cabeceras y cookies HttpOnly.

## Manual — Coach
- [ ] Login, logout, recuperar contraseña (llega correo, enlace de un solo uso).
- [ ] Crear usuaria, reenviar invitación, editar datos, suspender/reactivar/fecha de expiración.
- [ ] Crear ejercicios, entrenamientos, asignarlos a una usuaria; ver el calendario (menú «Asignar entrenamientos»).
- [ ] Crear plan nutricional y publicarlo; ver revisión de diario de comidas y comentar.
- [ ] Dashboard: adherencia, alertas de riesgo, seguimiento (marcar atendida), umbrales en ajustes.
- [ ] Vista 360 de una usuaria; historial de acceso.
- [ ] Notificaciones internas aparecen al recibir feedback/registro de comida.

## Manual — Usuaria
- [ ] Activar cuenta desde el correo; iniciar sesión; banner de consentimiento ("Acepto").
- [ ] Sin consentimiento no se puede subir foto (mensaje claro).
- [ ] Ver entrenamiento del día, marcar completado, enviar feedback (Sí/Parcial/No, sensación, comida previa).
- [ ] Mi plan nutricional, diario de comidas (borrador → enviar a la Coach), foto de comida.
- [ ] Perfil: editar datos, cambiar contraseña (cierra otras sesiones), horarios de comida, preferencias de recordatorio.
- [ ] Estadísticas.
- [ ] Contenido: ver lista por categoría, abrir un artículo y reproducir un video; los borradores no aparecen.
- [ ] Video con incrustación bloqueada (p. ej. contenido con derechos de autor): se ve la tarjeta 'Ver en YouTube' y abre YouTube en otra pestaña.
- [ ] Publicar contenido como Coach (casilla «Publicado» marcada por defecto) y verificar que aparece en el Inicio de la usuaria bajo «Novedades de tu Coach»; los borradores no aparecen.
- [ ] Retos: inscribirse, completar una sesión y ver avanzar el progreso; marcar "Parcial" lo descuenta; al llegar a la meta llega el aviso.
- [ ] Coach: crear/editar/publicar/eliminar contenido; crear reto, publicarlo y ver el avance de participantes (meta y fechas bloqueadas con participantes).

## Seguridad
- [ ] Usuaria no accede a `/coach/*` ni a recursos de otra usuaria (respuesta 404/403).
- [ ] Usuaria suspendida no puede entrar ni usar una sesión abierta.
- [ ] Fotos solo visibles para su dueña y la Coach (URL directa sin sesión → 401).
- [ ] La API en producción rechaza arrancar con secretos de ejemplo.

## Responsive y accesibilidad
- [ ] 360 px, 768 px y 1280 px sin desbordes; menú móvil funcional.
- [ ] Navegación solo con teclado; foco visible; modales atrapan el foco y cierran con Esc.
- [ ] Contraste legible; formularios con etiquetas y errores asociados.
- [ ] Probar en Chrome, Safari (iOS) y Firefox.

## Operación
- [ ] `/api/v1/health` responde con `database: up`.
- [ ] Backup manual y restauración probada en servidor de pruebas.
- [ ] Certificado HTTPS emitido y redirección http→https.

## Estadísticas avanzadas (HU-31 · C05)

- [ ] Coach: «Estadísticas» aparece activo en el menú y abre `/coach/statistics`; una usuaria recibe 403/redirección.
- [ ] Cambiar el período (30/90/180/365) actualiza KPIs y gráficos; «Personalizado» con más de 366 días muestra el aviso y no consulta.
- [ ] Los números coinciden con el dashboard (C01) para el mismo rango (adherencia, completados).
- [ ] La tabla por usuaria se ordena al pulsar cada columna; las usuarias sin datos quedan al final y se muestran con «—», no con 0 %.
- [ ] Exportar CSV: abre bien en Excel con tildes; un nombre que empiece por `=` aparece como texto (con `'` delante), no como fórmula.
- [ ] Sin usuarias activas: estado vacío y botón de exportar deshabilitado.

## Mensajería individual (HU-32 · C09)

- [ ] Usuaria: el icono de mensajes junto a la campana abre `/app/messages`; escribe, envía con Enter (Shift+Enter hace salto de línea) y el botón está deshabilitado con el cuadro vacío.
- [ ] Coach: «Mensajes» abre la lista con búsqueda; las usuarias con mensajes nuevos aparecen primero con su contador.
- [ ] Al escribir una parte, la otra ve el contador del icono y una notificación «Nuevo mensaje» (solo una mientras no la lea); al abrir el hilo se marca como leído y el emisor ve «Leído».
- [ ] Un mensaje con HTML (`<b>hola</b>`, `<img onerror=…>`) se ve como texto, sin ejecutarse.
- [ ] Más de 30 mensajes: «Ver mensajes anteriores» carga los previos sin perder la posición.
- [ ] Usuaria sin Coach asignada: al enviar recibe el aviso de que aún no tiene Coach.
- [ ] Usuaria suspendida o inactiva: no aparece en la lista de la Coach y no puede abrir `/app/messages` (acceso bloqueado).
- [ ] Una usuaria no puede leer el hilo de otra (el API solo usa su propia sesión); un id ajeno en `/coach/conversations/:id` desde una usuaria → 403.

## Grupos de usuarias (HU-34 · C02 / C03)

- [ ] Coach: en «Usuarias» aparecen las pestañas «Usuarias» y «Grupos»; «Grupos» abre `/coach/users/groups` (no una ficha de usuaria) y «Usuarias» sigue activo en el menú lateral.
- [ ] Crear un grupo con nombre, objetivo común y descripción opcional, eligiendo integrantes con el buscador; un nombre repetido (también cambiando mayúsculas) muestra «Ya existe un grupo con ese nombre».
- [ ] Detalle del grupo: se ven integrantes con estado y enlace a su ficha; «Editar integrantes» agrega y quita usuarias (también suspendidas) y el conteo se actualiza en el listado.
- [ ] «Asignar entrenamiento» desde el grupo abre el diálogo con el grupo preseleccionado; las integrantes no activas aparecen en «No se pudo asignar a» con su nombre y el motivo.
- [ ] En el calendario se puede asignar solo a uno o varios grupos, o combinar grupos y usuarias sueltas: una usuaria repetida recibe una sola asignación.
- [ ] Un grupo sin integrantes no se puede asignar («Los grupos seleccionados no tienen integrantes»).
- [ ] Una integrante agregada después de asignar no ve la asignación pasada; eliminar el grupo (con confirmación) no borra asignaciones ya hechas.
- [ ] Una usuaria no ve grupos en ninguna pantalla y `/coach/groups` le responde 403.

## Retos diarios (HU-36 · U07 / C08)

- [ ] Coach: en «Retos» aparecen las pestañas «Retos por fechas» y «Retos diarios»; «Retos diarios» abre `/coach/challenges/daily` (no el detalle de un reto por fechas) y «Retos» sigue activo en el menú lateral.
- [ ] Coach: «Crear reto diario» → «Usar plantilla: Plancha abdominal 30 días» rellena nombre, descripción y los 30 días; se puede editar cualquier día, subir imagen por día y portada, y agregar o quitar el último día.
- [ ] Un error de validación de un día (nombre vacío, duración fuera de 5–3600) aparece en ese día, que se abre solo.
- [ ] Publicar el reto avisa a las usuarias activas («Nuevo reto»); guardarlo de nuevo ya publicado no repite el aviso.
- [ ] Usuaria: en «Retos» ve la sección «Retos diarios» (con «Día X de N», barra y porcentaje si participa) y el enlace «Historial de retos completados».
- [ ] «Empezar reto» crea la participación; hoy es «Día 1 de N». Con el reto en progreso se ve «Reto de hoy» con imagen, descripción, instrucciones numeradas y duración.
- [ ] Marcar «Marcar reto como completado» actualiza al instante el porcentaje y muestra «¡Hecho por hoy!»; si falla el servidor se revierte con un mensaje. Se puede desmarcar.
- [ ] Al día siguiente (hora local de la usuaria) se habilita el siguiente día; los días futuros aparecen bloqueados y no se pueden marcar (tampoco por API: 400 «Este día aún no está disponible»). Los días pasados pendientes se pueden marcar para ponerse al día.
- [ ] Cambio de día en la zona horaria de la usuaria: a las 23:30 hora de Bogotá el día siguiente sigue bloqueado y a las 00:00 se habilita.
- [ ] Al completar los N días aparece «¡Felicitaciones! Completaste los N días» con la fecha, llega una sola notificación «¡Completaste el reto!» que abre el reto, y «Volver a empezar» crea una participación nueva desde el día 1.
- [ ] «Abandonar reto» pide confirmación; tras abandonar se puede empezar de nuevo.
- [ ] El historial lista los completados con fecha de inicio y finalización; sin ninguno muestra el estado vacío.
- [ ] Coach: el detalle muestra participantes con inicio, días completados X/N y estado. Con participaciones no se puede cambiar la cantidad de días («Ya hay usuarias en este reto…») ni eliminar el reto; sin participaciones, «Eliminar» pide confirmación.
- [ ] Un reto sin publicar no aparece a la usuaria y su enlace directo da «No encontramos ese reto.»; si ya lo estaba haciendo, lo sigue viendo y puede continuarlo.
- [ ] Las imágenes de un reto publicado se ven para la usuaria; las de un borrador responden 404.

## Publicación programada de clases (HU-35 · C03)

- [ ] Al crear o editar una clase aparece «Disponibilidad» con Borrador, Publicar ahora y Programar publicación; por defecto, Borrador.
- [ ] Programar muestra fecha y hora con la zona horaria de la Coach; sin fecha u hora, o con una fecha pasada, no deja guardar.
- [ ] En el listado la clase aparece como «Programada · fecha y hora» y no se puede asignar («Esta clase se publicará el …»); el filtro «Programadas» la encuentra.
- [ ] Al llegar la hora la clase pasa a «Publicada» sin intervención y ya se puede asignar y aparece en el diálogo de asignación.
- [ ] «Publicar ahora», «Cancelar programación» y «Despublicar» borran la fecha programada; al editar una clase programada se precargan fecha y hora.

## Avisos push y por correo (HU-37 · U/C)

Requiere VAPID configurado en el servidor y HTTPS. La entrega real de push no se puede automatizar: se verifica a mano.

- [ ] Android Chrome: Perfil → «Notificaciones» → «Activar notificaciones en este dispositivo» pide permiso solo al pulsar; al aceptar el estado dice «activadas» y «Enviar notificación de prueba» muestra un aviso del sistema con el ícono de Neo.
- [ ] Escritorio (Chrome/Edge/Firefox): igual que arriba; al tocar el aviso se enfoca la pestaña de Neo y se abre la ruta del aviso (con la pestaña cerrada, abre una nueva).
- [ ] iPhone con Safari sin instalar: aparece «En iPhone: abre Neo en Safari, toca Compartir → «Agregar a pantalla de inicio»…» y el botón está desactivado. Tras agregarla a la pantalla de inicio y abrirla desde el ícono, se puede activar y llega la prueba.
- [ ] Permiso denegado: se muestra cómo volver a permitirlo desde el candado del navegador y el botón queda desactivado; al permitirlo y recargar se puede activar.
- [ ] «Desactivar en este dispositivo» deja de enviar push ahí (la prueba ya no llega) y quita la suscripción.
- [ ] Respaldo por correo: con el correo activado y sin push, la prueba llega por correo; con push activo no llega el correo salvo que el push falle.
- [ ] Apagar un tipo (p. ej. «Comunicados») evita ese aviso en push y correo, pero sigue en la bandeja de la app. Cambiar «Hora de tus recordatorios» mueve el recordatorio diario.
- [ ] «Enviar notificación de prueba» más de 3 veces en un minuto muestra «Espera un minuto…» (429).
- [ ] La Coach también ve la tarjeta «Notificaciones» en Configuración y recibe push de mensajes y comidas por revisar.
- [ ] Horario silencioso: con el rango activo (p. ej. 21:00–07:00 en la zona de la usuaria) los avisos no se envían y salen al terminar; el aviso en la app aparece de inmediato.
- [ ] Coach → Notificaciones → Comunicados: validación de título/mensaje, contador, vista previa y confirmación; enviar a «Todas las usuarias activas» y a uno o varios grupos (solo reciben las integrantes); el mensaje confirma cuántas usuarias.
- [ ] La usuaria abre el comunicado desde la bandeja (se ve el texto completo en un diálogo) y desde el push.
- [ ] Coach → Plantillas: editar texto, insertar variables con las etiquetas, vista previa, desactivar y «Restablecer texto original». Saludos: agregar, editar y eliminar; no deja desactivar ni eliminar el último activo. Ajustes: recordatorios y horario silencioso. Historial: filtros por estado, canal y tipo, paginación y error truncado.
- [ ] Tras un despliegue, `sw.js` se actualiza (sin caché largo) y la app instalada sigue recibiendo avisos.

## Nutrición como adicional (HU-38 · U/C)

La migración deja `nutritionEnabled = false` a todas las usuarias existentes (decisión de producto): al desplegar, nadie conserva Nutrición hasta que la Coach la active.

- [ ] Usuaria sin Nutrición: el menú no muestra «Nutrición» (móvil y escritorio); el Inicio no muestra la tarjeta «Alimentación»; /app/nutrition/my-plan, /diary y /schedules muestran «Nutrición es un adicional» con botón a Mensajes e Inicio.
- [ ] Usuaria sin Nutrición: Perfil → Notificaciones no ofrece «Plan de alimentación» ni «Comidas revisadas»; Contenido no ofrece la categoría Nutrición ni lista esos artículos.
- [ ] Llamar a la API de nutrición sin el adicional responde 403 con `code: NUTRITION_NOT_ENABLED` y el mensaje «Tu Coach aún no ha activado Nutrición para tu cuenta.».
- [ ] Coach → Usuarias: columna «Nutrición» (Activa / —), filtro «Con nutrición / Sin nutrición», casillas por fila y por página, barra con «Activar nutrición», «Quitar nutrición» y «Limpiar selección» (también en móvil); el mensaje dice «Nutrición activada para N usuarias.».
- [ ] Coach → ficha de la usuaria: tarjeta «Nutrición (adicional)» con interruptor; al apagarlo, sus planes, asignaciones y registros siguen en el historial y reaparecen al volver a activarlo.
- [ ] Coach → Crear usuaria: casilla «Activar Nutrición (adicional)» desmarcada por defecto; marcada, la usuaria entra con Nutrición.
- [ ] Coach → detalle de grupo: «Activar nutrición para el grupo» / «Quitar nutrición al grupo» piden confirmación y muestran cuántas usuarias cambiaron.
- [ ] Asignar plan: las usuarias sin Nutrición aparecen deshabilitadas con «Sin Nutrición» y enlace a su ficha; si el servidor recibe una, la omite con «No tiene Nutrición activada» y no le avisa.
- [ ] Una usuaria con la sesión abierta a quien la Coach le quita Nutrición ve la pantalla de bloqueo al siguiente intento de usar el módulo (sin cerrar sesión).
- [ ] Coach → Alertas: una usuaria sin Nutrición nunca aparece con «Sin registrar comidas».
