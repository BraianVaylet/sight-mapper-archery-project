# Sight Mapper — contexto del proyecto

PWA de **marcas de mira** para arqueros (ES + EN). El arquero registra en que punto de la escala va
la mira a cada distancia, por setup (arco + mira + flechas), y la app calcula las que nunca tiro y
señala marcas probablemente mal medidas.

**La spec manda:** `docs/spec/SIGHT-MAPPER-SPEC.md`. Si algo queda fuera de spec, primero se
actualiza la spec, despues se codea. Indice de docs: `docs/README.md`.

Proyecto **desde cero**: `bow-sight-project` y `bv-bow-sight` son solo referencia; no se copia
codigo de ahi.

## Estado

Al 2026-12-23 (detalle en `docs/ACTION-PLAN.md` y `docs/BITACORA.md`):

- **Rumbo:** libre y gratuita para arqueros amigos. Se trabaja **por bloques** (ACTION-PLAN,
  "Mejoras para uso libre"): 1 base sana, 2 sin señal, 3 entrega a amigos, 4 en centimetros,
  5 recalibrar, 6 dia a dia, 7 con datos reales. El 4 no arranca sin que el 3 este en uso. Cobro,
  landing, lanzamiento, viento y clima: en pausa. Compartir setups y Statistics: cancelados.

- **Fase 0:** hecha salvo F0-15 casi (auth: falta probar Google) y F0-04 y F0-20 **bloqueadas**
  (tablero; Railway, Atlas, dominio y Google OAuth).
- **Fase 1 (MVP):** F1-01..F1-21 hechas. Quedan pruebas manuales: al sol (F1-18) y con lector de
  pantalla (F1-19), y correr el E2E (F1-20) y la importacion (F1-21) contra staging/prod.
- **Rediseño blueprint** (F1-23..F1-33): mergeado en PR #2; F1-33 espera la prueba al sol y el
  lector de pantalla. Traspaso y decisiones en `docs/redesign/` (comando `/redesign`).
- **Ajustes post-rediseño** (F1-34..F1-41): mergeados en PR #3 y PR #4 — logo → Home, menu a la
  derecha, unidades por seccion (`profiles.units`), version del `package.json` raiz (`0.1.0`),
  rangos de equipo con motivo, tolerancia del Doctor por arquero (ADR-013) y logo nuevo.
- **F1-42 (deriva de base por setup, F3-D adelantada):** PR #8 (`feat/windage`) — escala
  horizontal en la mira, una deriva por setup (`setup.windageMm`), segunda regla, export
  `schemaVersion` 3. F1-22 depende de ella.
- **Bloque 1 (F1-43..F1-47, F1-49):** hecho en `feat/solid-base` y `feat/off-scale-notice`. Version
  `0.2.0` en `main` (PR #9).
- **Bloque 2 (F4-01..F4-06, sin señal):** hecho en `feat/offline` (ADR-014): copia de Query en IndexedDB
  (`apps/pwa/src/app/offline/`) y cola de marcas y deriva (`packages/client/src/outbox/`). **Toda**
  escritura de marcas pasa por la cola. Falta la prueba en Android y iPhone, que necesita produccion.
- **Bloque 3 (F3-01, F3-02, F1-48, F0-20, entrega a amigos):** lo del repo, hecho en `feat/friends-delivery`:
  distancia rapida, pantalla encendida, comentarios y copia nocturna (`ops/backup/`). Falta lo del autor:
  cuentas, primer deploy y un restore real (`docs/runbooks/release-mvp.md`). El 4 no arranca sin eso en uso.
- **F1-22 (release):** metricas, runbook y canal de feedback listos; falta todo lo que necesita
  produccion (F0-20), incluida la migracion `20261117000000-profile-units.js`.
- El Mark Doctor esta calibrado con solo 2 sets reales: recalibrar con mas (cambia solo el default).

Herramientas del repo: `.claude/` (agentes `spec-reviewer`, `domain-reviewer`,
`security-reviewer`, `test-writer`; comandos `/adr`, `/bitacora`, `/new-task`, `/new-module`; hooks
que bloquean secretos, piden confirmacion en `docs/spec/` y `packages/domain/src/`, y formatean).
Un `CLAUDE.md` por app y por el dominio tiene las reglas locales.

## Stack

TypeScript `strict` · React 19 + TanStack (Router/Query/Form/Table) · Tailwind v4 · Zustand ·
Nuqs · Motion · catalogos i18n tipados propios · fuentes propias Chakra Petch + IBM Plex (woff2,
precache) · `vite-plugin-pwa` · Hono · Better Auth · Mongoose 9 + MongoDB Atlas
(replica set) · Zod 4 · Temporal · Pino · Resend · Vitest + fast-check + Testing Library + MSW +
mongodb-memory-server + Playwright · pnpm + Turborepo · Railway.

## Estructura

```
apps/      api · pwa
packages/  domain (math puro) · schemas (Zod) · types · i18n · ui · client · config
```

API = monolito modular: `apps/api/src/modules/<mod>/{domain,application,infrastructure}` + `core/`.
Modulos: `account`, `equipment` (bows, sights, arrows), `calculator` (setups, marks). Se comunican
por puertos o eventos, **nunca** importandose.

## Reglas no negociables

1. **El `userId` sale de la sesion**, nunca del body ni de la query. Repositorio que lo inyecta +
   plugin de Mongoose + suite de aislamiento. Recurso ajeno → **404**. → ADR-000
2. **Empirico primero.** `@sight-mapper/domain` es puro (sin I/O, framework, reloj ni azar). El
   modelo **pasa exacto por cada marca medida**. Lo calculado se muestra siempre como estimado y no
   se persiste. Escalonado 2/3/5. → ADR-001, `docs/domain/SIGHT-MATH.md`
3. **Errores:** `SM-<MOD>-<HTTP>-<NNN>`, envelope `{ success:false, error:{ code, messageKey,
   params, requestId, timestamp } }`. La API manda **claves, nunca prosa**. Codigos declarados en
   `docs/errors.md` antes de codear. → ADR-010
4. **Unidades:** canonico — distancias en **metros**, escala de mira en **milimetros** (via
   `SightScale`). Conversion solo en el borde de presentacion. → ADR-005
5. **Wire:** ids UUIDv7 del cliente · `Idempotency-Key` en todo POST · `If-Match` en PATCH/PUT/DELETE ·
   cursor, nunca `skip` · soft delete. → ADR-006
6. **Borrado:** componente usado por un setup → 409 + archivar. Setup → papelera 30 dias. → ADR-008
7. **Estados** solo por transicion explicita (`archive`, `restore`…), nunca `update` libre.
8. **Validacion:** Zod en `@sight-mapper/schemas`, compartido front/back.
9. **Frontera de estado:** Query = servidor · Zustand = UI · Nuqs = URL. Nunca duplicar servidor en
   Zustand.
10. **Idioma:** codigo y commits en ingles; docs en español (es-AR, sin tildes, como el resto);
    UI ES y EN via catalogos tipados.

## Prohibido

`any` · `console.log` · TODOs sueltos · logica de negocio en componentes React · secretos en el
repo · importar entre modulos · `new Date()` fuera del traductor de persistencia · strings de
usuario fuera de catalogos · I/O en `@sight-mapper/domain` · tocar Atlas a mano · copiar codigo de
competidores (ADR-011).

## Definition of Done

Completo en spec §20. Minimo: tests con la cobertura de su zona · aislamiento por usuario · Zod
compartido · error tipado declarado · logs estructurados · estados vacio/carga/error · accesible ·
responsive 360/768/1440 · dark y light · ES y EN · OpenAPI · entrada en `docs/BITACORA.md`.

## Decisiones tomadas — no re-litigar

`docs/adr/000`–`014`. Indice en `docs/adr/README.md`.
