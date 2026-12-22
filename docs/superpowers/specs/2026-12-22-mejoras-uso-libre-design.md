# Mejoras para uso libre — diseño

> Estado: **propuesto, falta la aprobacion del autor**. Fecha: 2026-12-22.
> Tareas: [ACTION-PLAN.md](../../ACTION-PLAN.md), "Mejoras para uso libre". La spec se actualiza en
> F1-43, antes de codear. Los bloques 2 y 5 tienen ademas su propio ADR.

## Intencion

La app deja de prepararse para venderse: es **libre y gratuita para arqueros amigos**. Tiene que
servir de verdad en el campo y dar algo que las otras no dan. Ese algo es **hablar en centimetros
sobre el blanco**: "pegue 8 cm abajo a 50 m" devuelve la marca nueva, y toda distancia estimada
dice cuanto se le puede errar.

## Objetivos

- Abrir, consultar y anotar marcas **sin señal**, sin perder ninguna y sin mentir sobre su estado.
- Corregir la mira desde el impacto, y recalibrar con 1 o 2 tiros despues de un cambio de equipo.
- Que el Doctor no acuse marcas buenas y encuentre las malas antes.

## No objetivos

- Cobro, landing, metas de activacion, lanzamiento publico (F5 y F7 quedan en pausa).
- Scoring, estadisticas de tirada, viento y clima.
- Crear o editar arcos, miras, flechas y setups sin señal: solo marcas y deriva.

## Anti-objetivos

- Que algo sin enviar parezca guardado en el servidor.
- Que un valor calculado parezca medido, o que el margen prometa mas de lo que se probo.
- Que el arquero lleve a competir algo que el reglamento prohibe.

## Que se encontro (2026-12-22, sobre `main` en `edc24fb`)

| Hallazgo | Como se vio |
| -------- | ----------- |
| Reabrir la app sin señal da pantalla de error | Playwright, build de produccion, 360 px |
| Una marca guardada sin señal parece guardada y se pierde si se cierra la app | Idem |
| Con señal pero sin datos, un error tapa la pantalla aunque las marcas ya estaban cargadas | Idem; `isError` se mira antes que `data` |
| El Doctor da `inconsistent` con marcas perfectas a 5/10/20/30/40/50 m | Simulacion contra `diagnose()` |
| Con 5 marcas y 4 mm, el Doctor señala 7–10% de los errores de 12 cm | Simulacion |
| `pnpm audit --prod`: 2 criticas, 3 altas, 11 moderadas, 1 baja | `mongodb`, `vite`, `mongoose`, `parse5`, `hono`… |

**Limite de estos numeros:** el simulador y la curva propuesta comparten la forma, asi que la
simulacion la favorece. Con los 2 sets reales del autor, el modelo actual y el propuesto **empatan**.
Por eso el modelo de calculo no se cambia hasta tener mas sets reales (F6-12 y F6-13); la curva se usa antes
solo como **segunda opinion** (margen, Doctor, recalibrado).

## Geometria y formulas

`R` = distancia peep–pin (`bow.sightRadiusMm`), `H` = altura del peep sobre la flecha
(`bow.peepHeightMm`), `d` en metros, posiciones en mm.

- **Impacto ↔ mira:** `deltaMm = offsetMm · R / (d · 1000)`. Con `R` = 850 mm, 1 mm de mira son
  2,1 cm a 18 m, 5,9 cm a 50 m y 8,2 cm a 70 m.
- **Sentido:** la mira **sigue a la flecha**. Pego abajo → la mira baja; pego a la derecha → va a
  la derecha. En una escala `down`, bajar es sumar.
- **Curva fisica:** `m(d) = z + B · d · F(k0·d) + C/d`, con `F(u) = (e^{2u} − 1 − 2u) / (2u²)`,
  `k0 = 0,0013` y `C = R·H/1000` (95 mm·m si faltan los datos). Solo se ajustan `z` y `B`, por
  minimos cuadrados: alcanza con 2 marcas.
- **Vuelta de la mira a corta distancia:** como el ojo esta arriba de la flecha, las lecturas bajan
  hasta cierta distancia `d0` y despues suben. Dos distancias `a < b` pueden leerse al reves sin
  error si `a·b < d0²`. En 3000 arcos simulados de 150 a 350 fps, `d0` tuvo mediana 11 m y maximo 17 m.

## Enfoques

### Sin señal (bloque 2, ADR-014)

| Enfoque | A favor | En contra |
| ------- | ------- | --------- |
| Cache HTTP en el service worker (lo que dice TECNICO §8) | Poco codigo | No sabe de quien son los datos; no resuelve la sesion ni la escritura |
| Persistir las mutaciones pausadas de TanStack | Ya esta en el stack | Solo pausa si `navigator.onLine` es `false`: con señal sin datos falla y se pierde |
| **Cache de Query en IndexedDB + cola propia (elegido)** | Separado por arquero, se borra al salir, cubre "señal sin datos", muestra el estado | Mas codigo propio |

La cola cubre solo marcas y deriva. Las operaciones sobre una misma marca se **funden** antes de
enviarse (crear + editar = crear; crear + borrar = nada), asi nunca hay dos versiones en vuelo.

### Doctor en cm (bloque 4, ADR-015)

Deteccion (nombra la marca correcta) con un error interior de X cm; escala de 1 mm:

| Metodo | Falsas alarmas | 12 cm | 16 cm | 24 cm |
| ------ | -------------- | ----- | ----- | ----- |
| Hoy: parabola, 4 mm, 5 marcas | 0% | 10% | 34% | 85% |
| Parabola con 8 cm, 5 marcas | 9% | 38% | 44% | 45% |
| **Curva fisica con 10 cm, 5 marcas (elegido)** | 0% | 75% | 98% | 100% |
| **Idem, 8 marcas** | 2% | 81% | 97% | 100% |

Pasar a cm **sin** cambiar la curva empeora. Con la elegida, los dos sets reales dan `ok`: el peor
desvio es 7,3 cm en el bueno y 7,7 cm en el dudoso.

### Margen (bloque 4, ADR-015)

`margen = 1,28 · √(Σ sensibilidad_i² + (modelo actual − curva fisica)²)`, donde `sensibilidad_i` es
cuanto cambia la estimacion al mover la marca `i` 0,7 mm. En simulacion el valor real cayo dentro
del margen entre 84% y 100% de las veces:

| Marcas | Distancia | Margen tipico |
| ------ | --------- | ------------- |
| 20/30/40/50/60 | 45 m | ± 4 cm |
| 20/30/40/50/60 | 70 m | ± 18 cm |
| 20/60 | 40 m | ± 7 cm |
| 18/25/30 | 50 m | ± 126 cm: no se muestra como util, se sugiere donde tirar |

### Recalibrar (bloque 5, ADR-016)

| Enfoque | A favor | En contra |
| ------- | ------- | --------- |
| Guardar marcas `seeded` calculadas | El enum ya existe | Conviven con las medidas y deforman la curva; lo calculado queda persistido |
| Desplazar todas las marcas en el lugar | Simple | Se pierde la tabla anterior y lo medido deja de serlo |
| **Calibraciones: cada cambio abre una nueva, con la anterior como referencia (elegido)** | Nada se pierde, lo calculado no se guarda, sirve igual para flechas nuevas | Entidad y migracion nuevas |

Con referencia: `m'(d) = α + β · m_ref(d)`, mas la correccion que hace pasar **exacto** por los
tiros nuevos. Un tiro fija `α` (`β = 1`); dos o mas ajustan ambos. Desde 5 marcas nuevas, la
referencia se deja de usar.

| Caso (simulado, error mediano a 50 m) | Sin recalibrar | Con recalibrado |
| ------------------------------------- | -------------- | --------------- |
| Se movio algo (peep, cuerda, mira) | 12 cm | 3,1 cm con 1 tiro a 40 m |
| Flechas nuevas | 17,6 cm | 7,2 cm con 1 tiro a 30 m; 2,6 cm con 2 (20 y 60 m) |

### Compartir un setup (bloque 6)

El setup viaja **dentro del link** (fragmento `#`, que no llega al servidor) y quien lo abre crea una
**copia propia**. No hay acceso a datos ajenos: ADR-000 no se toca.

## Competencia

World Archery, Libro 4 (version 2026-01-27), art. 19.1.5 y 19.6.2, campo y 3D: se pueden llevar las
marcas propias, **una sola referencia por distancia**; no se puede calcular distancias ni angulos
con el telefono. La tarjeta impresa cumple eso. Angulo y margen se rotulan "entrenamiento y caza".
