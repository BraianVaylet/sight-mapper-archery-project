# La matematica de las marcas

> Que hace `@sight-mapper/domain`, por que lo hace asi y que no se puede tocar. Es el activo tecnico
> del producto: no puede vivir solo en el codigo. → [ADR-001](../adr/001-empirical-first.md)
>
> Se implementa **desde cero** (no se porta codigo de proyectos previos), con TDD y tests de
> propiedades. Las lecciones de los proyectos previos estan en
> [ANALISIS-INICIAL.md](../ANALISIS-INICIAL.md) §6.

---

## 1. El problema

El arquero tiro a algunas distancias y anoto donde quedo la mira en cada una. Quiere saber donde va
la mira a las demas.

Dados los puntos medidos `(d_i, m_i)` —distancia en **metros**, posicion de escala en
**milimetros**— construir `m = f(d)` que:

1. pase **exacto** por cada punto medido,
2. sea **monotona** y **no sobrepase** entre puntos medidos,
3. extrapole con criterio y **siempre declarado como estimado**,
4. permita detectar el punto que probablemente este mal medido.

El dominio es agnostico de unidades de presentacion: entra metros y milimetros, sale milimetros.
Convertir a yardas, pulgadas, clicks o a la escala impresa de la mira ocurre afuera
([UNIDADES.md](UNIDADES.md)).

## 2. Por que no balistica ni regresion global

- **Balistica desde specs** (Archer's Advantage, PCA): sirve antes de tirar, pero traslada todo el
  error de entrada al resultado. La queja mas repetida en sus foros: "cargue los datos y todas las
  marcas salieron mal", y usuarios bajando la velocidad a mano para que el tape cierre. Queda como
  **semilla** en F6, nunca como autoridad.
- **Regresion cuadratica global** (Archery Sight Mark Pro): robusta al ruido, pero la curva **no
  pasa por ningun punto medido**. El arquero ve que a 30 m la app dice 2.1 cuando el tiro y anoto
  2.0, y deja de creerle. Con razon.

## 3. Preprocesado

1. Se toman solo las marcas `measured` no borradas del par (setup, set de flechas).
2. Se ordenan por distancia.
3. **Distancias repetidas** (no deberian existir por RN-MRK-04, pero el dominio no confia): se
   colapsan promediando la posicion. Sin eso, PCHIP divide por cero.
4. Valores no finitos o distancias `≤ 0` lanzan `DomainError` (bug de quien llama, no del arquero).

## 4. Calculo escalonado

| `n` marcas | Dentro de `[d_min, d_max]` | Fuera del rango          | Doctor                     |
| ---------- | -------------------------- | ------------------------ | -------------------------- |
| 0          | —                          | —                        | `insufficient`             |
| 1          | solo `d_1` exacto          | —                        | `insufficient`             |
| 2          | PCHIP (lineal con 2 puntos)| — (`SM-CALC-422-002`)    | solo monotonia             |
| 3–4        | PCHIP                      | parabola anclada         | solo monotonia             |
| ≥ 5        | PCHIP                      | parabola anclada         | monotonia + leave-one-out  |

[+] (F1-45, §7) Para el leave-one-out cuentan solo las marcas de 15 m o mas. Si ademas ningun par se
puede juzgar, el resultado es `insufficient` aunque haya marcas.

Constantes en `packages/domain/src/constants.ts`:

```ts
export const CALC_MIN_MARKS_INTERPOLATE = 2;
export const CALC_MIN_MARKS_EXTRAPOLATE = 3;
export const CALC_MIN_MARKS_DOCTOR = 5;
export const EXTRAPOLATION_WARN_RATIO = 0.25; // mas alla de 25% del rango medido: baja confianza
export const DOCTOR_MIN_ABS_MM = 4;           // tolerancia de medicion por defecto ([~] el arquero la ajusta, §8.3); nunca menos que el quantum
export const DOCTOR_ENDPOINT_FACTOR = 2.5;    // los extremos se predicen extrapolando: mas tolerancia
export const DOCTOR_PARALLAX_M = 20;          // [+] un par (a, b) se juzga solo si a·b ≥ 20² (§7)
export const DOCTOR_NEAR_M = 15;              // [+] mas cerca, fuera del leave-one-out (§8.2)
export const DOCTOR_TIE_MIN_GAP_M = 9;        // [+] leerse igual es error desde esta diferencia (§7)
export const MAX_DISTANCE_M = 300;
```

## 5. Dentro del rango: PCHIP

Spline cubico de Hermite por tramos con tangentes de **Fritsch–Carlson** (variante de Fritsch–
Butland, la que usa SciPy en `PchipInterpolator`).

Con `h_k = d_{k+1} − d_k` y `δ_k = (m_{k+1} − m_k) / h_k`:

- **Tangentes interiores** `t_k`, `k = 1..n−2`:
  - si `δ_{k−1} · δ_k ≤ 0` → `t_k = 0` (extremo local: evita el sobrepaso);
  - si no, media armonica ponderada:
    `w1 = 2h_k + h_{k−1}`, `w2 = h_k + 2h_{k−1}`, `(w1 + w2) / t_k = w1/δ_{k−1} + w2/δ_k`.
- **Tangentes de los extremos** (formula de tres puntos, recortada):
  `t_0 = ((2h_0 + h_1)δ_0 − h_0 δ_1) / (h_0 + h_1)`;
  si `sign(t_0) ≠ sign(δ_0)` → `t_0 = 0`;
  si `sign(δ_0) ≠ sign(δ_1)` y `|t_0| > 3|δ_0|` → `t_0 = 3δ_0`. Simetrico en el otro extremo.
- **Con `n = 2`**: `t_0 = t_1 = δ_0`, es decir, interpolacion **lineal**.
- **Evaluacion** en `d ∈ [d_k, d_{k+1}]` con `s = (d − d_k)/h_k` y la base de Hermite:
  `f(d) = h00(s)·m_k + h10(s)·h_k·t_k + h01(s)·m_{k+1} + h11(s)·h_k·t_{k+1}`.

Propiedades garantizadas (y testeadas):

1. `f(d_i) = m_i` **exacto** (se devuelve `m_i` sin evaluar el polinomio cuando `d = d_i`).
2. Si los datos son monotonos, `f` es monotona.
3. En `[d_k, d_{k+1}]`, `f` queda entre `m_k` y `m_{k+1}`.

## 6. Fuera del rango: parabola anclada

1. Ajuste por minimos cuadrados `q(d) = a·d² + b·d + c` sobre **todos** los puntos medidos.
   Para estabilidad numerica se ajusta sobre la variable centrada y escalada
   `x = (d − d̄) / s` (`s` = desvio de las distancias) y se resuelve el sistema normal 3×3 por
   Cramer; con `n = 3` la parabola interpola exacto.
2. **Anclaje** al borde para no saltar (deuda que no se repite del proyecto previo):
   - `d > d_max`: `f(d) = m_max + (q(d) − q(d_max))`
   - `d < d_min`: `f(d) = m_min + (q(d) − q(d_min))`
   `f` es continua en el borde y conserva la **forma** (curvatura) del ajuste global.
3. **Limite fisico:** si la derivada `q'(d)` cambia de signo antes de `d` (la parabola dio la vuelta
   en su vertice), no se extrapola mas alla del vertice: `SM-CALC-422-004`.
4. **Confianza:** si `d` se aleja del rango mas de `EXTRAPOLATION_WARN_RATIO × (d_max − d_min)`, el
   resultado lleva `lowConfidence: true` y la UI lo avisa.

Uso tipico: sala (18 m) por debajo de la marca mas corta de aire libre, y distancias largas.

🔴 **Lo extrapolado se marca estimado, siempre.** En pantalla: punteado y `≈`. En papel: `≈` y nota
al pie.

## 7. Monotonia (desde 2 marcas)

La fisica fija el sentido: a mas distancia, el arco apunta mas arriba y por lo tanto la mira **baja**.
Entonces el sentido esperado de las lecturas sale de la direccion de la escala:

- `scale.direction = 'down'` (numeros crecen hacia abajo) → las lecturas **crecen** con la
  distancia.
- `scale.direction = 'up'` → las lecturas **decrecen** con la distancia.

En milimetros canonicos (`scaleValueMm = lectura × unitSizeMm`) el sentido esperado es el mismo que
el de las lecturas. Cada par consecutivo `(i, i+1)` ordenado por distancia con
`sign(m_{i+1} − m_i) ≠ sentidoEsperado` (incluido igual a cero) produce un hallazgo
`inconsistent` sobre **ambas** marcas. No se corrige nada: el modelo las honra igual (PCHIP pone
tangente cero en el extremo) y la UI avisa.

[~] **De cerca la fisica se da vuelta (RN-CAL-07, F1-45).** El ojo mira desde `h` por encima de la
flecha. Sin rozamiento, con la mira a `R` del ojo y la flecha a velocidad `v`:

```
m(d) = m₀ + R · (h + g·d² / (2v²)) / d  =  m₀ + R·h / d + R·g·d / (2v²)
```

El primer termino baja con la distancia y el segundo sube: la mira cambia de sentido en
`d₀ = v · √(2h / g)`. Para dos marcas `a < b`:

```
m(b) − m(a) = R · (b − a) · (g / (2v²) − h / (a·b))
```

que tiene el sentido esperado solo si `a·b > d₀²`. En 3000 arcos simulados de 150 a 350 fps, `d₀` llego
a 17 m. Por eso:

- cada marca se compara con la siguiente que cumpla `a·b ≥ DOCTOR_PARALLAX_M²` (400 m²), aunque haya
  otra en el medio: 15 m no se compara con 20 (300) pero si con 30 (450). Desde 20 m es siempre la
  vecina;
- dos lecturas iguales son un hallazgo solo si las distancias difieren en `DOCTOR_TIE_MIN_GAP_M` o mas
  (9 m, para que entren diez yardas = 9,144 m): mas cerca, con un arco rapido el paso de la mira
  alcanza para explicarlo;
- salen en `unjudged`, y la pantalla las nombra, las marcas que no entran al leave-one-out y tienen a
  sus vecinas demasiado cerca. Estar en orden con una marca lejana no alcanza para darla por
  revisada; estar al reves si es un hallazgo. Si no quedo nada que juzgar, el estado es
  `insufficient`, nunca `ok`.

**Lo que se deja de ver a cambio** (con la regla vieja saltaba, pero tambien acusaba marcas buenas):

- un error de pocos mm en la marca mas corta, si esta entre 15 y 20 m: sus vecinas no la juzgan y, por ser
  un extremo, el leave-one-out le tolera 10 mm (18 m con 6 mm de mas no se señala);
- una lectura copiada de la marca de al lado a 5 m, que con un arco lento son 8 mm.

Los arcos simulados (`packages/domain/test/sim.ts`) no reemplazan sets reales: fijan que la regla no
acuse a la fisica, no que tan buena es para encontrar errores.

## 8. Mark Doctor (desde 5 marcas)

### 8.1 Por que leave-one-out

Un residuo contra la parabola ajustada **con** la marca sospechosa subestima el error: la marca mala
tira de la curva hacia si misma y esconde su propio residuo. Por eso cada marca se evalua contra la
tendencia ajustada **sin ella**.

### 8.2 Algoritmo

[~] Entran solo las marcas a `DOCTOR_NEAR_M` (15 m) o mas: ninguna parabola sigue el cambio de sentido
de cerca (§7). `n` y los extremos se cuentan entre ellas.

Para cada marca medida `i`:

1. Ajustar `q₋ᵢ` (parabola de minimos cuadrados) con las otras `n − 1 ≥ 4` marcas.
2. Residuo leave-one-out: `r_i = m_i − q₋ᵢ(d_i)` (mm).

Luego:

3. Umbral por marca, **absoluto** (en mm, no derivado de los datos):
   ~~`τ_i = max(DOCTOR_MIN_ABS_MM, quantumMm) · (i es extremo ? DOCTOR_ENDPOINT_FACTOR : 1)`~~.
   [~] `τ_i = max(base ?? DOCTOR_MIN_ABS_MM, quantumMm) · (i es extremo ? DOCTOR_ENDPOINT_FACTOR : 1)`,
   con `base` la tolerancia del arquero (RN-CAL-06).
   Una escala de dispersion estimada de los propios residuos (MAD) se descarto: con pocas marcas la marca
   mala contamina los residuos de las otras y el umbral sube hasta taparla (ver §8.3).
4. Candidatas: `|r_i| ≥ τ_i`. Se reporta **la peor** (mayor `|r_i| / τ_i`) como `suspect`, con su
   magnitud convertida a la escala de la mira y la sugerencia "volver a tirar esa distancia". Las
   demas candidatas se listan como secundarias.
5. Si hay hallazgos de monotonia, el estado es `inconsistent` (prevalece sobre `suspect`).

```ts
type DoctorReport = {
  status: 'insufficient' | 'ok' | 'suspect' | 'inconsistent';
  level: 'none' | 'monotonicity' | 'full';      // cuanto analisis permitio la cantidad de marcas (§4)
  residuals: { markId: string; residualMm: number; thresholdMm: number }[];
  suspect?: { markId: string; residualMm: number; suggestion: 'reshoot' };
  secondary: string[];               // otros markId sobre el umbral
  monotonicity: { markIds: [string, string] }[];
  unjudged: string[];                // [+] marcas que ningun control pudo mirar, por cercanas (§7)
};
```

### 8.3 Calibracion

Calibrada el 2026-10-31 con dos sets reales del autor (Gold Tip Hunter 400, bueno; Gold Tip Pierce 400,
dudoso), mira de 0 a 10 cm, paso de 1 mm, 5 marcas de 20 a 60 m. Ver `packages/domain/test/fixtures/`.

Lo que se midio (leave-one-out, 5 marcas):

- Con umbral derivado de los datos (`K · σ` robusto) no hay `K` que sirva: con `K ≤ 1` acusa casi todo
  (94 de 402 sets limpios con ruido de ±1 mm, 338 con `K = 0.5`), y con `K ≥ 1.5` no detecta ni un error
  de ±1 unidad (10 mm) inyectado: la marca mala arrastra las otras cuatro y el desvio estimado la tapa.
- Con umbral **absoluto** de 4 mm (extremos ×2.5): ningun falso positivo en los dos sets reales y 2 de 602
  con ruido uniforme de ±1.5 mm; detecta y señala la marca correcta en 12 de 12 errores interiores de ±10 mm
  y en 10 de 12 de ±5 mm; 6 de 12 con ±4 mm; 2 de 12 con ±3 mm.
- [~] Desde F1-45 la monotonia no alcanza a la marca mas corta si esta a menos de 20 m (§7).
- **Los extremos** se predicen extrapolando y con 5 marcas casi no se pueden juzgar por residuo: un error
  grande ahi lo detecta la monotonia (§7), no el residuo.

**Un caso real que el Doctor no puede resolver:** en el set dudoso (Gold Tip Pierce 400) el autor duda de la
marca de 40 m. El Doctor la ubica primera entre las marcas interiores por desvio, pero a solo 1.17 mm de la
tendencia de las otras cuatro, casi lo mismo que la marca de 50 m del set bueno (1.05 mm). Con estos datos
ninguna tolerancia separa una de otra: bajarla lo bastante para señalar la de Pierce señalaria tambien la
buena. Es el limite del metodo con 5 marcas y un error de 1–2 mm, no un fallo de calibracion.

**Limites honestos:** son 2 sets y 5 marcas cada uno. El umbral de 4 mm es fisico (milimetros de la
escala), no relativo: un set muy ruidoso senala varias marcas. Con mas marcas (≥ 8) un desvio estimado de
los datos podria volver a ser util; no hay datos para calibrarlo todavia. Hay que recalibrar cuando haya
mas sets, sobre todo uno con un error evidente.

[+] **Tolerancia del arquero (2026-11-17, RN-CAL-06).** Los 4 mm pasan a ser el **default** de un
parametro: `diagnose()` recibe en sus opciones la tolerancia base (1–10 mm, pasos de 0.5) y, si no llega, usa
`DOCTOR_MIN_ABS_MM`. La regla no cambia: umbral = `max(base, quantum)`, ×`DOCTOR_ENDPOINT_FACTOR` en
los extremos, que no se configura. El caso del set dudoso muestra el costo de bajarla: bajo ~1.2 mm
con 1 mm
se señalan tambien marcas del set bueno (su 60 m, un extremo: 2.75 / 2.5 = 1.1; y la 50 m y
la 20 m como secundarias); la pantalla lo dice. Entre 1.10 y 1.16 mm los dos sets se separarian (el
bueno da ok y la 40 m del dudoso, 1.167, sigue señalada), pero con pasos de 0.5 mm ningun valor
permitido cae ahi: 1.5 mm ya deja ok a los dos. Recalibrar con mas sets cambia solo el
default. Nada de §13 se toca: el Doctor sigue sin modificar ninguna marca.

## 9. Intermedias y consultas

- **Grilla:** `grid(from, to, step)` en la **unidad ~~del arquero~~ [~] de la seccion marcas** (m o yd), recalculada desde el
  origen: `d_k = from + k·step`, `k = 0..⌊(to − from)/step⌋`. Nunca se acumula `d += step`. Cada
  `d_k` se convierte a metros y se evalua.
- **Resultado por fila:** `{ distanceM, scaleValueMm, kind, lowConfidence, outOfScale }`, donde
  `kind = 'measured'` si `distanceM` coincide (a 1 mm) con una marca medida.
- **Consulta libre:** la misma evaluacion para una sola distancia; la UI la muestra como rombo
  resaltado.
- **Fuera de escala:** si `scaleValueMm ∉ [scaleMinMm, scaleMaxMm]`, `outOfScale: true` (RN-CAL-04).
  El valor no se recorta.

## 10. La regla (ruler)

Geometria pura en `packages/domain/src/ruler/`; el SVG lo dibuja la PWA.

- **Enteros:** se trabaja en **quanta de tick** enteros. Para cada unidad, tres niveles de tick
  (menor, medio, mayor) expresados como multiplos enteros del tick menor:

  | Unidad   | Menor     | Medio      | Mayor      |
  | -------- | --------- | ---------- | ---------- |
  | `mm`     | 1 mm      | 5 mm       | 10 mm      |
  | `cm`     | 0.1 cm    | 0.5 cm     | 1 cm       |
  | `in`     | 1/16 in   | 1/4 in     | 1 in       |
  | `click`  | 1 click   | 5 clicks   | 10 clicks  |
  | `custom` | 0.1       | 0.5        | 1          |

- **Posicion:** `y = (v − min)/(max − min) · alto` si `direction = 'down'`; invertido si `'up'`.
- **Guarda de densidad:** si dos ticks de un nivel quedarian a menos de 4 px, ese nivel no se
  dibuja. Una regla ilegible es peor que una con menos marcas.
- **Anti-solape:** etiquetas a menos de su alto se empujan; se conserva la posicion real para la
  linea guia. La etiqueta se mueve; el dato no.
- **Escala fisica:** si la mira tiene `unitSizeMm`, la regla puede dibujarse a escala 1:1 (base de
  MAKER). Sin `unitSizeMm`, solo proporcional.

## 11. Corte por angulo (F3)

`distanciaHorizontal = cos(angulo) × distanciaLineaDeVision` y se evalua `f` en esa distancia.
Aproximacion estandar de la industria, buena entre 20 y 40 yd. El angulo entra por inclinometro
(`DeviceOrientationEvent`, con permiso explicito en iOS) o a mano.

## 12. Semilla balistica (F6)

Integracion **RK4** de la trayectoria con arrastre y busqueda binaria sobre el angulo de
lanzamiento hasta que la altura de impacto converge (con arrastre no hay solucion cerrada). Genera
marcas `seeded` que ceden ante cualquier `measured` del mismo tramo.

## 13. Lo que no se toca

1. `markAt(d_i)` devuelve **exactamente** la marca medida en `d_i`.
2. Entre marcas medidas, el modelo no sobrepasa ni cambia de sentido si los datos no lo hacen.
3. El dominio es puro: sin I/O, sin framework, sin reloj, sin azar.
4. La regla trabaja en enteros y la grilla se recalcula desde el origen.
5. Metros y milimetros adentro; conversiones solo en `convert/`.
6. Lo calculado nunca se presenta como medido.

Cada una tiene su test (unitario + propiedades con `fast-check`). Gate de cobertura: **95%**.
Si un test de estos cambia, cambio el comportamiento del producto: requiere ADR.
