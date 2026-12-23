# Publicar y mantener la app (F0-20, F1-22)

> Un solo entorno, en `*.up.railway.app`, sin dominio propio. Cada paso dice como se verifica. Lo
> que esta entre `<>` se completa en el momento y **no se escribe en el repo**: es publico.
> Contexto: TECNICO §11–12 (pipeline y deploy), spec §2 (metricas), ADR-000 (aislamiento).

El orden importa: **nadie entra antes de que una copia haya vuelto entera** (§3).

## 1. Crear lo de afuera (una vez)

### 1.1 Base de datos (Atlas, plan gratis)

1. Proyecto `sight-mapper` → cluster **M0**, en la region mas cercana a la de Railway.
2. Dos usuarios, cada uno con una contraseña larga generada (solo letras y numeros: van en una URL):

   | Usuario  | Rol                       | Para que                                    |
   | -------- | ------------------------- | ------------------------------------------- |
   | `app`    | `readWrite@sightmapper`   | La API y las migraciones                    |
   | `lector` | `read@sightmapper`        | La copia nocturna, las metricas y los comentarios |

3. Network Access: `0.0.0.0/0`. La salida de Railway no tiene una IP fija en los planes basicos. La
   puerta es la contraseña: por eso es larga y ningun usuario es administrador.
4. Las dos URI llevan el nombre de la base: `mongodb+srv://<usuario>:<clave>@<host>/sightmapper?retryWrites=true&w=majority`.
   Sin el nombre, la app escribe en `test` y la copia sale vacia (y falla: lo controla).

El M0 no trae backups, tiene 0,5 GB y se pausa tras 30 dias sin conexiones. La copia nocturna se
conecta todos los dias.

### 1.2 Railway

Un proyecto con un bucket y tres servicios, todos desde este repositorio y `main`, con la raiz del
repo como contexto. En cada servicio: Settings → **Config file path**.

| Servicio | Config file path         | Dominio publico |
| -------- | ------------------------ | --------------- |
| `api`    | `/apps/api/railway.json` | No: la PWA le habla por la red privada |
| `pwa`    | `/apps/pwa/railway.json` | Si, `<app>.up.railway.app` |
| `backup` | `/ops/backup/railway.json` | No            |

Bucket: `backups`. Es privado siempre. **No** ponerle regla de borrado (lifecycle): las copias
viejas las borra el servicio, y solo despues de guardar una nueva.

Variables de `api`:

| Variable | Valor |
| -------- | ----- |
| `NODE_ENV` · `APP_ENV` · `PORT` | `production` · `prod` · `3000` |
| `MONGODB_URI` | La del usuario `app` |
| `BETTER_AUTH_SECRET` | 32 bytes al azar (el comando esta en `.env.example`) |
| `BETTER_AUTH_URL` · `CORS_ORIGINS` | `https://<app>.up.railway.app` en las dos |
| `AUTH_REQUIRE_EMAIL_VERIFICATION` | `false`: sin dominio no hay emails (§6) |

Variables de `pwa`: `API_UPSTREAM` = `api.railway.internal:3000`. `VITE_API_URL` y `API_ORIGIN` quedan
sin definir: la app y la API son el mismo origen.

Variables de `backup` (las del bucket, como referencia: `Bucket` es el nombre que tenga):

| Variable | Valor |
| -------- | ----- |
| `MONGODB_URI` | La del usuario `lector` |
| `BACKUP_TARGET` | `backup:${{Bucket.BUCKET}}` |
| `RCLONE_CONFIG_BACKUP_TYPE` · `RCLONE_CONFIG_BACKUP_PROVIDER` | `s3` · `Other` |
| `RCLONE_CONFIG_BACKUP_ENDPOINT` · `RCLONE_CONFIG_BACKUP_REGION` | `${{Bucket.ENDPOINT}}` · `${{Bucket.REGION}}` |
| `RCLONE_CONFIG_BACKUP_ACCESS_KEY_ID` | `${{Bucket.ACCESS_KEY_ID}}` |
| `RCLONE_CONFIG_BACKUP_SECRET_ACCESS_KEY` | `${{Bucket.SECRET_ACCESS_KEY}}` |
| `RCLONE_CONFIG_BACKUP_FORCE_PATH_STYLE` | `false` (la pestaña Credentials del bucket dice que estilo usa) |
| `RCLONE_CONFIG_BACKUP_NO_CHECK_BUCKET` | `true` |

## 2. Primera vez arriba

| Paso | Como se verifica |
| ---- | ---------------- |
| CI de `main` en verde | GitHub Actions: todos los jobs, incluidos `e2e` y `backup` |
| `api` desplegado | El deploy corre las migraciones, y Railway solo lo da por bueno si `/ready` responde 200 (la base contesta) |
| `pwa` desplegado | `https://<app>.up.railway.app` abre "Iniciar sesion" |
| Las dos se hablan | Crear la cuenta propia, entrar, crear un setup y ver una marca |
| La version es la buena | Ajustes muestra la del `package.json` raiz, sin sufijo |
| Los limites por IP miran al arquero | En el log de `api`, la IP de un pedido es la del telefono y no una `10.x`/`100.x` |
| Funciona sin señal (F4-06) | En un Android y un iPhone: instalar la app, abrir un setup, modo avion, cerrar y abrir, guardar una marca, volver a tener señal: la marca queda guardada |
| Las marcas del autor | `scripts/data/README.md` (F1-21) |

## 3. La copia de la base

`ops/backup/` corre todas las noches a las 07:00 UTC (04:00 en Argentina): vuelca la base, la
comprime, la sube con la fecha en el nombre, comprueba lo subido y recien ahi borra las copias de mas de 30
dias. Si algo falla, la corrida termina en error y no borra nada. El CI prueba el viaje entero, fallas
incluidas, contra servidores de descarte (`ops/backup/test.sh`).

**Una vez por semana** mirar Railway → `backup` → Cron Runs: la ultima corrida termino bien y en el log
dice `backup OK`. Nadie avisa si dejo de correr.

### 3.1 Probar que vuelve (antes de invitar a nadie, y cada 3 meses)

Se restaura en **otro** cluster, nunca sobre el de la app. Atlas da un M0 gratis por proyecto: crear el
proyecto `sight-mapper-restore`, con un usuario `readWriteAnyDatabase`.

1. Railway → `backup` → **Run now**, y esperar el `backup OK`. Que no haya nadie usando la app.
2. Railway → bucket `backups` → Files → bajar la copia mas nueva. Tiene los datos de todos: se
   borra de la computadora al terminar.
3. Instalar una vez las [MongoDB Database Tools](https://www.mongodb.com/try/download/database-tools) y restaurar:

   ```powershell
   mongorestore --uri "<uri del cluster de prueba>" --archive="<copia>.archive.gz" --gzip
   ```

4. Comparar. Tiene que decir "La copia volvio entera.":

   ```powershell
   $env:SOURCE_URI="<uri de lector>"; $env:RESTORED_URI="<uri del cluster de prueba>"; node scripts/check-restore.mjs
   ```

5. Anotar en la BITACORA la fecha, cuanto tardo y el resultado. Borrar la copia bajada y el cluster
   de prueba.

### 3.2 Recuperar de verdad

1. Apagar el servicio `api` (nadie escribe mientras tanto).
2. Restaurar la copia en un cluster **nuevo** (3.1, pasos 2 y 3) con sus dos usuarios (1.1).
3. Cambiar `MONGODB_URI` en `api` y en `backup`, y encender. El cluster roto queda como esta hasta entender que paso.
4. Se pierde lo guardado despues de la copia: hasta un dia. Avisarles a los arqueros. Una cuenta
   dada de baja en ese tiempo vuelve con su pedido de baja, y el job la borra de nuevo.

## 4. Publicar una version nueva

1. Subir el `version` del `package.json` raiz (semver; unica fuente, RF-X-03) en el PR.
2. Mergear con el CI en verde. Railway despliega `main` solo; las migraciones corren antes del
   arranque, y si fallan la version anterior sigue atendiendo.
3. Si trae una migracion que cambia datos: correr la copia a mano **antes** de mergear.
4. Humo (2 minutos): entrar, abrir un setup, ver la lectura de una distancia, cerrar sesion.
5. La app instalada ofrece la version nueva ("Actualizar"): no se fuerza.

**Si algo sale mal:** Railway → redeploy del deploy anterior. Una migracion ya aplicada **no se deshace
a mano** en Atlas: se escribe una migracion nueva que corrige.

## 5. Metricas (spec §2), a los 14 dias

```powershell
$env:MONGODB_URI="<uri de lector>"; node scripts/metrics.mjs --since <fecha>
```

- Solo conteos y porcentajes: ningun id, email ni lectura sale del script.
- Sin metas mientras la app sea libre (spec §2): se miran para aprender. "Marcas re-medidas" es una
  aproximacion (cambios de lectura despues de guardar): el Doctor no guarda lo que señalo.
- El tiempo de abrir la app a ver la marca (< 3 s en 4G) se mide en el campo, con un telefono.

## 6. Prueba con amigos

3 a 5 arqueros, cada uno con su arco y su mira reales, durante dos semanas.

**Antes de pasarles el link, decirles:**

- **Si se olvidan la contraseña, no la recuperan solos.** Sin dominio la app no manda emails. Que la guarden en
  el telefono. Si pasa: la piden desde "Olvide mi contraseña", y el autor busca en el log de `api` la
  linea `email (not sent)` y les pasa el link, **solo a esa persona y por un canal donde sepa que es ella**. Vence en
  una hora y es de un solo uso.
- Que instalen la app (Agregar a pantalla de inicio) y la abran una vez con señal antes de ir al campo.
- Que los comentarios se mandan desde el menu, "Enviar un comentario".

**Les toca:** crear la cuenta, seguir la guia, cargar las marcas de una sesion y usarla en la salida siguiente.

**Preguntas despues:** ¿la lectura que mostro era la que fijaste? ¿algo te freno? ¿que te falto?

**Leer los comentarios** (fecha, version y texto; nunca quien lo mando):

```powershell
$env:MONGODB_URI="<uri de lector>"; node scripts/feedback.mjs --since <fecha>
```

Quien tenga cuenta de GitHub puede abrir un issue con la plantilla "Archer feedback". Cada comentario
se tria en `docs/ACTION-PLAN.md`: bug (al bloque actual), mejora (al bloque que corresponda) o
descartado (con el motivo en la BITACORA).
