# ADR-014 — Sin señal: copia en el telefono y cola de lo no enviado

- **Estado:** Aceptada
- **Fecha:** 2026-12-23
- **Decide:** autor
- **Relacionadas:** ADR-000, ADR-003 (reemplaza su punto 3), ADR-006, spec RF-X-09, RF-X-10, TECNICO §8

## Contexto

La app se usa en el campo, donde la señal falta o existe sin datos. Hoy, sin señal, reabrirla da error
y una marca guardada parece guardada y se pierde al cerrar. El cache de lecturas del service worker
que decia ADR-003 nunca se hizo, y no alcanza: no sabe de quien son los datos ni cubre la escritura.

## Decision

1. **Dos almacenes separados en el telefono.** La **copia** es lo ultimo que dijo el servidor (el cache
   de Query, en IndexedDB). La **cola** es lo que hizo el arquero y el servidor no confirmo.
2. **Se juntan al leer.** La pantalla aplica la cola sobre la copia. La copia nunca se toca con algo no
   confirmado, asi que actualizar los datos no puede borrar una marca pendiente.
3. **La copia:** una entrada por arquero, 30 dias desde el ultimo uso, con `CACHE_VERSION` propia. Guarda
   sesion, perfil, setups, marcas, arcos, miras y flechas. Es solo lo que el arquero ya abrio con señal.
4. **La cola cubre marcas y deriva.** Toda escritura de marcas pasa por ella, con o sin señal: un solo
   camino. Equipo y setups siguen necesitando señal.
5. **Se funde antes de enviar**, salvo que la operacion ya se haya intentado: el servidor podria tenerla, y
   repetir su `Idempotency-Key` con otro cuerpo es un error.
6. **Conflictos.** Ante un 412 se compara campo por campo con lo que el arquero veia al editar:
   - el servidor ya tiene lo enviado → aplicada;
   - los campos que cambia la operacion siguen igual → se reenvia con la version nueva;
   - alguno cambio → **pregunta**. Nunca gana el ultimo en silencio (ADR-006).
7. **Privacidad.** Cerrar sesion borra copia y cola, y avisa a las otras pestañas. Si entra otro arquero, la
   copia del anterior se borra de memoria y del telefono. Sus marcas sin enviar quedan ocultas hasta
   que vuelva: borrarlas seria perderlas sin preguntar. No se muestran ni se envian por nadie mas.
8. Un error de red no cierra la sesion. Solo la cierra una respuesta del servidor que diga que no hay.

## Alternativas consideradas

| Alternativa | A favor | En contra | Por que no |
| ----------- | ------- | --------- | ---------- |
| Cache HTTP en el service worker | Poco codigo | No sabe de quien son los datos | No resuelve la sesion ni la escritura |
| Persistir las mutaciones pausadas de TanStack | Ya esta en el stack | Solo pausa con `navigator.onLine` en `false` | Con señal sin datos falla y se pierde |
| Escribir lo pendiente en la copia (optimista, como hoy) | Una sola lista | Cualquier actualizacion lo pisa | La marca desapareceria de la pantalla |
| Sincronizacion con CRDT | Une cambios solo | Peso y complejidad | Son pocas marcas y un solo dueño |

## Consecuencias

- Positivas: abre y guarda siempre; el estado de cada marca se puede mostrar; el wire no cambia.
- Negativas / costos: mas codigo propio; los datos del arquero quedan en el telefono mientras tenga la sesion
  abierta, y tambien si vence sin que la cierre.
- Riesgos: iOS puede borrar los datos de un sitio no instalado si no se usa por unos dias. Se pide
  almacenamiento persistente y se recomienda instalar.

## Como se hace cumplir

Tests: `signedOut()` no deja ninguna clave; dos arqueros en un telefono no se ven; propiedad con
`fast-check` de que fundir no cambia el resultado; E2E sin señal en la CI sobre el build de produccion.
