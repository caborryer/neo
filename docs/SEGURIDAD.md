# Neo — Auditoría de seguridad (OWASP Top 10)

Revisión del código de la API y la web (noviembre 2026). Alcance: inyección, control de acceso, exposición de datos y validación de entradas. No incluye pruebas de intrusión dinámicas ni revisión de la infraestructura real del servidor.

## Lo que se verificó y está bien
| Área | Resultado |
|---|---|
| Inyección SQL | La única consulta cruda (`$queryRaw` en `/health`) es una constante sin entradas. El resto usa Prisma (parametrizado). El orden del listado usa lista blanca. |
| Inyección de comandos / NoSQL | No hay `exec`, `eval` ni NoSQL. |
| XSS | Sin `dangerouslySetInnerHTML`; el texto de los artículos se muestra como texto. El correo escapa HTML. CSP estricta en Caddy. |
| IDOR | Los recursos de otra usuaria responden 404 (comidas, entrenamientos, sesiones, notificaciones, fotos, retos). Las asignaciones de fotos y comidas verifican propiedad. |
| Escalada de privilegios | Guards globales (límite → CSRF → sesión → rol). `Roles` en cada controlador de Coach. Esquemas `strict` impiden enviar `role`, `status`, etc. |
| Sesión | JWT en cookies HttpOnly + SameSite, refresh con rotación y detección de reutilización, suspensión inmediata, tokens guardados solo como hash. |
| Secretos | La API se niega a arrancar en producción con secretos de ejemplo. `.env` está en `.gitignore`. Postgres y la API no exponen puertos al exterior. |

## Hallazgos y correcciones aplicadas
| # | Gravedad | Hallazgo | Corrección |
|---|---|---|---|
| 1 | **Media** | Las fotos subidas conservaban el EXIF (GPS, modelo del teléfono, fecha). Una foto de comida podía revelar el domicilio de la usuaria, y la miniatura de un contenido publicado la ven todas. | `storage/image-sanitizer.ts`: re-codifica con `sharp` (sin metadatos, orientación aplicada, máx. 2048 px, rechaza imágenes corruptas y bombas de descompresión; destruye contenido oculto tras la imagen). |
| 2 | **Media** | Fuerza bruta distribuida: el límite de intentos era solo por IP; un atacante que rota IP podía probar contraseñas contra una cuenta. | `auth/login-attempt-limiter.ts`: 10 fallos en 15 min por cuenta → 429. Cuenta también los correos inexistentes. |
| 3 | **Media** | La subida leía el archivo completo en memoria antes de validar su tamaño (agotamiento de memoria sin el proxy). | `FileInterceptor` con `limits` (25 MB, 1 archivo, 0 campos). |
| 4 | **Baja** | Enumeración de correos por tiempo en `forgot-password`: tardaba más si el correo existía (envío del mensaje). | La tarea corre en segundo plano; la respuesta es siempre inmediata e igual. |
| 5 | **Baja** | Política de contraseñas débil (mínimo 8, sin lista de contraseñas comunes). | Mínimo 10 y bloqueo de contraseñas triviales (`passwordSchema`). |
| 6 | **Baja** | `login` y `change-password` sin máximo de largo: entradas enormes cuestan CPU en argon2. | Máximo 128 caracteres. |
| 7 | **Baja** | JWT sin algoritmo fijado al verificar. | `algorithms: ['HS256']` al firmar y verificar. |
| 8 | **Baja** | Los logs de error de correo guardaban el correo completo (dato personal). | Se enmascara (`a***@dominio.com`). |

## Riesgos conocidos que NO se cambiaron
- **Dependencias (`npm audit`: 4 altas)**: cadena `prisma → @prisma/config → deepmerge-ts / effect` (ReDoS y agotamiento de pila al procesar configuraciones). Afecta al CLI de Prisma usado en migraciones, no a peticiones de usuarias. Se corrige actualizando Prisma; conviene hacerlo en una fase aparte con pruebas. Revisa `npm audit` periódicamente (Dependabot en GitHub).
- **Coach única**: los endpoints de Coach ven a todas las usuarias (`role: USER`), no solo las de su `coachId`. Correcto para una sola Coach; si se agregan más, hay que filtrar por `coachId` (IDOR horizontal entre Coaches).
- **Límites de tasa en memoria**: sirven con una sola instancia de la API. Con varias instancias se necesita un almacén compartido (Redis).
- **CSP con `style-src 'unsafe-inline'`**: necesario para estilos en línea de la UI; el riesgo es bajo porque `script-src` es `'self'`.
- **Ley 1581 de 2012 (Colombia)**: hay datos de salud. Falta una política de tratamiento de datos revisada por un abogado, y definir retención y borrado de cuentas y fotos.
- **Sin 2FA** para la Coach (cuenta con acceso a todos los datos). Recomendado a futuro.
- Las fotos se guardan sin cifrar a nivel de aplicación (cifrado de disco del proveedor sí aplica).

## Antes de lanzar
1. `npm audit` y actualizar lo que se pueda.
2. Probar la restauración de un backup.
3. SMTP real con SPF/DKIM; acceso al servidor solo por llave SSH.
4. Prueba de intrusión externa o al menos un escaneo (OWASP ZAP) contra un entorno de pruebas.

## Mensajería (HU-32)

- **Control de acceso:** la usuaria nunca envía un identificador de hilo; el servidor usa su sesión, así que no existe IDOR posible. La Coach solo abre hilos de usuarias activas (otro id → 404).
- **XSS:** el cuerpo se guarda como texto plano y React lo escapa; hay test que lo comprueba.
- **Abuso:** límite de 20 envíos por minuto por cliente, 2000 caracteres por mensaje, un solo aviso por hilo mientras no se lea.
- **Privacidad:** el contenido de los mensajes no se escribe en el log de auditoría ni en los logs de la aplicación.

## Grupos de usuarias (HU-34)

- **Control de acceso:** todos los endpoints de `/coach/groups` exigen rol Coach a nivel de controlador (una usuaria recibe 403) y las usuarias no tienen ninguna ruta ni dato de grupos. Un id de grupo inexistente responde 404 «Grupo no encontrado»; los ids se validan como UUID.
- **Validación de ids:** al crear un grupo o reemplazar sus integrantes, cada `userId` debe existir y tener rol USER; si no, 400 «Alguna usuaria no es válida» sin cambios parciales (todo va en una transacción). Al asignar por grupo, los grupos inexistentes devuelven 404 y la elegibilidad de cada usuaria se valida igual que en una asignación individual.
- **Límites:** máximo 100 integrantes por grupo, 20 grupos por asignación y 100 usuarias tras unir grupos y usuarias sueltas; textos acotados (nombre 80, objetivo 200, descripción 500).
- **Integridad:** nombre único sin distinguir mayúsculas, con comprobación en el servicio, índice único sobre `lower(name)` y conversión de P2002 a 409.
- **Auditoría sin PII:** `GROUP_CREATED`, `GROUP_UPDATED`, `GROUP_MEMBERS_UPDATED` y `GROUP_DELETED` registran solo ids, nombres de campos y conteos (nunca nombres ni correos de integrantes); `WORKOUT_ASSIGNED` agrega `groupIds` cuando se asignó por grupo.
- **Privacidad:** borrar un grupo no borra asignaciones; las usuarias no ven a qué grupos pertenecen ni quiénes los integran.

## Retos diarios (HU-36)

- **Control de acceso:** los endpoints `/coach/daily-challenges` exigen rol Coach y los `/daily-challenges` exigen rol Usuaria, a nivel de controlador. Una usuaria solo opera sobre sus propias participaciones: nunca envía el id de la participación, el servidor la busca por `userId` de la sesión y `challengeId`, así que no hay acceso horizontal (IDOR). Un reto inexistente o sin publicar responde 404 «Reto no encontrado».
- **Reto sin publicar:** la usuaria no puede empezarlo (404). Si ya tiene una participación en curso o terminada, puede seguir viéndolo y continuarlo; ver sus imágenes sigue permitido solo mientras la participación está en curso.
- **No se confía en el frontend para la disponibilidad de días:** `currentDay` se calcula en el servidor con la fecha local de la usuaria (`startedOn` y su zona horaria); marcar o desmarcar un día posterior responde 400 «Este día aún no está disponible» aunque la web lo intente. El progreso, el porcentaje y el paso a COMPLETED también salen solo del servidor.
- **Concurrencia e idempotencia:** marcar un día usa `createMany` con `skipDuplicates`; cada marca bloquea la fila de la participación (`SELECT … FOR UPDATE`) dentro de la transacción y el paso `IN_PROGRESS → COMPLETED` es un `updateMany` condicionado al estado, así la notificación de reto completado se envía una sola vez aunque lleguen solicitudes simultáneas. El índice único parcial `DailyChallengeEnrollment_one_active_key` impide dos participaciones EN CURSO del mismo reto (P2002 → 409).
- **Imágenes (excepción de lectura):** además de las del dueño y la Coach, una usuaria puede leer un `MediaAsset` si es la portada o la imagen de un día de un reto diario **publicado** (o de uno que ella tiene en curso). Se resuelve con una consulta por índice en `MediaService.open()`; cualquier otro archivo sigue respondiendo 404. Al guardar, la portada y las imágenes de día deben ser imágenes subidas por la propia Coach.
- **Integridad:** la cantidad de días no cambia ni se borra el reto cuando hay participaciones (400 / 409); `ON DELETE RESTRICT` lo refuerza en la base de datos.
- **Auditoría sin PII:** `DAILY_CHALLENGE_CREATED`, `_UPDATED`, `_PUBLISHED`, `_UNPUBLISHED`, `_DELETED`, `_JOINED`, `_ABANDONED` y `_COMPLETED` registran solo ids y conteos.

## Notificaciones push y correo (HU-37)

- **Consentimiento:** los avisos externos están apagados por defecto. Activar Web Push o correo es una acción explícita de la persona y guarda la fecha (`NotificationPreference.consentAt`); al apagar ambos canales se borra. Puede apagar tipos de aviso individuales y desactivar todo desde su perfil en cualquier momento. Los envíos se vuelven a validar contra esas preferencias justo antes de enviar.
- **Datos guardados:** por suscripción push, el `endpoint`, las claves públicas `p256dh` y `auth` y el `userAgent` (se pueden borrar al desactivar el push; se eliminan solas cuando el servicio de push responde 404/410). Por envío: canal, tipo, estado, intentos y un `lastError` saneado. No se guarda el texto del aviso: se renderiza al enviar.
- **Sin datos personales en logs ni errores:** nunca se registran endpoints, claves ni correos completos (`maskEmail` en el correo); el error de push se reduce al código de estado y `lastError` pasa por un saneador que sustituye URLs, correos y cadenas largas parecidas a tokens y lo limita a 500 caracteres. La bitácora de la Coach no muestra correos ni endpoints. Los enlaces de los avisos solo llevan ids de recursos, nunca tokens.
- **VAPID:** la clave privada (`VAPID_PRIVATE_KEY`) vive solo en el servidor (variable de entorno); la API solo entrega la pública. Genera el par una vez (`npm run vapid:keys -w @neo/api`) y no lo cambies: invalidaría las suscripciones existentes. Si faltan, el push queda apagado y se avisa una vez en el log; la app arranca igual.
- **Control de acceso:** las suscripciones solo las gestiona su dueña (el borrado filtra por `userId`; un endpoint registrado por otra persona pasa a la última que lo registra, porque identifica un navegador, no una cuenta). Máximo 10 suscripciones por persona (se borran las más antiguas). El endpoint debe ser una URL https. Las rutas de plantillas, saludos, ajustes, bitácora y comunicados exigen rol Coach; un comunicado solo lo lee quien lo recibió (404 para las demás).
- **Abuso:** la ruta de prueba admite 3 solicitudes por minuto y envía solo a la propia cuenta; los comunicados admiten máximo 500 destinatarias y solo a usuarias ACTIVAS.
- **Reintentos y duplicados:** la cola usa `dedupeKey` único y un bloqueo consultivo con `FOR UPDATE SKIP LOCKED`, así que varias réplicas no envían el mismo aviso dos veces. Reintentos a 1 min, 5 min, 30 min y 2 h; al quinto fallo el envío queda FAILED.
- **Horario silencioso:** entre 21:00 y 07:00 (editable) en la zona de cada usuaria no se envía nada externo; el aviso se pospone sin gastar intentos.
- **CSP y service worker (web):** la CSP de Caddy añade explícitamente `worker-src 'self'` y `manifest-src 'self'` (el resto no cambia: `script-src 'self'`, sin scripts externos). El service worker (`/sw.js`, scope `/`) solo muestra notificaciones y enfoca/abre ventanas **del mismo origen** (cualquier otra URL del payload se reemplaza por `/`); no intercepta `fetch`, no cachea y no recibe datos sensibles (el payload lleva título, texto breve y una ruta). `sw.js` y el manifiesto se sirven con `Cache-Control: no-cache` para que las actualizaciones lleguen de inmediato. El permiso del navegador se pide solo al pulsar el botón.
- **Auditoría sin PII:** `ANNOUNCEMENT_SENT`, `NOTIFICATION_TEMPLATE_UPDATED`, `NOTIFICATION_TEMPLATE_RESET`, `GREETING_CREATED`, `GREETING_UPDATED`, `GREETING_DELETED` y `NOTIFICATION_SETTINGS_UPDATED` registran solo ids, campos y conteos.

## Videos de YouTube

- **Detección de incrustación bloqueada:** el reproductor (`youtube-nocookie.com`) informa errores por `postMessage`. Neo solo acepta mensajes con `event.origin` igual a `https://www.youtube-nocookie.com` **y** `event.source` igual a la ventana de su propio iframe; todo lo demás (otro origen, datos que no son JSON, eventos distintos de `onError`) se ignora.
- **Sin scripts externos:** no se carga `iframe_api`; la CSP no cambia (`script-src 'self'`, `frame-src https://www.youtube-nocookie.com`).
- **Enlaces a YouTube:** el botón «Ver en YouTube» abre en otra pestaña con `rel="noopener noreferrer"`, y el ID se codifica con `encodeURIComponent`.
