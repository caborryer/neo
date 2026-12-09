# Neo — Guía de despliegue

Despliegue en un único servidor Linux con Docker Compose: **Caddy** (HTTPS automático) + **API NestJS** + **PostgreSQL**. Los archivos están en `docker-compose.prod.yml`, `deploy/` y `scripts/`.

> ¿Prefieres no administrar un servidor? Ver la alternativa en Railway: [`RAILWAY.md`](RAILWAY.md).

> Estos artefactos se validaron estáticamente (`docker compose config`, `bash -n`). Haz el primer despliegue en un servidor de pruebas antes de usar el real.

## 1. Requisitos
- VPS con 2 GB de RAM, Docker Engine + plugin Compose.
- Un dominio (ej. `neo.tudominio.com`) con registro **A** apuntando a la IP del servidor.
- Puertos 80 y 443 abiertos (Caddy necesita ambos para obtener el certificado).
- Un servidor SMTP real (Brevo, SES, Mailgun, etc.) para invitaciones y recuperación de contraseña.

## 2. Primer despliegue
```bash
git clone <repo> neo && cd neo
cp deploy/env.production.example .env.production
nano .env.production      # completa TODO; genera secretos con: openssl rand -hex 32
docker compose -f docker-compose.prod.yml --env-file .env.production up -d --build
```
Al arrancar: PostgreSQL → `migrate` (aplica `prisma migrate deploy` y termina) → `api` → `web` (Caddy). La API **se niega a arrancar** en producción si detecta secretos de ejemplo, secretos iguales, `WEB_ORIGIN` sin https o `COOKIE_SECURE=false`.

Requisito: `apps/api/prisma/migrations` debe estar commiteado en el repositorio.

### Crear la Coach
Una sola vez, tras el primer despliegue (el entrypoint de la imagen ejecuta el seed con `RUN_SEED=true` y luego el comando `true`; no hace nada si la Coach ya existe):
```bash
docker compose --env-file .env.production -f docker-compose.prod.yml run --rm \
  -e RUN_SEED=true -e SEED_COACH_EMAIL=coach@tudominio.com -e SEED_COACH_PASSWORD='ClaveLarga123!' \
  api true
```
La imagen incluye `ts-node` y `prisma/seed.ts`. Cambia la clave en el primer inicio de sesión.

## 3. Verificación
- `https://neo.tudominio.com` carga y muestra el login.
- `https://neo.tudominio.com/api/v1/health` responde `{"data":{"status":"ok","database":true,...}}`.
- Inicia sesión como Coach y crea una usuaria de prueba: debe llegar el correo de invitación.
- `docker compose -f docker-compose.prod.yml ps` → `api` y `web` en estado *healthy/running*.

## 4. Actualizar
```bash
git pull
docker compose -f docker-compose.prod.yml --env-file .env.production up -d --build
```
Las migraciones se aplican solas. Haz un backup antes de actualizar si hay migraciones nuevas.

## 5. Copias de seguridad
`scripts/backup.sh` genera un `pg_dump` comprimido y un `tar` de las fotos, verifica la integridad y borra copias de más de 30 días.
```bash
./scripts/backup.sh                         # manual
0 3 * * * cd /opt/neo && ./scripts/backup.sh >> /var/log/neo-backup.log 2>&1   # cron diario
```
Copia los archivos fuera del servidor (rclone, rsync o S3): una copia en el mismo disco no es un respaldo.

**Restaurar:** `./scripts/restore.sh <archivo.sql.gz> [fotos.tar.gz]` (pide escribir `RESTAURAR`; sobrescribe la base). **Prueba una restauración en un servidor de pruebas al menos una vez.**

## 6. Operación
- Logs: `docker compose -f docker-compose.prod.yml logs -f api` (una línea por petición con `X-Request-Id`; no registra cuerpos, cookies ni cabeceras).
- Variables operativas: `TRUST_PROXY=1` (Caddy), `HTTP_LOG`, `SMTP_*`.
- `DISABLE_RATE_LIMIT` es solo para E2E y la API la rechaza en producción.

## 7. Pendientes conocidos
- Las fotos se guardan en disco (volumen `storage`). Si se necesita escalar a varios servidores, implementar el driver S3 (la interfaz de almacenamiento ya está aislada).
- Optimización/redimensionado de imágenes (RNF-08) no está implementada; el límite de subida es 5 MB.
- Recordatorios de comida (`MEAL_REMINDER`): solo se guarda la preferencia; no hay envío automático. Los recordatorios de entrenamiento y de reto diario sí se envían (ver sección 11).
- Sin monitoreo externo: configura un chequeo (UptimeRobot o similar) sobre `/api/v1/health`.

## 8. Montar el servidor desde cero (VPS)
Probado conceptualmente para Hetzner, DigitalOcean, Vultr o Lightsail: cualquier Ubuntu 24.04 con 2 vCPU / 4 GB sirve. Elige región EE. UU. si tus usuarias están en Colombia.

1. **Crear el servidor** con tu llave SSH pública. Anota la IP.
2. **DNS**: registro **A** `neo.tudominio.com` → IP del servidor.
3. **Acceso seguro** (como root, una sola vez):
   ```bash
   adduser deploy && usermod -aG sudo deploy
   rsync --archive --chown=deploy:deploy ~/.ssh /home/deploy
   sed -i 's/^#\?PermitRootLogin.*/PermitRootLogin no/; s/^#\?PasswordAuthentication.*/PasswordAuthentication no/' /etc/ssh/sshd_config
   systemctl restart ssh
   ufw allow OpenSSH && ufw allow 80 && ufw allow 443 && ufw --force enable
   apt update && apt -y upgrade && apt -y install unattended-upgrades fail2ban
   ```
4. **Docker** (como `deploy`): `curl -fsSL https://get.docker.com | sudo sh && sudo usermod -aG docker deploy` y vuelve a entrar.
5. **Código**: `sudo mkdir -p /opt/neo && sudo chown deploy /opt/neo && git clone <repo> /opt/neo`. Si el repo es privado, usa una *deploy key* de solo lectura.
6. Sigue la sección 2 (`.env.production`, `up -d --build`) y la 3 (verificación).
7. **Backups**: cron diario de la sección 5 y copia externa (rclone a otro proveedor).
8. **Monitoreo**: UptimeRobot sobre `/api/v1/health`.

### HostHatch (VPS)
Pasos resumidos para un VPS de HostHatch con Ubuntu 24.04 (el detalle está en los pasos 3 a 7 de arriba y en la sección 2).
1. Crea el VPS (Ubuntu 24.04, 2 vCPU / 4 GB) con tu llave SSH y anota la IP.
2. **Dominio**: HTTPS es obligatorio (cookies de sesión y push). Crea un registro **A** hacia la IP. Mientras no tengas dominio, usa `<ip-con-guiones>.sslip.io` (p. ej. `203-0-113-10.sslip.io` para 203.0.113.10) como `SITE_ADDRESS`.
3. Acceso seguro, Docker y código: pasos 3 a 5 de esta sección (puertos 22, 80 y 443 abiertos).
4. `cp deploy/env.production.example .env.production` y complétalo. Correo: Opción A (`MAIL_PROVIDER=brevo` + `BREVO_API_KEY` + `MAIL_FROM` verificado en Brevo) u Opción B (SMTP, p. ej. `smtp-relay.brevo.com:587`); ver comentarios del archivo.
5. Levanta con `docker compose --env-file .env.production -f docker-compose.prod.yml up -d --build` (sección 2) y crea la Coach (sección 2, "Crear la Coach").
6. Verifica (sección 3), programa backups (sección 5) y actualiza después con `./scripts/deploy.sh` (sección 9).

## 9. Actualizar con un comando: `scripts/deploy.sh`
En el servidor: `./scripts/deploy.sh` hace backup, `git pull`, reconstruye, espera a que `/api/v1/health` responda `"status":"ok"` y, si falla, imprime los logs y el comando para volver atrás.

## 10. Despliegue automático desde GitHub (opcional)
`deploy.yml` (ponlo en `.github/workflows/`) ejecuta `scripts/deploy.sh` por SSH al pulsar *Run workflow* o al publicar una etiqueta `v*`.
1. En el repo: *Settings → Environments → New environment* `production` (activa *Required reviewers* si quieres aprobar cada despliegue).
2. En ese entorno agrega los secretos `DEPLOY_HOST` (IP o dominio), `DEPLOY_USER` (`deploy`) y `DEPLOY_SSH_KEY` (llave privada **dedicada**, cuya pública agregas a `~deploy/.ssh/authorized_keys`).
3. Flujo recomendado: CI en verde en `main` → `git tag v1.0.0 && git push --tags` → se despliega.

## 11. Avisos push y por correo (HU-37)

La API envía avisos por Web Push (principal) y por correo (respaldo) con un worker dentro del mismo proceso.

1. **Genera las claves VAPID una sola vez** (en tu computador o dentro del contenedor): `npm run vapid:keys -w @neo/api`. Copia la pública y la privada.
2. Defínelas en `.env` / variables del servicio `api`: `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` y, si quieres, `VAPID_SUBJECT` (`mailto:tu-correo` o una URL https; por defecto el correo de `MAIL_FROM`). La privada es un secreto: no la publiques ni la subas al repositorio. No cambies el par después: las suscripciones de las usuarias dejan de servir.
3. Sin claves el push queda desactivado (la API avisa una vez en el log y arranca igual); el correo de respaldo sigue funcionando. En `docker-compose.prod.yml` las variables son opcionales.
4. **Una sola réplica de la API.** El worker (cada 20 s) y los recordatorios (cada 5 min) corren en el proceso y usan un bloqueo de Postgres para no duplicar trabajo, pero lo recomendable es una réplica. Si algún día hay más, pon `NOTIFICATIONS_WORKER=off` en las adicionales (también útil en pruebas).
5. Web Push exige HTTPS (`WEB_ORIGIN` con https), algo que la API ya exige en producción.
6. El proxy (Caddy) sirve `/sw.js` y `/manifest.webmanifest` con `Cache-Control: no-cache` y la CSP incluye `worker-src 'self'; manifest-src 'self'`; si usas otro proxy, replica ambos puntos.
7. Verificación: activa los avisos en el perfil de una cuenta de prueba, pulsa «Enviar prueba» y revisa la bitácora de la Coach (`GET /coach/notification-deliveries`).
