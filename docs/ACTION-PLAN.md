# Plan de accion — Sight Mapper

> Backlog ordenado por fases. Se detallan en tareas **F0 y F1** (la fase en curso y la siguiente);
> el resto son epicas que se desglosan al terminar la fase anterior (spec §15, regla de corte).
> [+] Desde el 2026-12-22 manda el orden por bloques de "Mejoras para uso libre".
>
> Formato de tarea: `### [ ] Fx-NN · Titulo` — `[ ]` sin iniciar · `[~]` en proceso · `[x]` hecha ·
> `[!]` bloqueada · `[-]` cancelada. Puntos en Fibonacci (1 punto ≈ medio dia de trabajo enfocado).
> Toda tarea cumple el DoR antes de empezar y el DoD para cerrarse (spec §20).

---

## Estado

| Fase | Nombre            | Tareas | Puntos | Estado        |
| ---- | ----------------- | ------ | ------ | ------------- |
| F0   | Fundaciones       | 21     | 80     | casi: todo hecho salvo 15 y 19 (casi) y 04 y 20 (bloqueadas) |
| F1   | MVP — Calculator  | 49     | 160    | F1-01 a F1-21 hechas; rediseño F1-23..F1-32 hecho y F1-33 casi (PR #2 con CI en verde; falta la prueba al sol y el lector de pantalla); F1-22 parcial (falta produccion); F1-43..F1-49 hechas |
| F2   | MAKER             | 2      | 10     | bloque 7      |
| F3   | Campo             | 6      | 20     | F3-01 y F3-02 hechas; el resto, bloque 6 |
| F4   | Offline-first     | 6      | 28     | hechas; falta la prueba en telefonos |
| F5   | Monetizacion      | epica  | —      | en pausa      |
| F6   | Diferenciacion    | 12     | 56     | bloques 4 a 7 |
| F7   | Salida al mercado | epica  | —      | en pausa      |

Hecho fuera de tareas (2026-10-29): analisis, spec v1.0, documentos funcional y tecnico,
arquitectura, dominio, diccionario, errores, UX-UI, ADRs 000–011, este plan, bitacora y `CLAUDE.md`
raiz. Ver [BITACORA.md](BITACORA.md).

## Camino critico

```mermaid
flowchart LR
  F001[F0-01 Monorepo] --> F002[F0-02 Tooling]
  F002 --> F005[F0-05 Modelo] --> F006[F0-06 Doctor]
  F002 --> F007[F0-07 Unidades] --> F008[F0-08 Regla]
  F007 --> F009[F0-09 Types/Schemas] --> F012[F0-12 API core] --> F013[F0-13 Mongo] --> F014[F0-14 Idempotencia]
  F013 --> F015[F0-15 Auth] --> F017[F0-17 PWA + auth]
  F009 --> F010[F0-10 i18n] --> F017
  F002 --> F011[F0-11 UI] --> F017
  F017 --> F020[F0-20 Railway]
  F020 --> F1[F1 MVP]
```

---

# Fase 0 — Fundaciones

Objetivo: un monorepo que compila, testea y despliega; el dominio matematico completo y probado;
API y PWA esqueleto con login real en staging. **Sin features de negocio todavia.**

### [x] F0-01 · Monorepo: pnpm + Turborepo + workspaces

- **Modulo:** repo · **Puntos:** 2 · **Depende de:** —
- **Descripcion:** `pnpm-workspace.yaml`, `turbo.json` (build, dev, lint, typecheck, test,
  test:coverage), `apps/{api,pwa}`, `packages/{domain,schemas,types,i18n,ui,client,config}` vacios
  con su `package.json` (`@sight-mapper/*`), `.nvmrc` (Node 22), `.npmrc`, `.gitignore`,
  `.gitattributes`, `.env.example`, `README.md`.
- **Criterios:**
  - Given un clon limpio, When corro `pnpm install && pnpm build`, Then termina sin errores.
  - Given `turbo run test`, Then cada paquete corre su suite (vacia) y pasa.
- **Errores nuevos:** — · **Datos:** —

### [x] F0-02 · Tooling: TypeScript, ESLint, Prettier, husky, commitlint

- **Modulo:** repo · **Puntos:** 3 · **Depende de:** F0-01
- **Descripcion:** `packages/config` con tsconfig base `strict` (+ `noUncheckedIndexedAccess`,
  `exactOptionalPropertyTypes`), presets node/react. ESLint flat con reglas mecanizadas: fronteras
  de modulo (ADR-002), pureza de `domain` (sin I/O, `Date`, `Math.random`, `Temporal.Now`), sin
  `any`, sin `console`, `i18next/no-literal-string` en JSX. Prettier. husky + lint-staged.
  commitlint con los scopes de TECNICO §3.
- **Criterios:**
  - Given un import de `modules/equipment` desde `modules/calculator`, When corro `pnpm lint`,
    Then falla con la regla de fronteras.
  - Given `new Date()` en `packages/domain`, Then `pnpm lint` falla.
  - Given un commit `feat(foo): x` con scope inexistente, Then commitlint lo rechaza.
- **Errores nuevos:** — · **Datos:** —

### [x] F0-03 · CLAUDE.md por app y `.claude/`

- **Modulo:** repo · **Puntos:** 3 · **Depende de:** F0-02
- **Descripcion:** `CLAUDE.md` raiz (ya creado) + uno por app. Agentes con rol cerrado:
  `spec-reviewer`, `domain-reviewer`, `security-reviewer`, `test-writer`. Comandos: `/adr`,
  `/bitacora`, `/new-task`, `/new-module`, `/trello-sync` (si hay tablero). Hooks: bloqueo de
  secretos en escritura, confirmacion al escribir en `docs/spec/**` y `packages/domain/src/**`,
  formato al editar.
- **Criterios:**
  - Given escribo un string con forma de API key en un archivo, Then el hook bloquea la escritura.
  - Given `/adr "titulo"`, Then se crea `docs/adr/NNN-titulo.md` desde la plantilla y se agrega al
    indice.
- **Errores nuevos:** — · **Datos:** —

### [!] F0-04 · Tablero de tareas

- **Modulo:** repo · **Puntos:** 1 · **Depende de:** — · **Bloqueada:** falta decidir si se usa
  Trello (u otro) y aprobar su creacion.
- **Descripcion:** tablero con listas `Sin iniciar / En proceso / Completadas / Canceladas /
  Bloqueadas`, una tarjeta por tarea de F0 y F1 con su ID, sincronizado con este archivo.
- **Criterios:** Given este plan, When corro la sincronizacion, Then cada tarea tiene su tarjeta en
  la lista de su estado y viceversa.

### [x] F0-05 · `@sight-mapper/domain`: modelo de marcas

- **Modulo:** domain · **Puntos:** 8 · **Depende de:** F0-02
- **Descripcion:** TDD desde cero de [SIGHT-MATH.md](domain/SIGHT-MATH.md) §3–6 y §9:
  preprocesado, PCHIP (Fritsch–Carlson), parabola de minimos cuadrados centrada, extrapolacion
  anclada con limite de vertice y baja confianza, calculo escalonado 2/3/5, grilla de intermedias
  desde el origen, consulta libre, `outOfScale`. Resultados discriminados (sin excepciones para
  casos del arquero). Tests de propiedades con `fast-check`.
- **Criterios:**
  - Given marcas `(20, 15), (30, 20), (40, 35), (50, 45), (60, 60)` (mm), When pido `markAt(d_i)`,
    Then devuelve exactamente `m_i` para las cinco.
  - Given cualquier conjunto monotono generado por `fast-check`, Then la funcion es monotona y
    acotada entre marcas consecutivas.
  - Given 2 marcas, When pido una distancia fuera del rango, Then el resultado es
    `{ ok: false, code: 'SM-CALC-422-002' }`.
  - Given 3+ marcas, When pido `d_max + 1`, Then `f` es continua en `d_max` (diferencia < 1e-9 en el
    limite) y `kind = 'extrapolated'`.
  - Cobertura ≥ 95%.
- **Errores nuevos:** `SM-CALC-422-001/002/004/005` · **Datos:** —

### [x] F0-06 · `@sight-mapper/domain`: Mark Doctor

- **Modulo:** domain · **Puntos:** 5 · **Depende de:** F0-05, F0-21
- **Descripcion:** monotonia por direccion de escala (desde 2 marcas) y residuos leave-one-out con
  umbral absoluto (desde 5), segun SIGHT-MATH §7–8. Calibracion de `DOCTOR_MIN_ABS_MM` y
  `DOCTOR_ENDPOINT_FACTOR` con los fixtures reales (F0-21).
- **Criterios:**
  - Given los sets reales del autor marcados como buenos, Then `status = 'ok'` en todos.
  - Given un set bueno con +1 unidad de escala inyectada en una marca interior, Then esa marca es
    `suspect` y es la peor.
  - Given `direction = 'down'` y una marca mas lejana con lectura menor, Then `status =
    'inconsistent'` con ambas marcas.
- **Errores nuevos:** `SM-CALC-422-003` · **Datos:** —

### [x] F0-07 · `@sight-mapper/domain`: unidades

- **Modulo:** domain · **Puntos:** 5 · **Depende de:** F0-02
- **Descripcion:** `convert/` segun [UNIDADES.md](domain/UNIDADES.md): constantes exactas, m↔yd,
  lectura↔mm por `SightScale`, equipo (mm, g, m/s, N ↔ presentacion), quantum en aritmetica entera,
  parser de numeros con coma/punto y fracciones imperiales, formateo de decimales por quantum.
- **Criterios:**
  - Given `20 yd`, Then `18.288 m` exacto.
  - Given escala `custom` 1–9 con `unitSizeMm = 10`, When convierto `3.5`, Then `35 mm`, y vuelta
    `3.5`.
  - Given `"6 1/4"` en imperial, Then `6.25 in` → `158.75 mm`.
  - Test no negociable #6 (ida y vuelta) con `fast-check` en m/yd y en las cinco unidades.
- **Errores nuevos:** — · **Datos:** —

### [x] F0-08 · `@sight-mapper/domain`: regla

- **Modulo:** domain · **Puntos:** 3 · **Depende de:** F0-07
- **Descripcion:** `ruler/` segun SIGHT-MATH §10: niveles de tick por unidad en enteros, posicion
  segun `direction`, guarda de densidad (4 px), anti-solape con linea guia.
- **Criterios:**
  - Given escala `mm` 0–120 en 600 px, Then hay ticks mayores cada 10 mm exactos (sin deriva
    flotante en el ultimo).
  - Given 240 px para 0–120 mm, Then los ticks de 1 mm no se generan (densidad).
  - Given dos marcas a 2 px, Then sus etiquetas no se superponen y conservan su `y` real.
- **Errores nuevos:** — · **Datos:** —

### [x] F0-09 · `@sight-mapper/types` y `@sight-mapper/schemas`

- **Modulo:** types, schemas · **Puntos:** 3 · **Depende de:** F0-07
- **Descripcion:** enums ([DICCIONARIO](DICCIONARIO.md) §5), catalogo de errores tipado generado de
  [errors.md](errors.md) (`ErrorCode`, `messageKey`), schemas Zod 4 de todas las entidades y DTOs
  (crear, editar, listar, cursor), validacion de UUIDv7, rangos canonicos del diccionario.
- **Criterios:**
  - Given un `AppError('SM-XXX-999-999')`, Then no compila.
  - Given `scale.min ≥ scale.max`, Then el schema de mira falla con `issues` en `scale.max`.
- **Errores nuevos:** todos los de errors.md §4.1–4.6 quedan tipados · **Datos:** —

### [x] F0-10 · `@sight-mapper/i18n`

- **Modulo:** i18n · **Puntos:** 2 · **Depende de:** F0-09
- **Descripcion:** catalogos `es`/`en` por namespace, tipos de claves, helper de formateo
  (`Intl`), test de paridad y test de "todo codigo de error tiene clave".
- **Criterios:**
  - Given una clave que existe en `es` y no en `en`, Then el test falla.
  - Given `t('no.existe')`, Then no compila.

### [x] F0-11 · `@sight-mapper/ui`: tokens y primitivas

- **Modulo:** ui · **Puntos:** 5 · **Depende de:** F0-02
- **Descripcion:** tokens dark (del diseño) y light (alto contraste) segun [UX-UI.md](UX-UI.md) §2;
  primitivas: `Button`, `Field`, `NumberField`, `PasswordField`, `Segmented`, `Select`,
  `SectionCard`, `AppHeader`, `NavDrawer`, `BottomSheet`, `Toast` con deshacer, `InfoAlert`,
  `StatusBadge`, `EmptyState`, `ErrorState`, `Skeleton`, `UpdatePrompt`. Tocables ≥ 44 px.
  Catalogo visual (pagina de sandbox en la PWA en dev).
- **Criterios:**
  - Given cualquier primitiva interactiva, Then su area tocable mide ≥ 44×44 px (test).
  - Given ambos temas, Then los pares texto/fondo pasan AA (test de contraste sobre tokens).
- **Estado:** catalogo visual en `/sandbox` (solo en desarrollo) con todas las primitivas; `e2e/catalog.spec.ts` le pasa axe, contraste AA y desbordes en dark y light, a 360 y 1440.

### [x] F0-12 · `apps/api`: nucleo HTTP

- **Modulo:** api/core · **Puntos:** 5 · **Depende de:** F0-09
- **Descripcion:** Hono, env validado con Zod, `AppError` + error middleware + envelope,
  `requestId`, Pino con redaccion, headers de seguridad, CORS explicito, limite de body, `/health`,
  `/ready`, registro de rutas con OpenAPI generado, bus de eventos in-process,
  `composition-root.ts`.
- **Criterios:**
  - Given una ruta que lanza un `Error` cualquiera, Then responde `SM-CORE-500-001` sin stack y loguea
    `error` con stack y `requestId`.
  - Given Mongo caido, Then `/health` 200 y `/ready` 503 `SM-CORE-503-001`.
  - Given un body de 100 KB, Then `SM-CORE-413-001`.
- **Errores nuevos:** CORE 400/401/404/413/415/500/503 · **Datos:** —

### [x] F0-13 · `apps/api`: MongoDB, migraciones y aislamiento

- **Modulo:** api/core · **Puntos:** 5 · **Depende de:** F0-12
- **Descripcion:** conexion Mongoose, helper `withTransaction`, `migrate-mongo` con indices de
  [DICCIONARIO](DICCIONARIO.md) §4, plugin de aislamiento y de soft delete, traductor
  `Temporal ⇄ Date`, `mongodb-memory-server` en replset para tests. Verificar indices parciales con
  `deletedAt: { $type: 'null' }`.
- **Criterios:**
  - Given una query sin `userId`, Then lanza `SM-CORE-500-002`.
  - Given dos documentos con mismo `(userId, setupId, arrowSetId, distanceM)` y uno borrado, Then el
    indice unico parcial lo permite; dos activos, no.
  - Given `pnpm migrate up` dos veces, Then la segunda no hace nada.
- **Errores nuevos:** `SM-CORE-500-002` · **Datos:** indices de todas las colecciones

### [x] F0-14 · `apps/api`: idempotencia y concurrencia

- **Modulo:** api/core · **Puntos:** 3 · **Depende de:** F0-13
- **Descripcion:** middleware `Idempotency-Key` (coleccion con TTL), `ETag`/`If-Match` con
  `version`, validacion de `id` UUIDv7 en `POST`.
- **Criterios:**
  - Test no negociable #3: mismo `POST` + misma clave ×3 → 1 documento, 3 respuestas iguales.
  - Misma clave + otro cuerpo → `SM-CORE-409-001`.
  - Test no negociable #7: `PATCH` con version vieja → `SM-CORE-412-001`; sin `If-Match` →
    `SM-CORE-428-001`.
- **Errores nuevos:** `SM-CORE-400-002`, `409-001/002`, `412-001`, `428-001` · **Datos:**
  `idempotencyKeys`

### [~] F0-15 · `apps/api`: Better Auth

- **Modulo:** api/auth, account · **Puntos:** 5 · **Depende de:** F0-13
- **Descripcion:** Better Auth con adaptador Mongo: email+password, `username`, Google,
  verificacion (Resend, plantillas ES/EN), reset, rate limit, cookies, middleware de sesion →
  `ctx.userId`, mapeo de errores a `SM-AUTH-*`, evento `UserRegistered` → `Profile`.
- **Criterios:**
  - Given registro valido, Then se crea `user` y `profile`, y se envia el email (mock en test).
  - Given login con username o con email, Then ambos funcionan; sin verificar → `SM-AUTH-403-001`.
  - Given 6 intentos fallidos, Then `SM-CORE-429-001`.
  - Given un log de login, Then no contiene la contraseña ni el token.
- **Errores nuevos:** `SM-AUTH-*`, `SM-CORE-429-001` · **Datos:** `user`, `session`, `account`,
  `verification`, `profiles`

### [x] F0-16 · Suite de aislamiento y scheduler de jobs

- **Modulo:** api · **Puntos:** 3 · **Depende de:** F0-14, F0-15
- **Descripcion:** suite parametrizada sobre el registro de rutas (test no negociable #1) +
  scheduler in-process con lock en `jobLocks`, registro en `jobRuns`, primer job
  `purgeIdempotencyKeys`.
- **Criterios:**
  - Given una ruta registrada sin fixture de ataque, Then la suite falla.
  - Given dos instancias del scheduler, Then el job corre una sola vez por ventana.

### [x] F0-17 · `apps/pwa`: esqueleto y pantallas de auth

- **Modulo:** pwa · **Puntos:** 8 · **Depende de:** F0-10, F0-11, F0-15, F0-18
- **Descripcion:** Vite + React 19, TanStack Router (rutas de FUNCIONAL §1.1 como placeholders),
  Query, i18n, tema (dark/light/system), `vite-plugin-pwa` (manifest, iconos Sight Mapper, prompt de
  actualizacion, version visible), error boundary por ruta. Pantallas: splash, sign-in (email o
  username, Google, recupero), sign-up, forgot, reset, verify. Guard de rutas autenticadas.
- **Criterios:**
  - Given la PWA en Chrome Android, Then es instalable (Lighthouse PWA).
  - Given un deploy nuevo, Then aparece "Hay una version nueva · Actualizar".
  - Given registro → verificacion → login, Then llego al Home vacio (E2E smoke).
  - ES y EN completos en estas pantallas.

### [x] F0-18 · `@sight-mapper/client`

- **Modulo:** client · **Puntos:** 3 · **Depende de:** F0-09, F0-12
- **Descripcion:** cliente `fetch` tipado con `ApiError`, `credentials: 'include'`,
  `Idempotency-Key` automatica en `POST`, `If-Match` desde la version en cache, timeout 10 s,
  errores `NET-*`, politica de reintentos, factory de hooks de Query inyectable.
- **Criterios:**
  - Given una respuesta 409 con envelope, Then se lanza `ApiError` con `code` y `params`.
  - Given red caida, Then `SM-NET-503-001`.
- **Errores nuevos:** `SM-NET-*`

### [x] F0-19 · CI en GitHub Actions

- **Modulo:** ci · **Puntos:** 3 · **Depende de:** F0-02
- **Descripcion:** workflow de TECNICO §11 con gates de cobertura por zona, Lighthouse CI (cuando
  exista la PWA), escaneo de dependencias/licencias/secretos, template de PR con checklist del DoD.
- **Criterios:** Given un PR que baja la cobertura de `domain` a 94%, Then el CI falla.
- **Estado:** corre en GitHub ([PR #1](https://github.com/BraianVaylet/sight-mapper-archery-project/pull/1)): verify, seguridad, E2E y Lighthouse. Lighthouse mide los presupuestos de TECNICO §14 pero LCP y peso del JS van como **aviso**, no como gate, hasta decidir que es el "4G" de la spec (ver BITACORA 2026-11-09).

### [!] F0-20 · Railway (staging + prod), Atlas y dominio

- **Modulo:** infra · **Puntos:** 3 · **Depende de:** F0-15, F0-17 · **Bloqueada:** dominio (spec
  §17.1) y consola de Google OAuth.
- **Descripcion:** proyecto Railway con servicios `api` y `pwa` por entorno, `railway.json`,
  variables, healthcheck `/ready`, migraciones como paso de release; clusters Atlas `staging` y
  `prod` (backups + PITR); DNS; monitor externo de uptime.
- **Criterios:**
  - Given un merge a `main`, Then staging se despliega solo y `/ready` responde 200.
  - Given prod, Then solo se despliega por promocion manual.
- **Errores nuevos:** — · **Datos:** clusters
- [~] **Ajuste 2026-12-22 (uso libre):** un solo entorno en `*.up.railway.app`, sin dominio propio; ver bloque 3
  en "Mejoras para uso libre".
- **Estado:** la parte del repo esta lista y sin probar en Railway: `railway.json` de cada servicio, `Dockerfile` y `Caddyfile` de la PWA (headers de seguridad, CSP con test) y `.dockerignore`. Falta lo de afuera: dominio, proyecto Railway, clusters Atlas, Google OAuth y monitor de uptime.

### [x] F0-21 · Fixtures de datos reales del autor

- **Modulo:** domain (tests) · **Puntos:** 2 · **Depende de:** —
- **Descripcion:** extraer de los proyectos previos (SQLite de `bv-bow-sight`) los sets de marcas
  reales a JSON en `packages/domain/test/fixtures/` (solo distancia, lectura, escala; sin datos
  personales), con la etiqueta "bueno/dudoso" que indique el autor. Es **dato**, no codigo portado.
- **Criterios:** Given los fixtures, Then el autor confirmo cuales sets son buenos.

---

# Fase 1 — MVP: Calculator

Objetivo: un arquero real reemplaza el papelito. Todo [spec §4.1](spec/SIGHT-MAPPER-SPEC.md).

### [x] F1-01 · Preferencias y Apariencia

- **Modulo:** account, pwa · **Puntos:** 3 · **Depende de:** F0-17
- **Descripcion:** `GET /me`, `PATCH /me/preferences`; pantalla Apariencia (tema, idioma,
  unidades). Cambio instantaneo sin recargar.
- **Criterios:** HU-ACC-04 (FUNCIONAL §3.1).
- **Errores nuevos:** — · **Datos:** `profiles`

### [x] F1-02 · Arcos (compuesto)

- **Modulo:** equipment/bows, pwa · **Puntos:** 5 · **Depende de:** F0-16, F0-17
- **Descripcion:** API completa (TECNICO §5.3), listado, detalle, form de `New bow — Full form.png`
  con unidades por sistema, archivar/desarchivar, borrado protegido via `ComponentUsagePort`
  (stub hasta F1-05).
- **Criterios:** HU-BOW-01, HU-EQP-01. Aislamiento incluido.
- **Errores nuevos:** `SM-BOW-409-001`, `SM-BOW-422-001` · **Datos:** `bows`

### [x] F1-03 · Miras con escala nativa

- **Modulo:** equipment/sights, pwa · **Puntos:** 8 · **Depende de:** F1-02
- **Descripcion:** API + form de mira redefinido (UX-UI §4.4): unidad, tamaño de unidad (o largo
  fisico entre min y max), min, max, resolucion, direccion, tipo de pin; vista previa de la regla.
  Cambio de escala con estrategia (`SightMarksPort`, transaccional).
- **Criterios:** HU-SGT-01, HU-SGT-02. Test no negociable #5.
- **Errores nuevos:** `SM-SGT-409-001/002/003`, `SM-SGT-422-001` · **Datos:** `sights`

### [x] F1-04 · Sets de flechas

- **Modulo:** equipment/arrows, pwa · **Puntos:** 3 · **Depende de:** F1-02
- **Descripcion:** API + listado + form de `New arrow set — Form.png` con seccion "Mas datos".
- **Criterios:** HU-ARW-01, HU-EQP-01.
- **Errores nuevos:** `SM-ARW-409-001` · **Datos:** `arrowSets`

### [x] F1-05 · Setups, Home y papelera

- **Modulo:** calculator/setups, pwa · **Puntos:** 8 · **Depende de:** F1-03, F1-04
- **Descripcion:** API de setups (TECNICO §5.4), implementacion real de `ComponentUsagePort` y
  `EquipmentReadPort`, Home (`Home — Your sets.png` como "Your setups") con favoritos, New setup con
  multiseleccion de flechas y "+ cargar nuevo", editar setup, papelera con restaurar, job
  `purgeDeletedSetups`.
- **Criterios:** HU-STP-01, HU-STP-02, HU-STP-04. Test no negociable #4.
- **Errores nuevos:** `SM-STP-*` · **Datos:** `setups`

### [x] F1-06 · Menu lateral

- **Modulo:** pwa · **Puntos:** 2 · **Depende de:** F1-05
- **Descripcion:** `NavDrawer` del diseño: contadores de arcos/miras/flechas, Statistics
  deshabilitado "Proximamente", Profile, Appearance, Papelera, Log out, ultima sincronizacion.
- **Criterios:** contadores correctos; Statistics no navega; foco atrapado y cierre con Escape.

### [x] F1-07 · Marcas: API

- **Modulo:** calculator/manual · **Puntos:** 5 · **Depende de:** F1-05
- **Descripcion:** crear, editar, borrar, restaurar; `replace: true`; validacion transaccional de
  escala y de pertenencia del set de flechas; listado por par (tope 500).
- **Criterios:** HU-MRK-01..03 del lado API. Aislamiento + idempotencia + escritura obsoleta.
- **Errores nuevos:** `SM-MARK-*` · **Datos:** `marks`

### [x] F1-08 · Pantalla de la mira

- **Modulo:** pwa (sight) · **Puntos:** 8 · **Depende de:** F1-07, F0-08
- **Descripcion:** segun `UV slider — Full marks.png` y UX-UI §4.2: readout, selector de flechas,
  herramientas (Wind/Weather "Proximamente", Doctor por tier, Print), `Ruler` SVG + `MarksTable`
  sincronizadas, leyenda, estado vacio, `StatusBar`, estado en URL (`arrowSet`, `d`), tabla como
  alternativa accesible.
- **Criterios:** HU-MRK-04. Calculo de 50 marcas < 16 ms (RNF-02).

### [x] F1-09 · Hoja de nueva/editar marca

- **Modulo:** pwa (sight) · **Puntos:** 5 · **Depende de:** F1-08
- **Descripcion:** `BottomSheet` con distancia (unidad del arquero) y lectura (escala de la mira),
  stepper ± quantum, teclado numerico, nota y fecha; guardado optimista con deshacer; dialogo de
  reemplazo ante `SM-MARK-409-001`; manejo de 412.
- **Criterios:** HU-MRK-01, HU-MRK-02, HU-MRK-03. Guardado percibido < 100 ms.

### [x] F1-10 · Intermedias, curva y consulta libre

- **Modulo:** pwa (distances) · **Puntos:** 5 · **Depende de:** F1-08, F0-05
- **Descripcion:** segun `Calculate distances — Curve.png`: desde/hasta/paso (1/2/5/10, en m o yd),
  tabla, `DistanceCurve` (solido vs punteado), consulta libre ("Get reading"), avisos de tier, baja
  confianza y fuera de escala.
- **Criterios:** HU-CAL-01, HU-CAL-02, HU-CAL-03.

### [x] F1-11 · Mark Doctor

- **Modulo:** pwa (doctor) · **Puntos:** 3 · **Depende de:** F1-08, F0-06
- **Descripcion:** pantalla del Doctor (sin diseño previo: boceto en la tarea), residuos por marca,
  marca sospechosa con magnitud en escala de la mira y "Volve a tirar", avisos de monotonia en
  regla y tabla desde 2 marcas.
- **Criterios:** HU-CAL-04.

### [x] F1-12 · Sistema imperial completo

- **Modulo:** pwa, domain · **Puntos:** 3 · **Depende de:** F1-02..F1-10
- **Descripcion:** cerrar la decision abierta §17.2 (unidades de equipo por sistema) con 2–3
  arqueros, aplicar en todos los forms y vistas, fracciones en la entrada.
- **Criterios:** recorrer el flujo critico entero en imperial sin ver una unidad metrica.

### [x] F1-13 · Ingles completo

- **Modulo:** i18n, pwa · **Puntos:** 3 · **Depende de:** F1-11
- **Descripcion:** revision de todos los textos EN (tono de producto, terminos de arqueria en
  ingles), formatos por locale, emails EN.
- **Criterios:** recorrer el flujo critico en EN sin un string en español; test de paridad verde.

### [x] F1-14 · Listado imprimible

- **Modulo:** pwa (print) · **Puntos:** 3 · **Depende de:** F1-10
- **Descripcion:** ruta `/setups/:id/print` con CSS de impresion: encabezado, tabla con paso
  elegido, `≈` y nota al pie para estimados, legible en B/N.
- **Criterios:** HU-CAL-05; "Guardar como PDF" en Chrome y Safari produce una hoja A4/Letter sin
  cortes.

### [x] F1-15 · Acceso rapido

- **Modulo:** account, pwa · **Puntos:** 2 · **Depende de:** F1-08
- **Descripcion:** `PUT /me/quick-access`, accion "Abrir siempre aca", redireccion al boot, limpieza
  al borrar el setup (evento `SetupDeleted`).
- **Criterios:** HU-STP-03.
- **Errores nuevos:** `SM-ACC-422-001`

### [x] F1-16 · Perfil: exportar datos y baja

- **Modulo:** account, pwa · **Puntos:** 3 · **Depende de:** F1-07
- **Descripcion:** pantalla Perfil (username, email, version de la app), `GET /me/export`, pedir y
  cancelar la baja, job `purgeDeletedAccounts` con `UserDataPurgePort`.
- **Criterios:** HU-ACC-05, HU-ACC-06 (con reloj inyectado).
- **Errores nuevos:** `SM-ACC-404-001`, `SM-ACC-409-001`

### [x] F1-17 · Onboarding de primer uso

- **Modulo:** pwa · **Puntos:** 3 · **Depende de:** F1-05, F1-09
- **Descripcion:** checklist de FUNCIONAL §2.1 en el Home vacio, preseleccion de lo recien cargado.
- **Criterios:** un usuario nuevo llega a su primera marca sin salir de la guia (E2E).

### [x] F1-18 · Tema light verificado

- **Modulo:** ui, pwa · **Puntos:** 2 · **Depende de:** F1-11
- **Descripcion:** pasar todas las pantallas por el tema light de alto contraste; prueba al sol con
  un telefono real.
- **Criterios:** contraste AA en ambos temas; screenshots de referencia dark/light por pantalla.
- **Estado:** contraste y capturas hechos (`docs/screens/`); la prueba al sol con un telefono real la hace el autor.

### [x] F1-19 · Accesibilidad y responsive

- **Modulo:** pwa · **Puntos:** 3 · **Depende de:** F1-11
- **Descripcion:** auditoria axe + teclado + lector de pantalla en el flujo critico; layouts 768 y
  1440 (UX-UI §7).
- **Criterios:** 0 violaciones axe serias; flujo critico completo con teclado; 360/768/1440 sin
  desbordes.
- **Estado:** axe, teclado y desbordes automatizados en E2E; la pasada con un lector de pantalla real (TalkBack / VoiceOver / NVDA) la hace el autor.

### [x] F1-20 · E2E del flujo critico

- **Modulo:** e2e · **Puntos:** 3 · **Depende de:** F1-17
- **Descripcion:** Playwright (movil 360 y desktop): registro → equipo → setup → 5 marcas →
  intermedias → Doctor → imprimir; idem en EN + imperial.
- **Criterios:** verde en CI sobre staging.
- **Estado:** el flujo corre en CI contra `dev:local` (job `e2e`). Corre en GitHub (PR #1, en verde). Falta correrlo contra staging, que no existe todavia (F0-04/F0-20) y que ademas necesita un buzon de prueba para los links de los correos.

### [x] F1-21 · Importar los datos reales del autor (opcional)

- **Modulo:** scripts · **Puntos:** 2 · **Depende de:** F1-07
- **Descripcion:** script one-off que importa al entorno de prod los setups y marcas reales del
  autor desde los proyectos previos, via la API (respeta todas las reglas).
- **Criterios:** el autor ve sus setups con las mismas lecturas que tenia.
- **Estado:** script y E2E hechos (`scripts/import-author-data.mjs`, `scripts/data/README.md`). Falta correrlo contra produccion, que no existe todavia (F0-04/F0-20): lo corre el autor con su sesion.

### [x] F1-23 · Rediseño: rama, plan integrado y decisiones

- **Modulo:** repo, docs · **Puntos:** 1 · **Depende de:** —
- **Descripcion:** rediseño retro-futurista "blueprint" (detalle completo en
  [redesign/PLAN.md](redesign/PLAN.md) R-00). Rama `feat/redesign-blueprint`, comando `/redesign`,
  decisiones D-1..D-8 cerradas con el autor, tareas F1-23..F1-33 en este plan.
- **Criterios:** ver R-00.

### [x] F1-24 · Rediseño: spec, UX-UI, FUNCIONAL, TECNICO y ADR-012

- **Modulo:** docs · **Puntos:** 2 · **Depende de:** F1-23
- **Descripcion y criterios:** [redesign/PLAN.md](redesign/PLAN.md) R-01.

### [x] F1-25 · Rediseño: tokens de color, forma y tamaño

- **Modulo:** ui · **Puntos:** 3 · **Depende de:** F1-24
- **Descripcion y criterios:** [redesign/PLAN.md](redesign/PLAN.md) R-02.

### [x] F1-26 · Rediseño: fuentes propias precacheadas

- **Modulo:** ui, pwa · **Puntos:** 3 · **Depende de:** F1-25
- **Descripcion y criterios:** [redesign/PLAN.md](redesign/PLAN.md) R-03.

### [x] F1-27 · Rediseño: fondo blueprint

- **Modulo:** ui, pwa · **Puntos:** 2 · **Depende de:** F1-25
- **Descripcion y criterios:** [redesign/PLAN.md](redesign/PLAN.md) R-04.

### [x] F1-28 · Rediseño: primitivas de `@sight-mapper/ui` restilizadas

- **Modulo:** ui · **Puntos:** 5 · **Depende de:** F1-25, F1-26
- **Descripcion y criterios:** [redesign/PLAN.md](redesign/PLAN.md) R-05.

### [x] F1-29 · Rediseño: Ajustes como unico lugar de configuracion

- **Modulo:** pwa, i18n · **Puntos:** 3 · **Depende de:** F1-28
- **Descripcion y criterios:** [redesign/PLAN.md](redesign/PLAN.md) R-06.

### [x] F1-30 · Rediseño: pantalla de la mira reacomodada

- **Modulo:** pwa, ui · **Puntos:** 5 · **Depende de:** F1-28
- **Descripcion y criterios:** [redesign/PLAN.md](redesign/PLAN.md) R-07.

### [x] F1-31 · Rediseño: Home y SetupCard

- **Modulo:** pwa, ui · **Puntos:** 2 · **Depende de:** F1-28
- **Descripcion y criterios:** [redesign/PLAN.md](redesign/PLAN.md) R-08.

### [x] F1-32 · Rediseño: resto de pantallas

- **Modulo:** pwa · **Puntos:** 3 · **Depende de:** F1-29
- **Descripcion y criterios:** [redesign/PLAN.md](redesign/PLAN.md) R-09.

### [~] F1-33 · Rediseño: verificacion, capturas y cierre

- **Modulo:** e2e, docs · **Puntos:** 5 · **Depende de:** F1-27, F1-30, F1-31, F1-32
- **Descripcion y criterios:** [redesign/PLAN.md](redesign/PLAN.md) R-10.
- **Estado:** monorepo, cobertura, E2E completo, capturas y Lighthouse hechos; PR #2 con la CI
  entera en verde (2026-11-17). Falta la prueba al sol y la pasada con lector de pantalla (las hace
  el autor).

## Ajustes post-rediseño (pedidos del autor, 2026-11-17)

Orden: F1-34 primero (la spec manda); el resto puede ir en paralelo salvo donde dice. Decisiones
tomadas con el autor en la sesion del 2026-11-17, no re-litigar.

### [x] F1-34 · Ajustes: spec, diccionario y errores

- **Modulo:** docs · **Puntos:** 2 · **Depende de:** —
- **Descripcion:** actualizar spec, FUNCIONAL, UX-UI, DICCIONARIO y `docs/errors.md` con lo de
  F1-35..F1-41 antes de codear: logo como link a Home, menu a la derecha, unidades por seccion,
  version desde el `package.json` raiz, rangos de arco y flechas con su motivo, tolerancia del
  Doctor configurable, logo nuevo. ADR si la tolerancia editable cambia la calibracion de
  SIGHT-MATH §8.3 (ADR-001 la fija hoy).
- **Criterios:** `spec-reviewer` sin hallazgos; ninguna tarea siguiente necesita decidir algo que
  la spec no diga.

### [x] F1-35 · Logo del header lleva a la Home

- **Modulo:** pwa, ui · **Puntos:** 1 · **Depende de:** F1-34
- **Descripcion:** `AppHeader` acepta un destino para el logo + nombre; en `AppFrame` es un link a
  `/` (cierra el drawer si esta abierto). Sin sesion (`GuestFrame`) no es link.
- **Criterios:** link accesible (nombre "Ir al inicio" ES/EN), foco visible, tocable ≥ 48 px;
  test de navegacion; E2E desde una mira vuelve a Home.

### [x] F1-36 · Menu lateral a la derecha

- **Modulo:** pwa, ui · **Puntos:** 2 · **Depende de:** F1-34
- **Descripcion:** `NavDrawer` entra desde la derecha (< 1440 px) y el rail fijo pasa a la
  derecha (≥ 1440 px: `grid-cols-[minmax(0,1fr)_320px]`), sin cambiar el orden de foco logico
  (contenido antes que menu en el DOM, o `order` solo visual si se justifica).
- **Criterios:** animacion y sombra espejadas; Escape y foco de vuelta al boton; capturas 360/768/1440
  dark y light; axe sin violaciones.

### [x] F1-37 · Unidades por seccion en Ajustes

- **Modulo:** schemas, types, api (account), pwa, i18n · **Puntos:** 5 · **Depende de:** F1-34
- **Descripcion:** `unitSystem` unico se reemplaza en el perfil por cuatro preferencias:
  `units.marks` (distancias y marcas en la mira, metrico por defecto), `units.bow` (imperial),
  `units.arrows` (imperial), `units.sight` (metrico: solo preselecciona mm o in como unidad de la
  escala al crear una mira; cada mira conserva la suya). Migracion de perfiles: el `unitSystem`
  actual pasa a `units.marks`; las otras tres toman su default. La migracion es una migracion
  `migrate-mongo` idempotente que corre en el job de release (TECNICO §6), sin tocar Atlas a mano;
  el schema rechaza la forma vieja despues de migrar. Ajustes muestra un selector por seccion;
  cada pantalla convierte con su propia preferencia (listado imprimible y errores con params, segun
  el mapeo de `docs/errors.md` §2). El export sigue canonico, suma `units` y `doctorToleranceMm`
  y pasa a `schemaVersion: 2`. El script de importacion acepta las dos formas.
- **Criterios:** Zod compartido; aislamiento por usuario; OpenAPI; test de migracion; E2E del flujo
  critico ajustado (hoy usa ES/metrico y EN/imperial como un todo).

### [x] F1-38 · Version de la app desde el `package.json`

- **Modulo:** pwa, repo · **Puntos:** 1 · **Depende de:** F1-34
- **Descripcion:** `__APP_VERSION__` sale del `version` del `package.json` raiz (no de
  `VITE_APP_VERSION`); la raiz pasa a `0.1.0`. Opcional: sufijo con el sha corto en builds que no
  son de produccion.
- **Criterios:** Ajustes muestra `0.1.0`; test que lee el valor inyectado; runbook de release dice
  donde se sube la version.

### [x] F1-39 · Rangos de arco y flechas revisados y explicados

- **Modulo:** schemas, pwa, i18n, docs · **Puntos:** 3 · **Depende de:** F1-34, F1-37
- **Descripcion:** cada min/max de `bowFields` y `arrowSetFields` queda justificado en DICCIONARIO
  §3 (motivo fisico o de equipo real, con fuente) y se corrigen los que no lo esten. El formulario
  muestra el rango valido como ayuda del campo, en la unidad de la seccion (imperial: fps, lb, in,
  gr) y redondeado a algo legible; el error dice el rango.
- **Criterios:** tabla de rangos con motivo en el diccionario; tests de borde en schemas; ningun
  arco o set de flechas real del autor queda afuera.

### [x] F1-40 · Tolerancia del Doctor explicada y configurable

- **Modulo:** domain, schemas, api (account), pwa, i18n · **Puntos:** 5 · **Depende de:** F1-34
- **Descripcion:** nueva entrada "Doctor" en el menu (grupo Tiro) con una pantalla que explica el
  calculo (umbral = el mayor entre 4 mm y un paso de la escala, ×2,5 en la marca mas corta y la
  mas larga, porque se predicen extrapolando) y permite cambiar la tolerancia base global del
  arquero, con "volver al valor por defecto". `doctor()` recibe la tolerancia como parametro (el
  default sigue siendo `DOCTOR_MIN_ABS_MM`); se guarda en el perfil. El diagnostico sigue dentro de
  cada mira.
- **Criterios:** dominio puro y con `fast-check` del nuevo parametro; `domain-reviewer`; rango de
  la tolerancia acotado y justificado; ES/EN; en mm, y tambien en in si la seccion mira esta en imperial.

### [x] F1-41 · Logo nuevo: regla blanca + media mira

- **Modulo:** pwa, ui, docs · **Puntos:** 2 · **Depende de:** F1-34
- **Descripcion:** redibujar el icono como SVG segun el mockup del autor (2026-11-17): se mantienen
  el tile navy `#10286b` y la regla blanca con sus ticks; se reemplaza el pin amarillo por media
  mira amarilla: un semicirculo de trazo abierto hacia la regla (a su izquierda, con los extremos
  en la regla) y un punto lleno sobre la regla a mitad de altura. Guardar el mockup en
  `docs/redesign/design-system/assets/Logos/` como referencia y actualizar la descripcion del logo
  en ese README, en `docs/redesign/DESIGN-SYSTEM.md` y en `docs/redesign/design-system/README.md`. Regenerar `pwa-192`, `pwa-512`, maskable, favicon y apple-touch; actualizar
  `docs/redesign/design-system/assets/Logos/`.
- **Criterios:** legible a 32 px; maskable dentro de la zona segura; mismo tile en dark y light;
  manifest y precache actualizados; capturas regeneradas.

### [x] F1-42 · Deriva de base por setup (F3-D adelantada)

- **Modulo:** domain, schemas, api (equipment, calculator, account), pwa, i18n · **Puntos:** 5 · **Depende de:** F1-41
- **Descripcion:** la mira suma una escala horizontal (`windageScale`, misma forma que la vertical,
  direccion `right` | `left`) y cada setup una sola deriva de base (`windageMm`), que vale para
  todas las distancias, para volver al valor real despues de corregir por viento. Segunda regla
  horizontal en la pantalla de la mira, donde se edita; deriva en el HUD y en el encabezado del
  listado imprimible. No se estima. Diseño:
  `docs/superpowers/specs/2026-11-23-windage-design.md`; plan: `docs/superpowers/plans/2026-11-23-windage.md`.
- **Criterios:** formulario de mira nueva con la escala horizontal precargada (copia de la
  vertical); `SM-STP-422-003` y `-004`; cambio de escala horizontal con estrategia (RN-SGT-05);
  miras viejas sin escala horizontal siguen andando; export `schemaVersion` 3; ES/EN, dark/light,
  360/768/1440, E2E.
- **Estado:** hecho en `feat/windage`, PR #8 (2026-11-23): una deriva por setup, no por marca. Detalle y decisiones en la bitacora.

### [ ] F1-22 · Release del MVP y prueba con arqueros

- **Modulo:** infra, producto · **Puntos:** 3 · **Depende de:** todo F1 (incluidos F1-33, F1-34..F1-41 y F1-42)
- **Descripcion:** promocion a prod, restore de backup probado en staging, script de metricas
  agregadas desde la base (spec §2, sin tracking de terceros), prueba con 5–10 arqueros (CBA, liga
  bahiense), canal de feedback.
- **Criterios:** metricas de activacion medidas a los 14 dias; issues de feedback triados en este
  plan.
- [~] **Ajuste 2026-12-22 (uso libre):** depende de los bloques 1 y 2 y de F0-20; prueba con 3 a 5 amigos, sin
  meta de activacion. Ver bloque 3 en "Mejoras para uso libre".
- **Estado:** hecho lo que no necesita infraestructura: `scripts/metrics.mjs` (metricas agregadas, con tests contra un mongod real) y `docs/runbooks/release-mvp.md` (promocion, restore probado, metricas, prueba con arqueros). Canal de feedback decidido: issues de GitHub, con la plantilla `.github/ISSUE_TEMPLATE/archer-feedback.yml`. Falta todo lo que depende de F0-20 (staging, prod, Atlas) y la prueba con arqueros.

---

# Mejoras para uso libre (2026-12-22)

La app pasa a ser **libre y gratuita para arqueros amigos**. Este plan sale del analisis del
2026-12-22; evidencia, formulas y alternativas en
[superpowers/specs/2026-12-22-mejoras-uso-libre-design.md](superpowers/specs/2026-12-22-mejoras-uso-libre-design.md)
("el diseño").

- Las tareas conservan el id de su fase (F3, F4, F6…), pero se ejecutan **por bloque**, en este orden.
- Cada bloque es una rama y un PR, y se puede usar solo. Al empezarlo se escribe su plan paso a paso
  en `docs/superpowers/plans/`.
- La spec cambia primero: F1-43 fija el rumbo, y cada tarea actualiza sus RF y RN en su primer commit.

| Bloque | Que gana el arquero | Tareas | Puntos |
| ------ | ------------------- | ------ | ------ |
| 1 · Base sana | El Doctor deja de acusar marcas buenas | F1-43..F1-47, F1-49 | 13 |
| 2 · Sin señal | La app abre y guarda en el campo, siempre | F4-01..F4-06 | 28 |
| 3 · Entrega a amigos | Ya la pueden usar | F3-01, F3-02, F1-48, F0-20, F1-22 | 6 + 6 |
| 4 · En centimetros | Corregir desde el impacto y saber cuanto se le erra | F6-01..F6-06 | 26 |
| 5 · Recalibrar | Un cambio de equipo cuesta 1 o 2 tiros | F6-07..F6-10 | 20 |
| 6 · Dia a dia | Rondas, tarjeta de bolsillo, recurvo, angulo | F3-03..F3-06 | 16 |
| 7 · Con datos reales | Mejor calculo con pocas marcas; tape imprimible | F6-12, F6-13, F2-01, F2-02 | 20 |

```mermaid
flowchart LR
  A[F1-43 Spec] --> B1[Bloque 1 Base sana] --> B2[Bloque 2 Sin señal] --> B3[Bloque 3 Entrega]
  B3 --> B4[Bloque 4 En centimetros] --> B5[Bloque 5 Recalibrar]
  B3 --> B6[Bloque 6 Dia a dia]
  B3 -. sets reales de amigos .-> B7[Bloque 7 Con datos reales]
  B4 --> B7
```

**Lo que necesita al autor:** aprobar este plan · cuentas de Railway y Atlas, y decidir si hay dominio
para los emails (F0-20) · medir su distancia peep–pin (F6-03) · probar en su telefono, en el campo y
sin señal (F4-06) · juntar sets reales de amigos (F6-12).

**En pausa, sin fecha:** F5 (cobro y landing), F7 (salvo restore probado, que va en F0-20), F3-C (viento
y clima), F6-A (semilla balistica), F6-B (condiciones), F2-D y F2-E (editor y diseños guardados del
tape). **Canceladas:** F6-E (compartir setups) y F6-F (Statistics).

## Bloque 1 · Base sana

### [x] F1-43 · Rumbo nuevo en la spec y el roadmap

- **Modulo:** docs · **Puntos:** 3 · **Depende de:** aprobacion de este plan
- **Descripcion:** spec §1 y §2 (libre y gratuita; las metricas quedan como "se mide, sin meta"),
  §4.1 (sin botones de viento, clima ni Statistics), §4.2 (sale compartir), §15 (orden por bloques; la regla de corte
  pasa a ser: "el bloque 4 no arranca sin que el 3 este en uso"), §16 y §17 (se cierra Merchant of
  Record). TECNICO §8 deja de prometer `StaleWhileRevalidate`. `CLAUDE.md` (Estado). Anotar los
  ids nuevos: RF-X-09, RF-X-10, RF-CAL-10..13, RF-MRK-05, RN-CAL-07 y RN-CAL-08.
- **Criterios:**
  - `spec-reviewer` sin hallazgos.
  - Given la spec, When busco cobro, landing o metas de activacion, Then figuran en pausa.

### [x] F1-44 · Dependencias al dia y PR #9 cerrado

- **Modulo:** repo · **Puntos:** 3 · **Depende de:** —
- **Descripcion:** subir `mongoose` ≥ 8.24.10, `vite` ≥ 8.3.7, `hono` ≥ 4.13.16,
  `@hono/node-server` ≥ 2.1.6, `parse5` ≥ 8.1.1, `terser` ≥ 5.51.3 y `semver` ≥ 7.8.6. El
  `mongodb` 6.20.0 que trae `better-auth` tiene un aviso critico que pide ≥ 7.8.0: subir el
  adaptador si ya lo admite; si no, ≥ 6.22.0 y dejar escrito si el codigo vulnerable es alcanzable.
  Actualizar la rama del PR #9 con `main` y diagnosticar el E2E que fallo ("Distancias" no aparece
  en 5 s en `phone-360`) antes de reintentarlo.
- **Criterios:**
  - `pnpm audit --prod --audit-level=high` sale 0, o cada excepcion tiene su motivo en la bitacora.
  - Los tests de API contra Mongo real y el E2E pasan con las versiones nuevas.
  - PR #9 mergeado con la CI en verde; Ajustes muestra `0.2.0`.

### [x] F1-45 · El Doctor no acusa marcas cercanas correctas

- **Modulo:** domain, docs · **Puntos:** 3 · **Depende de:** F1-43
- **Descripcion:** RN-CAL-07 y SIGHT-MATH §7. En `diagnose()`:
  - el par consecutivo `(a, b)` se juzga solo si `a·b ≥ 400` (`DOCTOR_PARALLAX_M = 20`, al cuadrado);
  - leerse igual cuenta como error solo si las distancias difieren en 9 m o mas (`DOCTOR_TIE_MIN_GAP_M`;
    diez yardas son 9,144 m);
  - las marcas a menos de 15 m (`DOCTOR_NEAR_M`) no entran al leave-one-out ni cuentan para las 5.

  La pantalla del Doctor dice que marcas no juzga y por que. Se agrega el simulador con semilla fija
  en `packages/domain/test/sim.ts`, que reusan F6-04, F6-06, F6-09 y F6-13.
- **Criterios:**
  - Given marcas perfectas a 5/10/20/30/40/50 m, 6,1/18/30/40/50 m o 5 a 50 cada 5 m, Then `ok`.
  - Given 1000 arcos simulados de 150 a 350 fps, escala de 1 mm, Then menos de 1% de pares acusados.
  - Given una escala `down` con la lectura de 40 m menor que la de 30 m, Then sigue `inconsistent`.
  - Los fixtures reales no cambian de resultado.

### [x] F1-46 · Fuera los botones de lo que no existe

- **Modulo:** pwa, i18n, docs · **Puntos:** 1 · **Depende de:** F1-43
- **Descripcion:** sacar "Viento · Clima" de la barra de la mira y "Statistics" del menu, con sus
  claves de catalogo y casos de E2E. RF-X-07 pasa a: lo que no existe no se muestra.
- **Criterios:** ningun control deshabilitado con "Proximamente"; la barra queda pareja en 360 px;
  axe sin violaciones; capturas nuevas.

### [x] F1-47 · Marcas en la papelera siguen a la escala

- **Modulo:** api (calculator) · **Puntos:** 2 · **Depende de:** —
- **Descripcion:** hoy un cambio de escala con `keepReadings` reescala solo las marcas vivas: al
  restaurar una borrada vuelve con la posicion vieja. `scalePositions` incluye las de la papelera
  (las vivas siguen siendo las unicas que cuentan para el rango). Corregir de paso el comentario de
  `EXPORT_SCHEMA_VERSION` 3: la deriva es del setup.
- **Criterios:** Given una marca de lectura 4,2 borrada, When cambio `unitSizeMm` conservando lecturas
  y la restauro, Then vuelve a leer 4,2. Si quedo fuera de escala, restaurar da `SM-MARK-422-001`.
  Test de aislamiento.

### [x] F1-49 · Avisar cuando un setup vuelve fuera de escala

- **Modulo:** pwa, i18n, docs · **Puntos:** 1 · **Depende de:** F1-47
- **Descripcion:** un setup que vuelve de la papelera trae todas sus marcas y su deriva, aunque su mira
  haya achicado el rango mientras tanto (RN-STP-06). La pantalla de la mira avisa cuales quedaron
  afuera hasta que se corrijan. Sale de las marcas y la escala: la API no cambia.
- **Criterios:** Given un setup borrado con una marca en 9 y la mira achicada a 0–8, When lo restauro y
  abro su mira, Then el aviso nombra esa distancia y lleva a editar la mira. Lo mismo con la deriva.
  Con todo adentro no aparece nada.

## Bloque 2 · Sin señal

### [x] F4-01 · Las marcas quedan en el telefono

- **Modulo:** client, pwa · **Puntos:** 5 · **Depende de:** F1-43
- **Descripcion:** **ADR-014** (cache de Query en IndexedDB y cola propia; reemplaza el cache del
  service worker de TECNICO §8). `apps/pwa/src/app/offline/persist.ts` ~~con
  `@tanstack/react-query-persist-client`~~ [~] propio (una copia por arquero y borrado seguro) sobre
  `idb-keyval`:
  - se guardan sesion, perfil, setups, marcas, arcos, miras y flechas; nada mas;
  - una entrada por arquero (`sm-cache:<userId>`), 30 dias, con `CACHE_VERSION` numerica que se sube
    cuando cambia un schema (no con cada version de la app: actualizar no puede dejar sin datos);
  - `navigator.storage.persist()` despues de guardar la primera marca;
  - cerrar sesion borra todo; si entra otro arquero, tambien.

  Si IndexedDB no esta disponible, la app anda como hoy.
- **Criterios:**
  - Given un setup ya visto, When cierro la app y la abro sin señal, Then veo regla, tabla,
    intermedias, Doctor y listado imprimible.
  - Given que cierro sesion, Then no queda ningun dato mio en IndexedDB.
  - Given dos arqueros en el mismo telefono, Then ninguno ve datos del otro.
  - JS inicial ≤ 180 KB gzip (hoy ~171).
- **Errores nuevos:** `SM-NET-507-001` `errors.net.localStorageFailed`

### [x] F4-02 · Abrir sin señal y no tapar lo que ya se ve

- **Modulo:** pwa · **Puntos:** 5 · **Depende de:** F4-01
- **Descripcion:** RF-X-09. El guard de `_app.tsx` espera la rehidratacion, entra con la sesion
  guardada y la revalida en segundo plano: un error `SM-NET-*` no saca a nadie; un 401 o una sesion
  `null` si. En todas las pantallas que hoy miran `isError` primero (mira, intermedias, Doctor,
  imprimir, Home, papelera, perfil y equipo) el error ocupa la pantalla **solo si no hay datos**; si
  hay, se muestra un aviso "Sin conexion · datos de hace 2 h". Lo que no se puede hacer sin señal
  (equipo y setups) lo dice antes de llenar el formulario.
- **Criterios:**
  - Given sesion guardada y sin señal, When abro la app, Then estoy en mi mira en menos de 1 s.
  - Given señal sin datos, When falla la actualizacion, Then sigo viendo mis marcas y el aviso.
  - Given una sesion vencida, When vuelve la señal, Then voy a login y al entrar vuelvo a esa pantalla.

### [x] F4-03 · Cola de marcas pendientes

- **Modulo:** client, pwa · **Puntos:** 8 · **Depende de:** F4-01
- **Descripcion:** RF-X-10; cubre F4-A y F4-B. `packages/client/src/outbox/`: logica pura (encolar,
  fundir, tomar la siguiente, resolver) separada del almacenamiento.

  ```ts
  type OutboxOp = {
    opId: string; // tambien es la Idempotency-Key
    userId: string;
    kind: 'mark.create' | 'mark.update' | 'mark.delete' | 'mark.restore' | 'setup.windage';
    entityId: string;
    body: unknown;
    baseVersion: number | null;
    createdAt: string;
    status: 'pending' | 'sending' | 'blocked';
    error?: { code: string; messageKey: string; params: Record<string, unknown> };
  };
  ```

  - **Toda** escritura de marcas y deriva pasa por la cola, con o sin señal: un solo camino.
    `useMarkActions` conserva su interfaz.
  - Se funden: crear + editar = crear; editar + editar = editar; crear + borrar = nada.
  - Se envia en orden, de a una, al encolar, al abrir la app, con `online` y al volver a primer plano
    (iOS no tiene Background Sync).
  - Red, 5xx y 429: queda pendiente y reintenta. 401: espera el login. Otro 4xx: `blocked`.
  - La `Idempotency-Key` vence a las 24 h: un `SM-CORE-409-002` con el mismo id, o un 412 cuya copia del
    servidor ya es igual a la enviada, cuentan como **aplicadas**.
  - `measuredAt` es la hora en que se anoto, no la de envio.
- **Criterios:**
  - Given modo avion, When guardo una marca, cierro la app y la abro con señal, Then esta en el
    servidor una sola vez.
  - Given que el envio se corto despues de que el servidor guardo, When reintenta, Then no se duplica.
  - Given una marca creada y editada sin señal, Then sale un solo `POST` con el ultimo valor.
  - Given dos pestañas abiertas, Then cada operacion se envia una vez (Web Locks).
  - `fast-check`: cualquier secuencia fundida deja el mismo resultado que sin fundir.

### [x] F4-04 · Pendientes y conflictos a la vista

- **Modulo:** pwa, i18n · **Puntos:** 5 · **Depende de:** F4-03
- **Descripcion:** cubre F4-C y F4-D. Cada marca sin enviar lleva su señal (icono y texto, no solo
  color) y la cabecera dice "2 marcas sin enviar". Lo `blocked` se resuelve en una hoja:
  - 412: "En el telefono 4,2 · en el servidor 4,3", y se elige una;
  - distancia repetida: reemplazar o descartar la mia;
  - fuera de escala u otro: ~~editar~~ [~] reintentar o descartar; se edita desde la tabla, y la
    correccion sale en lugar de la rechazada.

  Cerrar sesion con pendientes pregunta antes: enviar o perderlas.
- **Criterios:** nada se descarta sin que el arquero lo elija; `aria-live` anuncia el cambio de
  estado; ES/EN, dark y light, 360/768/1440.

### [x] F4-05 · Version minima del cliente

- **Modulo:** api (account), pwa · **Puntos:** 2 · **Depende de:** F4-03
- **Descripcion:** lo que ADR-003 pide y no existe. `GET /api/v1/me` devuelve `minClientVersion`
  (constante de la API); si la app es menor, avisa "Actualiza para enviar tus marcas", frena la cola y
  deja leer. Con cola hace falta: un cliente viejo puede traer marcas de hace semanas.
- **Criterios:** Given `minClientVersion` mayor que mi version, Then leo todo, nada se envia y nada se
  pierde; al actualizar, la cola sale sola.

### [~] F4-06 · E2E sin señal y prueba en el campo

- **Modulo:** e2e, docs · **Puntos:** 3 · **Depende de:** F4-02, F4-04, F4-05
- **Descripcion:** `apps/pwa/e2e/offline.spec.ts` con los tres casos que fallaron en el analisis: reabrir
  sin señal, guardar y cerrar, señal sin datos. El autor prueba en Android y en iPhone instalada: modo
  avion, una noche entera y vuelta.
- **Criterios:** los tres casos en la CI; el resultado de la prueba manual en la bitacora, con modelo y
  version del sistema.
- [~] **Falta** la prueba del autor en Android y en iPhone: necesita la app publicada con HTTPS (F0-20).
  1. Instalarla, entrar y abrir un setup con marcas. 2. Modo avion, cerrarla y abrirla: ver mira,
  intermedias, Doctor e imprimir. 3. Guardar dos marcas, cerrarla y dejarla una noche. 4. Abrirla sin
  señal: siguen ahi. 5. Sacar el modo avion: los avisos se van solos y las marcas estan en otro
  dispositivo, una vez cada una.

## Bloque 3 · Entrega a amigos

### [x] F3-01 · Distancia rapida en la pantalla de la mira

- **Modulo:** pwa, i18n · **Puntos:** 3 · **Depende de:** F1-46
- **Descripcion:** la lectura grande acepta cualquier distancia: −5, −1, +1, +5 y teclado numerico, en
  m o yd. Usa `queryDistance()`; lo estimado se ve estimado. Las marcas de la tabla siguen siendo un
  toque. Intermedias queda para la tabla completa y la curva.
- **Criterios:** Given marcas a 40 y 50 m, When pido 47 desde la mira, Then veo `≈` y la lectura en 3
  toques o menos, sin cambiar de pantalla; botones ≥ 48 px; sin marcas suficientes, dice cuantas
  faltan (`SM-CALC-422-001/-002`).
- **Estado:** hecha en `feat/friends-delivery` (2026-12-23).

### [x] F3-02 · Pantalla siempre encendida

- **Modulo:** pwa · **Puntos:** 1 · **Depende de:** —
- **Descripcion:** interruptor "Mantener pantalla encendida" en la mira, con Wake Lock API; se vuelve
  a pedir al volver a primer plano. Preferencia del telefono, no del perfil. Sin soporte, no aparece.
- **Criterios:** se libera al salir de la mira; tests con `navigator.wakeLock` falso.
- **Estado:** hecha en `feat/friends-delivery` (2026-12-23). Falta verla en un telefono real.

### [x] F1-48 · Comentarios sin cuenta de GitHub

- **Modulo:** api (account), pwa, i18n · **Puntos:** 2 · **Depende de:** F1-43
- **Descripcion:** "Enviar un comentario" en el menu: `POST /api/v1/feedback` `{ id, message ≤ 1000,
  appVersion }`, guardado en la coleccion `feedback` con el `userId` de la sesion y borrado con la
  cuenta. `scripts/feedback.mjs` los lista. Sin email del autor en el codigo: el repo es publico.
- **Criterios:** 5 por dia y arquero (`SM-CORE-429-001`); aislamiento; entra en el export; aparece en la
  lista del script.
- **Estado:** hecha en `feat/friends-delivery` (2026-12-23).

### F0-20 y F1-22, ajustadas

- **F0-20:** un solo entorno, en `*.up.railway.app`, sin comprar dominio (la PWA ya hace de proxy
  de la API en el mismo origen). Atlas gratis (M0) no trae backups: `mongodump` programado y **un
  restore probado** antes de invitar a nadie. Google puede esperar.
- **Estado de F0-20 (2026-12-23):** la parte del repo esta completa: copia nocturna (`ops/backup/`), viaje
  de ida y vuelta probado en CI (job `backup`), `scripts/check-restore.mjs` y el paso a paso en
  `docs/runbooks/release-mvp.md`. Falta lo del autor: cuentas de Atlas y Railway, secretos, primer deploy,
  prueba en telefonos (F4-06) y restaurar una copia real antes de invitar a nadie.
- **F1-22:** depende de los bloques 1 y 2 y de F0-20. Prueba con 3 a 5 amigos durante dos semanas; lo
  que reporten entra a este plan antes del bloque 4.

## Bloque 4 · En centimetros

### [ ] F6-01 · Cada marca recuerda sus valores anteriores

- **Modulo:** schemas, api (calculator), pwa · **Puntos:** 3 · **Depende de:** F4-03
- **Descripcion:** RF-MRK-05; cubre F6-D. Va primero porque corregir pisa marcas. `marks.revisions`:
  hasta 20 `{ distanceM, scaleValueMm, measuredAt, replacedAt }`. Se agrega una al cambiar distancia o
  lectura, y al reemplazar una marca se heredan las de la anterior. La hoja de la marca muestra
  "Antes: 4,2 · 12 oct" con "Volver a este valor". Export `schemaVersion` 5.
- **Criterios:** Given 4,2 → 4,4 → 4,3, Then veo los dos anteriores con su fecha; volver a uno agrega
  otra revision; un cambio de escala tambien las reescala; aislamiento.
- **Datos:** `marks.revisions` (las marcas sin el campo se leen como `[]`)

### [ ] F6-02 · Dominio: del impacto a la mira

- **Modulo:** domain · **Puntos:** 3 · **Depende de:** F1-43
- **Descripcion:** **ADR-015** (la app habla en cm: geometria, correccion, margen y Doctor;
  reemplaza a ADR-013 en la unidad). `packages/domain/src/impact/impact.ts`:

  ```ts
  /** Cuanto mover la mira para corregir `offsetMm` en el blanco. */
  impactToScaleMm(offsetMm: number, distanceM: number, sightRadiusMm: number): number;
  /** Cuanto se corre el impacto si la mira se mueve `deltaMm`. */
  scaleToImpactMm(deltaMm: number, distanceM: number, sightRadiusMm: number): number;
  /** Lectura corregida. `offsetMm` positivo = arriba (vertical) o derecha (horizontal). */
  correctReading(input: {
    scaleValueMm: number;
    offsetMm: number;
    distanceM: number;
    sightRadiusMm: number;
    direction: 'down' | 'up' | 'right' | 'left';
  }): number;
  ```

- **Criterios:**
  - Given 80 mm abajo a 50 m con `R` = 850, Then la mira se mueve 1,36 mm: suma en `down`, resta en `up`.
  - Given 50 mm a la derecha a 30 m, Then suma en `right`, resta en `left`.
  - `fast-check`: ida y vuelta sin perdida; corregir 0 no cambia nada. `domain-reviewer`.

### [ ] F6-03 · Corregir por impacto

- **Modulo:** pwa, i18n · **Puntos:** 5 · **Depende de:** F6-01, F6-02, F3-01
- **Descripcion:** RF-CAL-10. Boton "Corregir" en el lugar que dejo Viento · Clima. El arquero
  toca donde pego el **centro del grupo** (arriba/abajo, izquierda/derecha, en cm o in) y ve "Baja la
  mira 1,4 mm · nueva lectura 4,3". Guarda la marca de esa distancia, y la deriva si corrigio al
  costado.
  - Vale sobre una marca medida o sobre una estimada: la estimada pasa a ser marca medida, porque el
    arquero tiro con ella. Se guarda al quantum de la mira.
  - La primera vez pide la distancia peep–pin, con un dibujo de como medirla, y la guarda en el
    arco. "No lo se" usa 850 mm y muestra "aproximado".
  - Pide 3 flechas o mas: con una sola se corrige el error del tiro, no el de la mira.
- **Criterios:**
  - Given 50 m en 4,2 (escala en cm, `down`) y 8 cm abajo, Then propone 4,3 y la anterior queda en
    las revisiones.
  - Given correccion menor que medio quantum, Then dice que no hace falta mover nada.
  - Given resultado fuera de escala, Then `SM-CALC-422-005` y no se guarda.
  - Given mira sin `unitSizeMm`, Then pide el tamaño de la unidad y explica por que.
  - Funciona sin señal; E2E en metrico e imperial.
- **Errores nuevos:** `SM-CALC-422-006` `errors.calc.needPhysicalScale`

### [ ] F6-04 · Dominio: margen de una estimacion

- **Modulo:** domain · **Puntos:** 5 · **Depende de:** F1-45, F6-02
- **Descripcion:** RN-CAL-08. `model/physical.ts` (curva fisica del diseño, **no** reemplaza al
  modelo) y `model/margin.ts`:

  ```ts
  type Geometry = { sightRadiusMm: number; peepHeightMm: number };
  fitPhysicalCurve(marks: readonly MarkPoint[], geometry: Geometry): (distanceM: number) => number;
  /** Medio ancho, en mm de mira, donde deberia caer 8 de cada 10 veces. */
  estimateMarginMm(marks: readonly MarkPoint[], distanceM: number, geometry: Geometry): number | null;
  /** La distancia que, tirada, mas baja el peor margen entre `from` y `to`. */
  nextBestDistance(input: {
    marks: readonly MarkPoint[];
    from: number;
    to: number;
    candidatesM: readonly number[];
    geometry: Geometry;
  }): { distanceM: number; beforeCm: number; afterCm: number } | null;
  ```

  `MARK_SIGMA_MM = 0.7`; sin datos del arco, `R` = 865 y `H` = 110.
- **Criterios:**
  - En el simulador, 700 arcos por caso (20/60, 20/40/60, 18/25/30 y 20 a 60 cada 10): el valor real cae
    dentro del margen **80% de las veces o mas** en cada distancia probada.
  - Con 18/25/30 y rango 18 a 50, sugiere 45 m o mas.
  - `markAt()` no cambia ningun resultado. `domain-reviewer`.

### [ ] F6-05 · El margen y la proxima distancia en pantalla

- **Modulo:** pwa, i18n · **Puntos:** 5 · **Depende de:** F6-03, F6-04
- **Descripcion:** RF-CAL-11 y RF-CAL-12. Toda lectura estimada muestra "± 4 cm" en la mira y en
  Intermedias; la curva dibuja la banda. Si el margen pasa de 30 cm, en lugar del numero dice "Falta
  informacion: tira a 50 m". Una linea sugiere la proxima distancia, por ejemplo: "Tira a 60 m: bajas
  de ± 18 a ± 6 cm". Texto de ayuda: es el error de la **mira**, no el de tu grupo.
- **Criterios:** lo medido no lleva margen; el listado imprimible tampoco; en imperial, en pulgadas;
  banda y texto legibles al sol, dark y light.

### [ ] F6-06 · Doctor en centimetros

- **Modulo:** domain, schemas, api (account), pwa, i18n · **Puntos:** 5 · **Depende de:** F6-04
- **Descripcion:** RN-CAL-06 nueva. El leave-one-out compara cada marca con la **curva fisica**
  ajustada sin ella, en cm sobre el blanco. Tolerancia por defecto **10 cm**, ×2,5 en los extremos,
  nunca menos de un quantum; el arquero la cambia de 5 a 30 cm de a 1. `doctorToleranceCm` reemplaza a
  `doctorToleranceMm` en el perfil. Con curva fisica las marcas cercanas vuelven a juzgarse: se
  retira `DOCTOR_NEAR_M` (la regla de pares de F1-45 queda). Sin escala fisica, solo monotonia.
- **Criterios:**
  - Los dos sets reales dan `ok` (peor desvio: 7,3 y 7,7 cm).
  - Simulador, 5 marcas, escala de 1 mm: 2% o menos de falsas alarmas; nombra la marca correcta en 65% o
    mas de los errores de 12 cm y en 95% o mas de los de 16 cm.
  - El aviso dice "a 40 m estas 14 cm arriba de lo que indican las otras".
- **Datos:** migracion idempotente del perfil (la tolerancia en mm no se convierte: vuelve al default)

## Bloque 5 · Recalibrar

### [ ] F6-07 · Calibraciones: ADR, spec y datos

- **Modulo:** docs · **Puntos:** 2 · **Depende de:** F1-22, F6-06
- **Descripcion:** **ADR-016**. Una **calibracion** es el conjunto de marcas de un (setup, set de
  flechas) entre dos cambios de equipo. Hay una activa por par; una nueva puede apoyarse en otra como
  **referencia**. RN-MRK-04 pasa a ser unica por calibracion. Se decide con lo que dijeron los amigos
  en F1-22: si nadie recalibra, el bloque se achica.
- **Criterios:** spec, DOMINIO, DICCIONARIO, indices y `docs/errors.md` al dia; `spec-reviewer`.

### [ ] F6-08 · Calibraciones en la API

- **Modulo:** schemas, api (calculator), client · **Puntos:** 8 · **Depende de:** F6-07
- **Descripcion:** coleccion `calibrations` `{ id, userId, setupId, arrowSetId, reason, baseId | null,
  startedAt, active }` y `marks.calibrationId`. `reason`: `initial` | `string` | `peep` | `sight` |
  `arrows` | `other`.
  - `POST /api/v1/setups/:id/calibrations` crea y activa; `GET` de la misma ruta lista;
    `POST /api/v1/calibrations/:id/activate` vuelve a una anterior.
  - `baseId` puede ser de otro set de flechas **del mismo setup**.
  - `GET /setups/:id/marks` sigue devolviendo las de la activa: la app vieja no se rompe.
  - Cambio de escala, papelera, purga y baja de cuenta incluyen a todas las calibraciones. Export
    `schemaVersion` 6.
- **Criterios:** migracion idempotente que crea una calibracion `initial` por par, probada contra Mongo
  real; una sola activa por par aun con pedidos a la vez; aislamiento, tambien en `baseId`; OpenAPI.
- **Errores nuevos:** `SM-MARK-422-003` `errors.calibration.invalidBase`

### [ ] F6-09 · Dominio: apoyarse en la calibracion anterior

- **Modulo:** domain · **Puntos:** 5 · **Depende de:** F6-04, F6-07
- **Descripcion:** `createMarkModel(marks, { reference? })`, con `reference` = marcas de la calibracion
  base. `m'(d) = α + β · m_ref(d)` mas la interpolacion de los desvios. Un tiro (o varios a menos de 15 m
  entre si) fija solo `α`; con mas se ajustan los dos, con `β` entre 0,6 y 1,6. Desde 5 marcas nuevas, la
  referencia no se usa. El margen se calcula sobre este modelo.
- **Criterios:**
  - `fast-check`: pasa **exacto** por cada marca nueva (RN-CAL-01) y, sin referencia, da lo mismo que hoy.
  - Simulador, a 50 m: con algo movido, 1 tiro a 40 m deja un error mediano ≤ 4 cm; con flechas
    nuevas, 2 tiros (20 y 60) ≤ 4 cm.
  - `domain-reviewer`.

### [ ] F6-10 · "Cambie algo": recalibrar en el campo

- **Modulo:** pwa, i18n · **Puntos:** 5 · **Depende de:** F6-05, F6-08, F6-09
- **Descripcion:** RF-CAL-13. "Cambie algo" en la mira: que cambio, y la app dice a que distancia
  tirar primero. Se carga con "Corregir" (F6-03) y la tabla entera se actualiza como estimada, con su
  margen. Un set de flechas nuevo ofrece arrancar desde otro del mismo setup. "Calibraciones
  anteriores" lista las viejas, con fecha y motivo, y deja volver. La cola suma
  `calibration.create`.
- **Criterios:**
  - Given 5 marcas y cuerda nueva, When tiro a 40 m y corrijo, Then veo las 5 distancias estimadas en
    menos de 1 minuto desde que abro la app, y las viejas intactas en el historial.
  - Funciona entero sin señal; E2E.

## Bloque 6 · Dia a dia

Tareas independientes entre si: el orden lo deciden los amigos.

### [ ] F3-03 · Distancias de una ronda en un toque

- **Modulo:** domain, pwa, i18n · **Puntos:** 3 · **Depende de:** F1-22
- **Descripcion:** cubre F3-B. Listas en `packages/domain/src/rounds.ts`: WA 70 y 50, sala 18 y 25,
  campo WA (10 a 60 m), 3D (5 a 45 m) y NFAA Field y Hunter en yardas. Se eligen en Intermedias, en el
  listado y en la tarjeta. Cada lista cita su reglamento y version.
- **Criterios:** distancias verificadas contra el reglamento vigente antes de cargarlas; una lista
  propia ("mis distancias") por setup, guardada en el telefono.

### [ ] F3-04 · Tarjeta de bolsillo para competir

- **Modulo:** pwa, i18n · **Puntos:** 3 · **Depende de:** F3-03
- **Descripcion:** formato nuevo del imprimible: 85 × 55 mm, dos columnas, letra ≥ 10 pt, con linea de
  corte. **Una lectura por distancia**, sin margen, sin angulos y sin notas (WA Libro 4, 19.1.5 y
  19.6.2). Aviso: "Confirma con tu juez: el telefono no se usa en la linea".
- **Criterios:** mide 85 × 55 mm (± 1) impresa al 100% desde Chrome y Safari; entran 14 distancias; lo
  estimado conserva `≈`.

### [ ] F3-05 · Recurvo con mira

- **Modulo:** types, schemas, api (equipment), pwa, i18n · **Puntos:** 5 · **Depende de:** F6-04
- **Descripcion:** cubre F3-E. `bowType: recurve`, sin let-off, leva ni peep; suma largo de palas y
  potencia en los dedos. `sightRadiusMm` pasa a llamarse "ojo a mira" en recurvo. Revisar los valores
  por defecto de la geometria para recurvo.
- **Criterios:** un arco compuesto existente no cambia; el simulador con 150 a 210 fps cumple los
  criterios de F1-45, F6-04 y F6-06; `SM-BOW-422-001` queda para tipos desconocidos.

### [ ] F3-06 · Corte por angulo

- **Modulo:** domain, pwa, i18n · **Puntos:** 5 · **Depende de:** F3-01, F6-04
- **Descripcion:** cubre F3-A. Angulo a mano o con el inclinometro del telefono (en iOS el permiso se
  pide al tocar). Muestra "50 m a −20° = tira como 47 m" y la lectura. Rotulado "Entrenamiento y caza:
  no permitido en competencia WA".
- **Criterios:** 0° no cambia nada; el dominio se compara con el simulador a ± 30° hasta 50 m y, si
  `d · cos(angulo)` erra mas de 3 cm, se corrige la formula en SIGHT-MATH §11; sin sensor o sin
  permiso, queda la carga a mano.

## Bloque 7 · Con datos reales

### [ ] F6-12 · Juntar sets reales

- **Modulo:** domain (fixtures), scripts · **Puntos:** 2 · **Depende de:** F1-22
- **Descripcion:** `scripts/export-to-fixture.mjs` convierte el export que un amigo **decide mandar** en
  un fixture anonimo: distancias, posiciones, escala y geometria. Nada de nombres, ids ni fechas. No se
  leen datos de la base.
- **Criterios:** 8 sets o mas, de 5 marcas o mas, de 4 arqueros distintos; un test falla si un fixture trae
  otro campo.

### [ ] F6-13 · Decidir el modelo con forma fisica

- **Modulo:** domain, docs · **Puntos:** 8 · **Depende de:** F6-04, F6-12
- **Descripcion:** **ADR-017**, solo si los datos lo sostienen. Candidato: curva fisica mas PCHIP de los
  desvios, exacto en cada marca. Habria que revisar RN-CAL-02 (monotonia) y el escalonado (con 2 marcas
  podria extrapolar).
- **Criterios:** se adopta si, sacando una marca por vez en los sets **reales**, el error mediano en cm baja
  20% o mas y ningun set empeora mas de 2 cm. Si no, se documenta y queda el modelo actual. En los
  dos casos se recalibran la tolerancia del Doctor y el margen.

### [ ] F2-01 · Tape: geometria

- **Modulo:** domain · **Puntos:** 5 · **Depende de:** F1-22
- **Descripcion:** cubre F2-A. `domain/maker`: posiciones de cada linea y numero de un tape a escala real,
  desde el modelo y la escala de la mira. ADR-011 pasa a Aceptada. Necesita escala fisica
  (`SM-CALC-422-006`).
- **Criterios:** las posiciones coinciden con `markAt()` a 0,01 mm; las etiquetas no se pisan.

### [ ] F2-02 · Tape: PDF a escala y calibracion de impresora

- **Modulo:** pwa · **Puntos:** 5 · **Depende de:** F2-01
- **Descripcion:** cubre F2-B y F2-C. PDF generado en el telefono o la PC, con barra de control de 100 mm. El
  arquero mide la barra impresa, carga lo que dio y el factor queda guardado en ese dispositivo.
- **Criterios:** barra de 100 mm ± 0,3 despues de calibrar, en dos impresoras; el generador de PDF se carga
  aparte del JS inicial.

---

# Fases siguientes (epicas)

~~Se desglosan en tareas al cerrar la fase anterior.~~ [~] 2026-12-22: lo que se hace esta en tareas en
"Mejoras para uso libre"; aca queda el origen de cada una y lo que esta en pausa.

### F2 — MAKER

- **F2-A** Geometria del tape en `domain/maker` (ADR-011 pasa a Aceptada). → F2-01
- **F2-B** PDF en el cliente a escala real con barra de 100 mm. → F2-02
- **F2-C** Calibracion de impresora por usuario. → F2-02
- **F2-D** Editor de forma y tamaño (desktop) sin alterar la escala. — en pausa
- **F2-E** Modulo `maker` en la API (diseños guardados, factor de impresora). — en pausa

### F3 — Campo

- **F3-A** Corte por angulo con inclinometro (permisos iOS) y entrada manual. → F3-06
- **F3-B** Presets de rondas: WA 70/50, sala 18/25, NFAA Field/Hunter, 3D. → F3-03
- **F3-C** Wind / Weather: correccion manual por sesion (vertical y deriva). — en pausa
- **F3-D** ~~Deriva por marca.~~ Adelantada a F1-42.
- **F3-E** Recurvo (`bowType: recurve`, campos propios). → F3-05

### F4 — Offline-first

- **F4-A** Cola de mutaciones persistida (IndexedDB) en `client`. → F4-03
- **F4-B** Sincronizacion y reintentos con la idempotencia existente. → F4-03
- **F4-C** Resolucion de conflictos 412 en la UI. → F4-04
- **F4-D** Estado de sincronizacion visible (el "Synced 2 min ago" del diseño). → F4-04

### F5 — Monetizacion y landing (en pausa: la app es libre y gratuita)

- **F5-A** Entitlements: catalogo de planes, middleware, estado `locked` de miras.
- **F5-B** Pasarelas detras de adaptador (decidir Merchant of Record).
- **F5-C** Trial, dunning, gracia, reconciliacion.
- **F5-D** `apps/landing` prerenderizada con precios.

### F6 — Diferenciacion

- **F6-A** Semilla balistica (RK4 + busqueda binaria), `origin: seeded`. — en pausa
- **F6-B** Motor de condiciones aprendido. — en pausa
- **F6-C** Comparar sets de flechas superpuestos. — en pausa
- **F6-D** Historial de cambios de marcas. → F6-01
- **F6-E** Compartir con coach (lectura). — cancelada
- **F6-F** Statistics (definir alcance sin caer en scoring, fuera de alcance). — cancelada

### F7 — Salida al mercado (en pausa; el restore probado va en F0-20)

- **F7-A** Landing auditada y SEO. **F7-B** Legales. **F7-C** Sentry y analytics cookieless.
  **F7-D** Backups con restore probado. **F7-E** Lanzamiento: CBA y liga bahiense, luego
  ArcheryTalk y r/Archery.
