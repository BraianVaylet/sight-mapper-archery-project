# Documento tecnico — Sight Mapper

> Como se construye. Estructura y fronteras en [ARQUITECTURA.md](ARQUITECTURA.md); reglas en la
> [spec](spec/SIGHT-MAPPER-SPEC.md); errores en [errors.md](errors.md).

---

## 1. Stack

| Capa          | Eleccion                                                                                  |
| ------------- | ----------------------------------------------------------------------------------------- |
| Lenguaje      | TypeScript `strict` (+ `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`)           |
| Runtime       | Node 22 LTS                                                                               |
| API           | Hono · `@hono/node-server` · `@hono/zod-openapi` (OpenAPI desde el registro de rutas)     |
| Auth          | Better Auth (email+password, plugin `username`, Google, verificacion, reset, rate limit)   |
| Persistencia  | MongoDB Atlas (replica set) · Mongoose 9 · `migrate-mongo`                                |
| Validacion    | Zod 4 en `@sight-mapper/schemas`                                                          |
| Tiempo        | `Temporal` (polyfill `@js-temporal/polyfill` hasta que sea nativo)                        |
| IDs           | UUIDv7 (`uuid` v7) generado en el cliente                                                 |
| Logs          | Pino (JSON) · `pino-pretty` solo en dev                                                   |
| Email         | Resend                                                                                    |
| Front         | React 19 · TanStack Router / Query / Form / Table · Tailwind v4 · Zustand · Nuqs · Motion |
| i18n          | Catalogos tipados de `@sight-mapper/i18n` (`createTranslator`) con `I18nProvider` propio    |
| PWA           | `vite-plugin-pwa` (Workbox), `registerType: 'prompt'`                                     |
| Graficos      | SVG propio para la regla; curva con SVG propio (sin libreria de charts en el MVP)         |
| Testing       | Vitest 4 · Testing Library · MSW · `mongodb-memory-server` (replset) · Playwright · fast-check |
| Tooling       | pnpm + Turborepo 2 · ESLint (flat) + Prettier · husky + lint-staged · commitlint          |
| Infra         | Railway (un servicio por app, `staging` y `prod`) · MongoDB Atlas · GitHub Actions        |

## 2. Configuracion y entornos

| Entorno   | Donde                         | Datos                                    |
| --------- | ----------------------------- | ---------------------------------------- |
| `local`   | `pnpm dev`                    | Mongo en memoria (replset) o Atlas dev   |
| `test`    | Vitest / CI                   | `mongodb-memory-server` replset          |
| ~~`staging`~~ | [~] no existe: un solo entorno mientras la app sea libre (F0-20) | — |
| `prod`    | Railway, `*.up.railway.app`   | Atlas M0 (gratis, sin backups propios) + copia nocturna a un bucket privado |

Variables de entorno (validadas con Zod al arrancar; si falta una, el proceso no levanta):

| Variable                 | App  | Ejemplo / nota                                   |
| ------------------------ | ---- | ------------------------------------------------ |
| `NODE_ENV`               | api  | `production`                                     |
| `APP_ENV`                | api  | `local \| staging \| prod`                       |
| `PORT`                   | api  | `3000`                                           |
| `MONGODB_URI`            | api  | secreto                                          |
| `BETTER_AUTH_SECRET`     | api  | secreto, 32+ bytes                               |
| `BETTER_AUTH_URL`        | api  | URL publica de la API                            |
| `GOOGLE_CLIENT_ID`       | api  |                                                  |
| `GOOGLE_CLIENT_SECRET`   | api  | secreto                                          |
| `RESEND_API_KEY`         | api  | secreto                                          |
| `EMAIL_FROM`             | api  | `Sight Mapper <no-reply@…>`                      |
| `CORS_ORIGINS`           | api  | lista separada por comas, sin comodines          |
| `LOG_LEVEL`              | api  | `info`                                           |
| `VITE_API_URL`           | pwa  | URL publica de la API; vacia = mismo origen (Caddy hace de proxy de `/api/*`) |
| `API_UPSTREAM`           | pwa  | API por la red privada de Railway, `api.railway.internal:3000` (Caddy) |
| `AUTH_REQUIRE_EMAIL_VERIFICATION` | api | `true` por defecto; `false` temporal para probar sin Resend |
| ~~`VITE_APP_VERSION`~~   | pwa  | ~~inyectada en build desde `package.json`~~ [~] reemplazada: `vite.config.ts` lee el `version` del `package.json` raiz (RF-X-03) |

Secretos solo en Railway y en GitHub Actions secrets. `.env.example` sin valores reales. El hook de
pre-escritura bloquea patrones de secretos.

## 3. Convenciones de codigo

- Codigo, identificadores, commits y nombres de campos en **ingles**; docs en español; UI por
  catalogo.
- Prohibido: `any`, `console.log`, TODOs sueltos, `new Date()` fuera del traductor de persistencia,
  logica de negocio en componentes React, strings de usuario fuera de catalogos, `skip` para
  paginar, importar entre modulos.
- El reloj se **inyecta**: `now: () => Temporal.Instant`.
- Todo componente que trae datos acepta un cliente inyectable.
- Commits convencionales; scopes: `repo, docs, domain, schemas, types, i18n, ui, client, api,
  pwa, account, equipment, calculator, ci, infra, e2e`.
- Ramas: `main` protegida; trabajo en `feat/…`, `fix/…`, `docs/…`; PR con template y CI verde.

## 4. Convenciones de la API

| Tema               | Regla                                                                                      |
| ------------------ | ------------------------------------------------------------------------------------------ |
| Prefijo            | `/api/v1/*` · Better Auth en `/api/auth/*` · `/health`, `/ready` fuera de prefijo          |
| Formato            | JSON UTF-8. Nombres de campo `camelCase`                                                   |
| Exito              | El recurso (`200`/`201`). Listado: `{ items: T[], nextCursor: string \| null }`            |
| Error              | Envelope unico (ver [errors.md](errors.md)). Sin prosa                                     |
| Paginacion         | `?limit=` (1–100, default 25) y `?cursor=` opaco. Nunca `skip`                             |
| IDs                | UUIDv7 del cliente en el body de `POST` (`id`). Se valida version y timestamp razonable    |
| Idempotencia       | `Idempotency-Key` **obligatoria** en `POST`; misma clave + mismo cuerpo → misma respuesta; misma clave + otro cuerpo → `SM-CORE-409-001`. TTL 24 h |
| Concurrencia       | Respuestas incluyen `version` y header `ETag: "<version>"`. `PATCH`/`PUT`/`DELETE` exigen `If-Match` (`SM-CORE-428-001` si falta, `SM-CORE-412-001` si no coincide) |
| Recurso ajeno      | `404` (`SM-CORE-404-002`), nunca `403`                                                     |
| Soft delete        | `DELETE` marca `deletedAt`; las lecturas lo excluyen salvo endpoints de papelera           |
| Transiciones       | Endpoints de accion: `POST /:id/archive`, `/unarchive`, `/restore`. Nunca `PATCH { status }` |
| Request id         | Header `X-Request-Id` de entrada (si es UUID valido) o generado; devuelto en respuesta     |
| Rate limit         | Auth: 5 intentos / 15 min por IP+identificador. API: 300 req / 5 min por usuario           |
| OpenAPI            | Generado del registro de rutas en `/api/v1/openapi.json` (no publico en prod)              |

## 5. Endpoints (MVP)

### 5.1 Salud y auth

| Metodo | Ruta                      | Descripcion                                    |
| ------ | ------------------------- | ---------------------------------------------- |
| GET    | `/health`                 | El proceso vive                                |
| GET    | `/ready`                  | Vive y Mongo responde (`ping` < 1 s)           |
| *      | `/api/auth/*`             | Better Auth: sign-up, sign-in (email/username), social Google, verify, forgot/reset, sign-out, session |

### 5.2 Account

| Metodo | Ruta                              | Descripcion                          | Errores                       |
| ------ | --------------------------------- | ------------------------------------ | ----------------------------- |
| GET    | `/api/v1/me`                      | Perfil + preferencias + version app minima | —                       |
| PATCH  | `/api/v1/me/preferences`          | `locale`, ~~`unitSystem`~~ [~] `units` (parcial: `marks`, `bow`, `arrows`, `sight`), `theme`, [+] `doctorToleranceMm` (`null` = default) | CORE-400 |
| PUT    | `/api/v1/me/quick-access`         | `{ setupId, arrowSetId } \| null`    | ACC-422-001                   |
| GET    | `/api/v1/me/export`               | JSON con todos los datos (~~`schemaVersion: 1`~~ [~] 4, con archivado y papelera, unidades canonicas, sin `userId`) | — |
| POST   | `/api/v1/me/deletion-request`     | Pide la baja                         | ACC-409-001                   |
| DELETE | `/api/v1/me/deletion-request`     | Cancela la baja (**sin** `If-Match`: la salida de una baja debe funcionar aunque el perfil haya cambiado) | ACC-404-001 |
| POST   | `/api/v1/feedback`                | [+] Un comentario del arquero `{ id, message, appVersion }`; 5 por dia (F1-48) | CORE-400, CORE-429-001 |

### 5.3 Equipment (patron igual para `bows`, `sights`, `arrow-sets`)

| Metodo | Ruta                                 | Descripcion                               | Errores                        |
| ------ | ------------------------------------ | ----------------------------------------- | ------------------------------ |
| GET    | `/api/v1/bows?status=&cursor=&limit=`| Listado (default `active`)                | —                              |
| POST   | `/api/v1/bows`                       | Alta                                      | CORE-400, BOW-422-001          |
| GET    | `/api/v1/bows/:id`                   | Detalle + `usage: { setups, marks }`      | CORE-404-002                   |
| PATCH  | `/api/v1/bows/:id`                   | Edicion parcial                           | CORE-400/412/428               |
| POST   | `/api/v1/bows/:id/archive`           | Archivar                                  | —                              |
| POST   | `/api/v1/bows/:id/unarchive`         | Desarchivar                               | —                              |
| DELETE | `/api/v1/bows/:id`                   | Borrado (soft) protegido                  | BOW-409-001                    |

Particularidad de `sights`: `PATCH /api/v1/sights/:id` con cambio de `scale.unit` o
`scale.unitSizeMm` y marcas existentes exige `scaleChangeStrategy` (`SGT-409-003`); reducir rango
con marcas afuera → `SGT-409-002`.

### 5.4 Calculator

| Metodo | Ruta                                          | Descripcion                                       | Errores                              |
| ------ | --------------------------------------------- | ------------------------------------------------- | ------------------------------------ |
| GET    | `/api/v1/setups?status=&cursor=`              | Home: con resumen de arco, mira, flechas, conteo de marcas | —                           |
| POST   | `/api/v1/setups`                              | Alta                                              | STP-409-001, STP-422-001/002         |
| GET    | `/api/v1/setups/:id`                          | Detalle expandido (bow, sight con escala, arrowSets) | CORE-404-002                      |
| PATCH  | `/api/v1/setups/:id`                          | `name`, `isFavorite`, `arrowSetIds`               | STP-409-002, STP-422-001             |
| POST   | `/api/v1/setups/:id/archive` · `/unarchive`   |                                                   |                                      |
| DELETE | `/api/v1/setups/:id`                          | A la papelera (cascada soft)                      |                                      |
| GET    | `/api/v1/setups/trash`                        | Papelera                                          |                                      |
| POST   | `/api/v1/setups/:id/restore`                  | Restaurar (≤ 30 dias)                             | STP-410-001                          |
| GET    | `/api/v1/setups/:id/marks?arrowSetId=`        | Todas las marcas del par (tope 500, sin paginar)  | MARK-422-002                         |
| POST   | `/api/v1/marks`                               | Alta; `replace: true` para reemplazar duplicada   | MARK-409-001, MARK-422-001/002       |
| PATCH  | `/api/v1/marks/:id`                           | Edicion                                           | MARK-409-001, MARK-422-001           |
| DELETE | `/api/v1/marks/:id`                           | Soft delete                                       |                                      |
| POST   | `/api/v1/marks/:id/restore`                   | Deshacer (≤ 30 dias)                              | MARK-410-001, MARK-409-001, MARK-422-001 |

Ejemplo `POST /api/v1/marks`:

```http
POST /api/v1/marks
Idempotency-Key: 019a3c5f-7b1e-7c2a-9d40-5f1f3e2a8b10
Content-Type: application/json

{
  "id": "019a3c5f-7b1d-7e55-8f0e-0c4c1b9f2a77",
  "setupId": "019a2f10-...",
  "arrowSetId": "019a2f0c-...",
  "distanceM": 40,
  "scaleValueMm": 35,
  "measuredAt": "2026-10-29T15:20:00Z",
  "note": null
}
```

`201` → la marca con `version: 1`. El cliente ya convirtio `3.5` (escala `custom`, 10 mm/unidad) a
`35` mm.

## 6. Persistencia

- Un modelo Mongoose por coleccion, **solo** en `infrastructure/` de su modulo.
- `_id: String` (UUIDv7). `versionKey: false`; `version` propio, incrementado en el `update` con
  filtro `{ _id, userId, version }` (si no matchea → 412).
- **Plugin de aislamiento** global: toda query (`find*`, `update*`, `delete*`, `aggregate`,
  `countDocuments`) sin `userId` en el filtro lanza `IsolationViolationError` (500 + alerta). Solo
  los jobs de sistema lo desactivan explicitamente con `{ bypassIsolation: 'job:<nombre>' }`.
- Soft delete: los repositorios agregan `deletedAt: null` por defecto.
- Indices: definidos en migraciones (`migrate-mongo`), **no** con `autoIndex` en prod. Lista en
  [DICCIONARIO.md](DICCIONARIO.md) §4. Verificar en F0-11 que `partialFilterExpression` con
  `{ deletedAt: { $type: 'null' } }` funcione en la version de Atlas usada.
- Migraciones: corren **antes** del deploy desde un solo lugar (job de release de Railway). Prohibido
  tocar Atlas a mano.
- [+] Migracion de datos de F1-37: `profiles.unitSystem` → `units: { marks: <unitSystem>, bow:
  'imperial', arrows: 'imperial', sight: 'metric' }` y `$unset` de `unitSystem`; idempotente (solo
  toca perfiles sin `units`), con test contra mongodb-memory-server. Archivo
  `apps/api/migrations/20261117000000-profile-units.js`: usa el driver de Mongo como toda
  migracion, asi que el plugin de aislamiento (Mongoose) no participa.
- Traductor de persistencia: `Temporal.Instant ⇄ Date` en el borde del repositorio.

## 7. Autenticacion (Better Auth)

- Adaptador MongoDB de Better Auth sobre la misma base.
- Email + password (min 8), plugin `username` (login por email **o** username; username unico,
  3–30, `[a-z0-9._]`), Google (`socialProviders.google`).
- `requireEmailVerification: true`; emails via Resend con plantillas ES/EN segun el locale del
  navegador al registrarse.
  - Interruptor temporal `AUTH_REQUIRE_EMAIL_VERIFICATION=false` (default `true`): el registro deja
    entrar sin email de verificacion y Resend deja de ser obligatorio (los links de reset solo se
    loguean). Para probar en un entorno hosteado antes de tener dominio y Resend; se saca al cerrar F0-20.
- Reset: token de un solo uso, 1 h; al cambiar la contraseña se revocan las demas sesiones.
- Cookies `httpOnly`, `Secure`, `SameSite=Lax`. PWA y API en el **mismo sitio** (subdominios del
  mismo dominio) para que Lax funcione: depende de la decision abierta de dominio (spec §17.1).
- Hook `user.create.after` → emite `UserRegistered` (crea `Profile`).
- Los errores de Better Auth se mapean a codigos `SM-AUTH-*` en un adaptador (la PWA nunca ve
  mensajes en prosa del proveedor).

## 8. PWA

- **Service worker** con `vite-plugin-pwa`:
  - precache del shell (HTML, JS, CSS, fuentes, iconos);
  - ~~runtime `StaleWhileRevalidate` para `GET /api/v1/*` de lectura → con el cache poblado, la
    pantalla de la mira se puede **consultar** sin señal (escritura offline: F4);~~ [~] nunca se
    implemento: la API no pasa por el cache del service worker (hay un E2E que lo verifica). Hoy, sin
    señal, la app no muestra las marcas. Lo resuelve el bloque 2 con los datos en el telefono,
    separados por arquero (F4-01, ADR-014);
  - [+] **sin señal (ADR-014):** la copia (cache de Query en IndexedDB, `sm-cache:<userId>`) y la cola de
    marcas y deriva no confirmadas (`packages/client/src/outbox/`) son almacenes separados; la
    pantalla aplica la cola sobre la copia al leer. `opId` es la `Idempotency-Key`;
  - `registerType: 'prompt'` → `UpdatePrompt` "Hay una version nueva · Actualizar".
- Version visible: ~~`VITE_APP_VERSION` en login y Perfil~~ [~] `__APP_VERSION__`, el `version` del `package.json` raiz, en Ajustes
  (fuera de produccion, con `+<sha corto>`; RF-X-03). `GET /api/v1/me` devuelve
  `minClientVersion` (`MIN_CLIENT_VERSION` en el modulo `account`); ~~si la PWA es menor, fuerza
  actualizar~~ [~] si la PWA es menor, avisa, frena la cola de marcas y deja leer (F4-05). La cola
  pregunta el minimo al servidor antes de salir, no a la copia del telefono.
- **Acceso rapido:** al **abrir la app** (la primera pantalla tras la sesion, tambien despues de entrar),
  si cae en `/` y `profile.quickAccess` existe, el router redirige a `/setups/:id?arrowSet=`. Volver al
  Home despues, o entrar por un link a otra pantalla, no redirige. Sin perfil en 2,5 s la app abre en el Home.
  [+] Con una copia del perfil en el telefono espera al servidor 1 s como mucho y usa la copia; sin señal, al
  instante (F4-02).
- **Optimismo:** `useMutation` con `onMutate` (escribe en cache), `onError` (rollback + toast con
  `t(messageKey, params)`), `onSettled` (invalida). Toast con "Deshacer" llama al endpoint inverso
  (`restore` o `DELETE`).
- **Formateo:** `Intl.NumberFormat(locale)` + quantum; parser propio que acepta coma/punto y
  fracciones.
- **Impresion (MVP):** ruta `/setups/:id/print` con CSS `@media print`; el navegador genera el PDF.
  El tape a escala real (MAKER, F2) usara PDF generado en el cliente con factor `72/25.4` y
  calibracion.

## 9. i18n

- `@sight-mapper/i18n`: `locales/es.ts` y `locales/en.ts` con la misma forma (TS en vez de JSON: el compilador exige la paridad y se infieren los `{{params}}`); tipos generados para que una clave
  inexistente sea **error de compilacion**. Test que verifica paridad de claves ES/EN.
- Namespaces: `common`, `auth`, `equipment`, `setups`, `sight`, `calc`, `doctor`, `account`,
  `errors`.
- La API devuelve `messageKey` (`errors.<modulo>.<clave>`) y `params`; el cliente traduce. →
  [ADR-004](adr/004-i18n.md)

## 10. Testing

| Nivel        | Herramienta                          | Donde                         | Que cubre                                         |
| ------------ | ------------------------------------ | ----------------------------- | ------------------------------------------------- |
| Unitario     | Vitest (+ fast-check en `domain`)    | `*.test.ts` junto al codigo   | dominio, schemas, casos de uso con repos fake     |
| Integracion  | Vitest + `mongodb-memory-server` replset | `apps/api/tests/`         | rutas reales contra Mongo real, transacciones     |
| Componentes  | Vitest + Testing Library + MSW       | `apps/pwa/src/**/*.test.tsx`  | features con cliente inyectado                    |
| E2E          | Playwright                           | `e2e/`                        | flujo critico del MVP en movil (360) y desktop    |

Los **siete tests no negociables** y la cobertura por zona estan en la spec §13. El CI falla si
baja la cobertura de una zona.

Suite de aislamiento: recorre `core/registry`, y para cada ruta con `:id` crea el recurso con el
usuario A y lo pide con el B esperando 404; para listados verifica que B no vea nada de A. Una ruta
registrada sin fixture de ataque rompe el test.

## 11. CI/CD

GitHub Actions en cada PR y en `main`:

1. `pnpm install --frozen-lockfile`
2. `pnpm lint` · `pnpm typecheck` · `pnpm format:check`
3. `pnpm test:coverage` (gates por zona)
4. `pnpm build`
5. `pnpm test:e2e` (smoke en PR, completo en `main`)
6. Escaneo de dependencias y secretos
7. [+] `ops/backup/test.sh`: la copia de la base va y vuelve, y cada falla se nota (F0-20)

Deploy: ~~Railway despliega `main` a **staging** automaticamente; **prod** por promocion manual del
mismo build tras verificar staging.~~ [~] Railway despliega `main` al unico entorno. Migraciones como
paso de release previo al arranque. Paso a paso: `docs/runbooks/release-mvp.md`.

## 12. Deploy en Railway

| Servicio      | Build                                  | Start                         | Healthcheck |
| ------------- | -------------------------------------- | ----------------------------- | ----------- |
| `api`         | `pnpm turbo build --filter=api...`     | `node apps/api/dist/main.js`  | `/ready`    |
| `pwa`         | `pnpm turbo build --filter=pwa...`     | servidor estatico (Caddy) con headers de seguridad y fallback SPA | `/` |
| `backup`      | `ops/backup/Dockerfile` (Alpine, `mongodb-tools`, `rclone`) | cron `0 7 * * *` UTC: `backup.sh` y termina | — |

Cada servicio con su `railway.json`. Healthcheck en `/ready`, no en `/health`: un servicio que
responde pero no puede leer nada no esta listo.

En el repo (2026-11-16, sin desplegar todavia):

- `apps/api/railway.json`: Railpack, migraciones como `preDeployCommand`, `/ready` y reinicio
  ante falla.
- `apps/pwa/railway.json` + `apps/pwa/Dockerfile`: build en Node 22 y Caddy para servir.
- `apps/pwa/Caddyfile`: fallback de SPA, `/assets/*` inmutable un año, `no-cache` para lo que
  anuncia versiones nuevas, HSTS y CSP.
  - La CSP admite el script inline del tema por su hash. `scripts/csp.test.mjs` falla si
    `index.html` cambia y el hash no.
  - `connect-src` toma el origen de la API de la variable `API_ORIGIN`.

En Railway, cada servicio apunta a su archivo ("Config file path": `/apps/api/railway.json`,
`/apps/pwa/railway.json`, `/ops/backup/railway.json`), con la raiz del repo como contexto. ~~La PWA
necesita `VITE_API_URL` (build) y `API_ORIGIN` (Caddy).~~ [~] La PWA necesita `API_UPSTREAM`; las otras
dos, solo si la API estuviera en otro origen.

La copia (`ops/backup/backup.sh`) usa un usuario de solo lectura y un bucket privado de Railway: los
artefactos de GitHub no sirven, porque el repositorio es publico. Borra las copias de mas de 30 dias
solo despues de guardar y comprobar una nueva. `scripts/check-restore.mjs` compara la base restaurada
con la original (documentos e indices por coleccion).

## 13. Jobs

Scheduler in-process (`core/jobs`), un tick por minuto, lock por job en `jobLocks` con
`lockedUntil` (si hay varias instancias, corre una). El lock se toma con una sola escritura atomica y se
sostiene **hasta el fin de la ventana** del job (`intervalMs`): corre una vez por ventana en todas las
instancias, y un job que termina antes no lo repite otra instancia mas lenta. Si el dueño cae, la ventana
siguiente lo corre de nuevo. Cada job es idempotente y escribe `jobRuns` (estado, duracion, conteos y el
mensaje del error, sin stack; el stack va al log).
Lista en la spec §12.

## 14. Presupuestos de rendimiento

| Recurso                         | Presupuesto          |
| ------------------------------- | -------------------- |
| JS inicial de la PWA (gzip)     | ≤ 180 KB             |
| LCP movil 4G                    | < 2.5 s              |
| p95 API (lecturas)              | < 150 ms             |
| p95 API (escrituras de marcas)  | < 250 ms             |
| Calculo completo 50 marcas      | < 16 ms (un frame)   |

Se mide con Lighthouse CI en PR (PWA) y con `durationMs` de los logs (API). El "4G" de RNF-01 es
el **"4G lento" de Lighthouse** (1,6 Mbps, RTT 150 ms, CPU 4x; decision del autor, 2026-11-09).
El JS inicial es **gate** (hoy ~171 KB). El LCP queda como **aviso**: el login renderizado en el
cliente da ~2,6 s, y React con TanStack Router, Query y Form ya son ~130 KB gzip. **Decision del
autor (2026-11-16):** el LCP queda como aviso; no se prerenderizan las pantallas publicas por ahora.
Si el aviso sube de ~2,6 s, se revisa que entro al arranque. [+] Con las fuentes propias (ADR-012) el
aviso queda en ~3,1 s; **decision del autor (2026-11-17):** se acepta, sin recortar pesos.

[+] Fuentes propias (ADR-012): 8 woff2 subset latin (~150 KB) con `font-display: swap`, servidas con
hash desde `/assets/` (cache inmutable de Caddy) y precacheadas por el service worker (`globPatterns`
incluye `woff2`). No cuentan para el gate de JS. Vigilar el aviso de LCP (~2,6 s): si sube, precargar
solo Plex Sans 400 y Chakra Petch 700 o recortar pesos.

Reglas para que el JS inicial no crezca:

- zod clasico no entra al arranque: no se recorta por tree-shaking. Lo que corre al pintar usa
  `zod/mini`. Los schemas compartidos se cargan cuando hacen falta (al enviar un formulario, en
  la primera llamada).
- Las pantallas publicas no se dividen en chunks.
- Las librerias van en un solo chunk `vendor`.
