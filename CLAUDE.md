@AGENTS.md

# Be you.

Web pública, reservas online y panel para una peluquería. El nombre se escribe siempre "Be you." (sin duplicar el punto al final de una frase).

## Comandos
- `npm run dev`: desarrollo con D1 y R2 locales
- `npm run lint`, `npm run typecheck`, `npm test`, `npm run build`: obligatorios al cerrar cada fase
- `npm run test:e2e`: Playwright sobre el build de Workers, con su propia base en `.wrangler/e2e` (se borra en cada ejecución). `SCREENSHOT_DIR` guarda capturas
- `npx playwright test`: igual, sin recompilar. Usar solo si la app no ha cambiado desde el último build
- `npm run preview`: compila y ejecuta en el runtime de Workers
- `npm run db:generate`, `db:migrate`, `db:seed`, `admin:create`
- `npm run test:turnstile`: antispam con claves de test (internet y build reciente)
- `npm run backup`: copia de producción en `backups/`. `npm run deploy`: publica; solo si se pide
- `npm run cf-typegen`: tras cambiar `wrangler.jsonc` o al clonar

## Convenciones
- Interfaz en español; código y comentarios en inglés
- Instantes en UTC (epoch ms). Horario semanal en minutos locales de Europe/Madrid. Fechas `YYYY-MM-DD`. Dinero en céntimos
- Toda acción o carga del panel comprueba permisos: páginas con `requirePage()`, funciones de `src/lib/panel` con `assertCan()` o `assertAgenda()`
- Validar toda entrada en servidor con Zod
- Leer secretos y bindings con `getEnv()`, no con `process.env`
- Migraciones ya aplicadas no se editan: se añade otra
- El repositorio es público: ni secretos ni datos de clientes

## Decisiones
- Cloudflare: Workers (OpenNext), D1 y R2. Drizzle en lugar de Prisma. Sin Docker
- D1 no tiene restricciones de exclusión: los triggers de `drizzle/0001_booking_guards.sql` rechazan solapes (`SLOT_TAKEN`), cierres y ausencias (`CLOSED`) y pausa (`BOOKING_PAUSED`)
- D1 no tiene transacciones interactivas: cita y tramos se escriben juntos con `db.batch()`, que es atómico
- `scheduled_by = 'online'` aplica cierres; `'panel'` permite saltarlos de forma consciente. Un cierre siempre gana a una apertura
- Al mover una cita, borrar sus `busy_ranges`, actualizarla e insertar los nuevos en el mismo batch
- Sesión JWT, pero rol, estado y `session_version` se leen de la base de datos en cada petición
- Un solo profesional por cita. Las citas pendientes ocupan hueco
- Motor en `src/lib/booking`: `plan`, `ranges`, `availability` y `policy` son puros; `load` y `book` usan la base de datos
- Los huecos parten de la hora de apertura y avanzan en minutos reales (cambio de hora seguro)
- El margen de limpieza se aplica una vez, al final, con el mayor de los servicios combinados, y debe caber en el turno
- Un descanso puede caer en la espera de un tinte; un cierre o ausencia no
- Apertura excepcional sin profesional: trabaja todo el equipo. Con profesional: solo esa persona
- Precios y duraciones se leen siempre de la base de datos, nunca del navegador
- El enlace del cliente (`/cita/[token]`) es un secreto: solo se guarda su hash
- Un cliente se reutiliza solo si coinciden nombre, teléfono y email, y la web nunca edita su ficha. Los duplicados se fusionan en el panel
- Al cambiar la cita por la web se mantienen profesional, precio y duración congelados
- Al cambiar el texto de privacidad, actualizar `PRIVACY_VERSION`
- Antispam: campo trampa, límite por IP y teléfono, y Turnstile si hay `TURNSTILE_SECRET_KEY`
- Colores en `src/app/globals.css`; fuentes Bellefair y Figtree; botones táctiles con `size="touch"`
- Panel: páginas en `src/app/admin/(panel)`; las acciones son finas, usan `panelAction()` y delegan en `src/lib/panel`, que se prueba contra D1
- `PanelError` lleva un mensaje para la persona; cualquier otro error se propaga
- Desde el panel se puede citar fuera de horario tras aceptarlo, pero nunca solapar
- Un cierre no se guarda hasta decidir cada cita afectada
- Solo administración abre, cierra y pausa. Recepción: agenda y clientes. Profesional: su agenda, sin crear citas
- Auditoría de clientes: qué campos cambian, nunca sus valores
- Buscar con `containsText()`, no con LIKE (D1 lo limita a 50 bytes)
- Fotos: el navegador las reduce y elimina su ubicación; R2 las guarda y `/imagenes/[id]` las sirve
- Emails: `queueEmail()` va en el mismo batch que el cambio de la cita; `deliverSoon()` los envía tras responder y nunca lanza errores. Lo que falla lo reintenta la tarea programada
- `worker.ts` es la entrada del Worker: añade a OpenNext la tarea de cada 15 minutos, que llama a `/api/cron` con una firma de `AUTH_SECRET`
- Bodas y eventos (`/eventos`): petición de contacto en `event_requests`, no una cita; no ocupa agenda. Se gestiona en Panel > Eventos
- Todo formulario público pasa por `screen()` (`src/lib/booking/screen.ts`)
- El recordatorio sale 24 h antes, una vez por cita y hora, y no para citas hechas con menos de un día
- Antes de enviar se comprueba que el aviso siga siendo cierto
- El token del enlace se deriva de `AUTH_SECRET` y el id de la cita. Si cambia el secreto, los enlaces ya enviados siguen valiendo hasta el siguiente email de esa cita
- Sin `RESEND_API_KEY` y `EMAIL_FROM`, los emails se guardan en R2 (`outbox/`) y se leen en Ajustes > Emails
- Cambiar de proveedor: implementar `EmailSender` en `src/lib/email/sender.ts`
- Web pública: datos comunes con `loadSite()` y horario con `loadSchedule()`. Equipo y Galería desaparecen del menú si están vacíos
- `site.published` (Ajustes > Web lista para el público): apagado, muestra el aviso de web en preparación y `noindex`
- Nada de terceros sin permiso: el mapa de Google se carga solo al pulsar. Si se añaden cookies o analítica, hay que cambiar la política y pedir consentimiento
- Cabeceras y CSP en `next.config.ts`: un servicio externo nuevo hay que añadirlo ahí
- Turnstile se dibuja a mano (`turnstile.tsx`): el modo automático falla al volver al formulario, y cada respuesta vale una vez
- El export de D1 no se restaura tal cual: `scripts/sql-dump.ts` pone antes todas las tablas
- Requiere Workers Paid: el login usa unos 140 ms de CPU. No rebajar scrypt para evitarlo
- Cache Components desactivado: la agenda debe estar siempre al día

## Fases
1. Base y datos: hecha
2. Motor de disponibilidad con tests: hecha
3. Reserva pública: hecha
4. Panel: hecha
5. Emails: hecha
6. Web y SEO: hecha
7. Revisión final: hecha
