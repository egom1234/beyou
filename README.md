# Be you.

Web, reservas y panel de la peluquería Be you. en Parets del Vallès. En construcción.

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
`npm run lint`, `npm run typecheck`, `npm test`, `npm run build` y `npm run test:e2e` (la primera vez: `npx playwright install chromium`).

## Emails
Sin configurar nada, no se envía ninguno: se guardan y se leen en Ajustes > Emails. Para enviarlos hacen falta `RESEND_API_KEY` y `EMAIL_FROM` (con un dominio verificado en Resend), y `SITE_URL` con la dirección pública de la web.

Una tarea programada (`triggers` en `wrangler.jsonc`) envía cada 15 minutos los recordatorios y reintenta los fallidos. En local no se ejecuta sola: `npm run test:e2e` la comprueba.

## Antes de publicar la web
En Ajustes, marca «Web lista para el público» cuando precios, horario y equipo sean reales. Hasta entonces la web avisa de que está en preparación y pide a los buscadores que no la muestren. Aviso legal, privacidad y cookies son plantillas: necesitan titular, NIF, email y revisión legal.

## Datos provisionales
Precios, duraciones, horario y equipo son ejemplos. Faltan por confirmar el email y los dos festivos locales. Los demás festivos deben revisarse cada año con el calendario oficial.
