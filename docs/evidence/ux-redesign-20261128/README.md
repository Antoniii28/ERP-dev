# Evidencia visual — Rediseño profesional (2026-11-28)

Todas las capturas se tomaron con Playwright sobre la **demo sintética local** (`npm run dev:demo`, base de datos efímera en memoria, datos ficticios). No contienen datos reales ni credenciales.

| Carpeta | Contenido | Cómo se generó |
|---|---|---|
| `before/` | 16 rutas a 1366×768 y 390×844 **antes** del rediseño (commit `45131c1`) | `npx tsx scripts/ux-capture.ts docs/evidence/ux-redesign-20261128/before` |
| `after/` | Mismas rutas y resoluciones **después** del rediseño | `npx tsx scripts/ux-capture.ts docs/evidence/ux-redesign-20261128/after` |
| `after/flows/` | Estados interactivos: tallas en el POS, carrito, matriz del modelo, curva de tallas, movimiento de existencias, compositor de compra, detalle de venta y búsqueda Ctrl+K | `npx tsx scripts/ux-flows.ts docs/evidence/ux-redesign-20261128/after/flows 1366x768` |
| `android/` | Capturas de la app nativa en el **emulador** Android (no es un dispositivo físico) | `adb exec-out screencap -p` (ver documento de instalación) |
| `pdf/` | Páginas representativas de los cinco tipos de PDF generadas con el código actual | Script de generación descrito en el documento de entrega |

`capture-results.json` registra para cada ruta la altura de la página, si hubo desbordamiento horizontal y los errores de consola. En las capturas posteriores el único error de consola registrado es el 401 esperado del intento de restaurar sesión en la pantalla de inicio de sesión.

Notas:
- En `before/`, `/sales` redirigía al inicio porque la ruta no existía; `/insights` existía como pantalla propia.
- En `after/`, `/pos` sin sucursal elegida muestra el selector de sucursal de un toque; el estado con productos está en `after/flows/`.
