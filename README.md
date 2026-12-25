# Be you.

Web, reservas y panel de la peluquería Be you. en Parets del Vallès.

## Instalación local
Requiere Node 24 o superior.

```bash
npm install
cp .dev.vars.example .dev.vars   # rellena AUTH_SECRET con: openssl rand -base64 32
npm run cf-typegen
npm run db:migrate
npm run db:seed                  # datos de ejemplo; no pisa cambios existentes
npm run admin:create             # pide nombre, email y contraseña
npm run dev
```

Reserva: http://localhost:3000/reservar. Web: http://localhost:3000. Panel: http://localhost:3000/admin.

## Comprobaciones
`npm run lint`, `npm run typecheck`, `npm test`, `npm run build` y `npm run test:e2e` (la primera vez: `npx playwright install chromium`). `npm run test:turnstile` prueba el antispam con las claves de test de Cloudflare: necesita internet y un build reciente de `npm run test:e2e`.

## Emails
Sin configurar nada, no se envía ninguno: se guardan y se leen en Ajustes > Emails. Para enviarlos hacen falta `RESEND_API_KEY` y `EMAIL_FROM` (con un dominio verificado en Resend), y `SITE_URL` con la dirección pública de la web.

Una tarea programada (`triggers` en `wrangler.jsonc`) envía cada 15 minutos los recordatorios y reintenta los fallidos. En local no se ejecuta sola: `npm run test:e2e` la comprueba.

## Despliegue en Cloudflare
Hace falta una cuenta con **Workers Paid** (5 USD al mes en diciembre de 2026). El plan gratuito permite 10 ms de CPU por petición: en pruebas locales, las páginas usan unos 11 ms y entrar en el panel unos 140 ms, porque la contraseña se protege con un cálculo costoso a propósito.

Solo la primera vez:

```bash
npx wrangler login
npx wrangler d1 create beyou --jurisdiction eu  # copia el database_id en wrangler.jsonc
npx wrangler r2 bucket create beyou-images --jurisdiction eu
npx wrangler d1 migrations apply DB --remote
npm run db:seed -- --remote                    # opcional: datos de ejemplo
npm run deploy
npx wrangler secret put AUTH_SECRET            # uno nuevo: openssl rand -base64 32
npx wrangler secret put SITE_URL               # https://tu-dominio
npm run admin:create -- --remote
```

La web da error hasta que estén `AUTH_SECRET` y `SITE_URL`. Después:

1. **Dominio**: en Cloudflare, Workers > beyou > Settings > Domains & Routes. Debe coincidir con `SITE_URL`.
2. **Antispam**: crea un widget de Turnstile para el dominio y guarda `TURNSTILE_SITE_KEY` y `TURNSTILE_SECRET_KEY` con `wrangler secret put`.
3. **Emails**: verifica el dominio en Resend y guarda `RESEND_API_KEY` y `EMAIL_FROM` igual.
4. En Ajustes no debe quedar ningún aviso de configuración pendiente. Haz una reserva de prueba y cancélala.

Para publicar cambios: haz una copia, aplica las migraciones nuevas y despliega.

```bash
npm run backup
npx wrangler d1 migrations apply DB --remote
npm run deploy
```

Si algo sale mal, `npx wrangler rollback` vuelve a la versión anterior del código, no de los datos.

Cambiar `AUTH_SECRET` cierra todas las sesiones.

## Copias de seguridad
- **Automática**: D1 permite volver a cualquier momento de los últimos 30 días (7 en el plan gratuito). Sobrescribe la base actual: `npx wrangler d1 time-travel restore beyou --timestamp=FECHA`.
- **Propia**: `npm run backup` guarda una copia en `backups/`, fuera de git. Hazla al menos una vez al mes y con el salón cerrado: bloquea la base mientras dura. Contiene datos de clientes: guárdala cifrada y borra las antiguas.
- **Restaurar una copia propia** en una base nueva y vacía: `npx wrangler d1 create beyou-2 --jurisdiction eu`, pon su nombre y su id en `wrangler.jsonc`, ejecuta `npx wrangler d1 execute beyou-2 --remote --file backups/ARCHIVO.sql` y despliega.
- Las fotos están en R2 y no entran en la copia: conserva los originales.

## Antes de publicar la web
En Ajustes, marca «Web lista para el público» cuando precios, horario y equipo sean reales. Hasta entonces la web avisa de que está en preparación y pide a los buscadores que no la muestren. Aviso legal, privacidad y cookies son plantillas: necesitan titular, NIF, email y revisión legal.

## Datos provisionales
Precios, duraciones, horario y equipo son ejemplos. Faltan por confirmar el email y los dos festivos locales. Los demás festivos deben revisarse cada año con el calendario oficial.
