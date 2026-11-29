# JAFORA ERP — Rediseño profesional de producto (Web y Android)

Fecha: 2026-11-28. Rama: `feature/professional-ux-redesign` (base `45131c1`). Sin cambios en `main` ni en la rama anterior. APK originales sin seguimiento y sin modificar.

Documentos relacionados: [bitácora](ux-redesign-progress.md) · [benchmarking](../research/benchmarking-ux-2026-11.md) · [evidencias](../evidence/ux-redesign-20261128/README.md) · [instalación Android](android-redesign-install.md).

## 1. Qué cambió (resumen ejecutivo)

El rediseño anterior reorganizó componentes sobre la misma estructura visual. Este rediseño reconstruye el **sistema de diseño, el shell, la navegación y las pantallas principales**:

| Antes (comprobado en capturas `before/`) | Ahora |
|---|---|
| Menú oscuro con 17 entradas, iconos de texto (⌂ ▣ #) y "Herramientas anteriores" | Menú claro y colapsable en 5 grupos por tarea, iconos SVG propios, búsqueda global **Ctrl+K** con acciones, barra inferior en teléfono |
| Empresa y sucursal se elegían en cada pantalla | Contexto **empresa · sucursal** fijo en la barra superior, recordado por usuario |
| Dashboard: saludo grande, 4 accesos y 4 tarjetas gigantes; sin filtros; cifras acumuladas | KPI compactos con comparación contra el periodo anterior, filtros **Hoy/7 días/30 días/Este mes** y sucursal, ventas por día con tooltip, panel **Necesita atención** con acciones, modelos más vendidos, flujo de caja (no utilidad) y últimas ventas |
| POS vacío hasta elegir Tipo/Empresa/Sucursal; tabla plana de SKU; carrito debajo | Venta lista al entrar: búsqueda única (modelo, marca, SKU o código; código exacto agrega directo), mosaicos por modelo, **color + cuadrícula de tallas con existencia**, disponibilidad en otras sucursales, carrito fijo con cantidades, cliente, forma de pago y comprobante |
| `/sales` no existía (redirigía al inicio) | Historial de ventas con filtros, totales y panel de detalle con devolución y cancelación |
| Catálogo de tarjetas con "Sin fotografía" (1874 px de alto con 3 modelos) | Lista densa con pares y alertas por modelo + ficha con **matriz talla × color** por sucursal, variantes y asistente de **curva de tallas** |
| Compras repartidas entre POS y "Órdenes y recepciones" | Un módulo: órdenes por recibir (avance y recepción parcial, "Recibir todo"), compras recibidas y compositor de compra |
| Reportes: botones y tablas sin jerarquía (2389 px) | Centro de reportes: tipo, periodo y sucursal; contenido en pantalla equivalente al PDF; avisos de límite; vista previa |
| App Android: tema oscuro, lista de chips, solo consultas, textos técnicos | Tema claro coherente, pestañas inferiores, **venta rápida por talla**, consulta de tallas por sucursal, ventas, reportes, cuenta y aviso de conexión |

## 2. Sistema de diseño implementado

Archivo de tokens: `apps/web/src/theme/tokens.css`; componentes: `apps/web/src/styles.css`; primitivas React: `apps/web/src/components/ui/`.

- **Paleta**: tinta `#0F1D33` (marca), acción `#0B6F78` (contraste AA sobre blanco), neutros fríos, semánticos con fondo suave (éxito, aviso, peligro, información). Gráficas validadas con el validador de paleta (luminosidad, croma, daltonismo, contraste): `#00909A`, `#D0541A`, `#3B6FE0`.
- **Tipografía** 14 px base con escala 11–28; números tabulares en importes.
- **Espaciado** 4/8/12/16/20/24/32; radios 6/8/12; sombras mínimas.
- **Densidad**: controles de 36 px con puntero fino y **44 px en pantallas táctiles** (`pointer: coarse`); filas de tabla 40/48 px.
- **Componentes**: botones por prioridad (primario, secundario, fantasma, peligro), controles segmentados, pestañas, insignias con punto (estado no depende solo del color), alertas, estados vacíos y de carga (esqueletos), panel lateral (drawer), diálogo, avisos (toasts), tabla con encabezado fijo, paginador, KPI, lista, matriz de tallas, cuadrícula de tallas, paleta de comandos.
- **Iconografía**: un solo set SVG propio de trazo 24×24 (`Icon.tsx`).
- **Accesibilidad**: foco visible, enlace "Saltar al contenido", `aria-current` en navegación, diálogos con Escape y retorno de foco, ayudas con `aria-describedby`, marcas de obligatorio ocultas a lectores (el campo usa `required`), `prefers-reduced-motion`, tabla alternativa en gráficas.
- **Pantallas secundarias** (usuarios, roles, empresas y rutas de compatibilidad) heredan el sistema mediante `theme/compat.css`.

## 3. Arquitectura de información

```
OPERACIÓN       Inicio · Vender · Ventas
INVENTARIO      Calzado · Existencias
ABASTECIMIENTO  Compras (órdenes y recepciones) · Proveedores
GESTIÓN         Clientes (directorio y seguimiento) · Finanzas · Reportes
ADMINISTRACIÓN  Empresa y sucursales · Usuarios · Roles y permisos
```
Cada entrada se muestra solo con su permiso (el vendedor no ve Compras, Finanzas, Usuarios ni Roles; comprobado por E2E). La autorización real sigue en el servidor.

### Elementos retirados o unificados (con dependencias comprobadas)
| Elemento | Decisión | Motivo / comprobación |
|---|---|---|
| `TradeDeskPage` (POS + compras en una pantalla) | Retirado | Reemplazado por `PosPage` (venta) y `PurchasesPage` (compras). Solo lo importaba `App.tsx`. Mismos endpoints e idempotencia. |
| `PurchaseOrdersPage` | Unificado en Compras | `/purchase-orders` se conserva como pestaña. Mismos endpoints de recepción y cierre. |
| `InsightsPage` (`/insights`) | Unificado en Inicio | Sus reglas (stock bajo, flujo negativo, seguimientos abiertos) se muestran en «Necesita atención». `/insights` redirige al Inicio; el endpoint `/insights/recommendations` se conserva. |
| `WorkspaceFeedback`, `AppHeader`, `PageHeader`, `PageContainer`, `workspace.css` | Retirados | Sustituidos por primitivas `ui/` y el nuevo shell; sin otros consumidores. |
| `CoreOperationsPage` y `CommercialPage` | **Conservados** como compatibilidad | Contienen altas de productos sin variantes y registro comercial anterior con pruebas E2E. Accesibles desde el menú de cuenta, fuera del menú principal. |
| Android `ModuleMenu` y `CatalogStockModule` | Retirados | Reemplazados por pantallas por pestañas; mismos endpoints. |

### API (solo cambios aditivos, sin cambios de modelos)
- `GET /dashboard/overview` (reports.read): mismo alcance y reglas que el reporte, más tendencia diaria, periodo anterior, órdenes abiertas y seguimientos abiertos.
- `GET /stock/availability` (inventario, venta, compra o catálogo): existencias de un modelo por talla, color y sucursal, sin costos.
- `GET /stock/balances`: campos adicionales de variante (marca, modelo, talla, color, imagen) y búsqueda por marca y categoría.

## 4. Benchmarking → decisiones
Fuentes, accesibilidad y limitaciones en el [documento de benchmarking](../research/benchmarking-ux-2026-11.md) (las 6 URLs de reseñas sugeridas respondieron HTTP 403 y Reddit está bloqueado; no se usó su contenido).

| Decisión | Implementación | Estado |
|---|---|---|
| D-01 Menú por tarea | Grupos por tarea, nombres simples, Ctrl+K | Implementado |
| D-02 «Qué requiere atención» | Panel con acciones directas | Implementado |
| D-03 Búsqueda única y escaneo | POS: código o SKU exacto agrega directo | Implementado |
| D-04/D-05 Modelo → tallas con stock y otras sucursales | Cuadrícula de tallas y matriz por sucursal | Implementado (Web y Android) |
| D-06/D-07 Carrito editable y acciones protegidas | Cantidades ±, descuento global, vaciar, confirmaciones en cancelaciones | Implementado (sin descuento por línea: el contrato de venta solo admite descuento global) |
| D-08 Turno de caja | **No implementado**: requiere modelo nuevo y autorización | Fuera de alcance |
| D-09 Corrección trazable | Devolución y cancelación con motivo y documento original | Ya existía; nueva interfaz |
| D-10 Matriz talla × color | Ficha de modelo | Implementado |
| D-11 Curva de tallas | Asistente que crea variantes con el endpoint existente; sin cambios de modelo ni de reglas de SKU | Implementado |
| D-12 Edición masiva en matriz | No implementado (requiere endpoint por lotes) | Pendiente |
| D-13 Traspasos con estado | La transferencia existente es inmediata; no se agregaron estados | Pendiente (cambio de modelo) |
| D-14/D-15 Compras en matriz y recepción | «Recibir todo», recepción parcial y pendiente visible; captura de compra por búsqueda, no en matriz | Parcial |
| D-16 Estándar de tablas y filtros | Encabezado fijo, filtros en una fila, paginador, estados | Implementado |
| D-17 Reportes de plantilla | Cinco tipos con vista en pantalla y PDF | Implementado |
| D-18 Dos densidades | Puntero fino 36 px; táctil 44 px | Implementado |
| D-19 Android para tareas de piso | Venta rápida, consulta de tallas, ventas | Implementado; sin cola offline de escrituras (requiere autorización) |
| D-20 Permisos visibles | Navegación por permisos, pantalla «Sin acceso», cuenta con permisos en Android | Implementado |

## 5. Evaluación de usabilidad (heurística y automatizada)
No se realizaron pruebas con usuarios reales. Las cifras provienen de capturas automatizadas de la misma demo sintética (`before/` y `after/capture-results.json`) y de recorridos Playwright.

| Escenario | Antes | Después |
|---|---|---|
| Vender un par (POS) | Elegir tipo, empresa y sucursal → buscar en tabla de SKU → «Agregar» → bajar al carrito → cobrar. Sin talla ni color visibles por separado. | Sucursal recordada → tocar modelo → tocar talla (existencia visible) → Cobrar. Carrito siempre visible. 3 acciones. |
| ¿Tenemos el modelo en talla 26 y en qué sucursal? | Catálogo (variantes) + Inventario por sucursal, una sucursal a la vez | Calzado → modelo: matriz talla × color por sucursal en una vista (Web y Android) |
| Identificar stock bajo | Inicio → lista sin acción → Inventario → elegir empresa y sucursal | Inicio → «Necesita atención» → «Ver existencias» abre el filtro «Por reponer» |
| Ventas por sucursal | Reportes → filtros → aplicar | Inicio (tabla por sucursal) o Reportes; filtro de sucursal global |
| Recibir mercancía | POS → tipo Compra → modalidad → tabla; recepción de órdenes en otra pantalla | Compras → «Recibir» en la orden → «Recibir todo lo pendiente» → confirmar |
| Generar PDF | Reportes: elegir tipo en lista → aplicar → exportar | Igual número de pasos, con contenido equivalente en pantalla y vista previa |
| Altura de página a 1366×768 | Catálogo 1874 px; Reportes 2389 px; POS sin contenido | Catálogo 859 px; Reportes 1393 px; POS completo en 768 px (sin desplazamiento) |

Las páginas de Existencias y Finanzas son más altas que antes porque ahora muestran las tablas completas desde el primer momento (antes no mostraban nada hasta elegir empresa y sucursal).

## 6. Android
- Arquitectura: Expo 58 / RN 0.88 sin nuevas dependencias nativas. Las pantallas están en `apps/mobile/src/screens`, el kit visual en `src/ui/kit.tsx` y el contexto de empresa y sucursal en `src/ui/workspace.tsx`.
- Funciones: inicio de sesión, restauración y cierre de sesión (contrato existente), Inicio con KPI y alertas, **Vender** (escritura con `apiPost`, clave de idempotencia y mismas reglas del servidor), Calzado (tallas por sucursal), Ventas, Compras, Clientes (tocar para llamar), Proveedores, Reportes (totales) y Mi cuenta (prueba de conexión y permisos).
- No incluye: devoluciones o cancelaciones (solo en Web), descarga del PDF ni operación sin conexión.
- Compilación release autónoma: ver [instalación](android-redesign-install.md).

## 7. Matriz de aceptación
Ver sección 9.

## 8. EDT/WBS, hitos y riesgos
| WBS | Módulo | Entregables |
|---|---|---|
| 1 | Experiencia e identidad | Benchmarking, tokens, componentes, iconos, shell, navegación, Ctrl+K |
| 2 | Operación comercial | Inicio, Vender, Ventas, Calzado, Existencias, Compras, Clientes/Proveedores |
| 3 | Control y reportes | Finanzas, centro de reportes, mejoras PDF |
| 4 | Android | App por pestañas, venta rápida, APK release autónomo |
| 5 | Calidad y entrega | E2E actualizadas, capturas antes/después, documentación |

| Hito | Criterio | Estado |
|---|---|---|
| H-01 | Diagnóstico, capturas «antes» y benchmarking | PASS (`b1cf6ec`, `docs/research`) |
| H-02 | Sistema de diseño, shell, Inicio, POS y Ventas | PASS (`b1cf6ec`) |
| H-03 | Calzado, Existencias, Compras, Contactos, Finanzas, Reportes | PASS (`b983685`, `bdca54d`) |
| H-04 | Android rediseñado y APK release | PARCIAL: APK release autónomo PASS y abre en emulador; uso con datos y prueba física BLOCKED (sección 9) |
| H-05 | Puerta técnica y documentación | PASS (sección 9) |

| Riesgo | Mitigación |
|---|---|
| Fechas por día en UTC (Inicio y Reportes) | Misma base que el PDF; se indica en pantalla. Ajustar a zona horaria local requiere cambiar el contrato de reportes. |
| La consulta de existencias carga hasta 1000 variantes por sucursal en el cliente | Suficiente para una zapatería pequeña; para catálogos mayores, agregar filtros en el servidor. |
| APK firmado con la clave de depuración del proyecto | Apto para demostración, no para tienda. La firma de producción requiere una clave privada del propietario. |
| HTTP sin cifrar hacia loopback en el APK | Limitado a 127.0.0.1/localhost mediante `adb reverse`; producción requiere HTTPS. |
| Pantallas de compatibilidad con diseño heredado | Estilizadas por `compat.css`; fuera del menú principal. |

## 9. Puerta final (2026-11-28, ejecutada en secuencia por memoria limitada: 0,7–1,2 GB libres de 7,8 GB)

| Verificación | Comando | Resultado |
|---|---|---|
| Typecheck completo (raíz, E2E, móvil, workspaces) | `npm run typecheck` | PASS |
| Lint | `npm run lint` | PASS |
| Build Web | `npm run build` | PASS (53 módulos; JS 485 kB / 136 kB gzip; CSS 41 kB) |
| Unitarias e integración | `npm test` | PASS 118/118 (12 archivos; incluye RBAC, aislamiento entre empresas, transacciones, inventario y PDF) |
| E2E escritorio + móvil web | `npm run test:e2e` | PASS 30/30 (15 + 15) |
| Accesibilidad básica automatizada (15 rutas, 390 px táctil) | `npx tsx scripts/ux-a11y.ts` | PASS tras corregir 1 selector sin etiqueta; 0 controles sin nombre, 0 imágenes sin `alt`, 0 objetivos < 24 px |
| Capturas finales 1366/390 y recorridos interactivos | `scripts/ux-capture.ts`, `scripts/ux-flows.ts` | PASS: sin desbordamiento horizontal ni errores de consola (salvo el 401 esperado del intento de restaurar sesión) |
| PDF de 5 tipos renderizados y revisados | Script descrito en evidencias | PASS (`docs/evidence/.../pdf/`) |
| APK release autónomo | `npm run mobile:build:release` | PASS: BUILD SUCCESSFUL; arm64-v8a + x86_64; SHA-256 en `.qa-android/release/latest.json` |
| APK abre sin Metro (emulador API 36) | `adb install` + captura | PASS tras corregir el defecto de rutas en el bundle release |
| Login y pestañas con datos en Android | `adb reverse` | **BLOCKED** (túnel sin datos en este equipo; detalle en el documento de instalación) |
| Teléfono físico | — | **BLOCKED** (sin dispositivo) |
| Prueba con usuarios reales | — | NO REALIZADA (solo evaluación heurística y automatizada) |

### Matriz de aceptación
| ID | Criterio | Estado |
|---|---|---|
| AC-01 | Rama autorizada, sin push ni despliegue; APK originales intactos | PASS |
| AC-02 | Navegación y accesos según permisos (vendedor sin módulos administrativos) | PASS (E2E) |
| AC-03 | Cambio visual perceptible y sistema de diseño coherente | PASS (capturas antes/después; CSS sin reglas huérfanas ni tokens sin definir) |
| AC-04 | Inicio con filtros y alertas accionables, sin indicadores inventados | PASS |
| AC-05 | POS por modelo, color y talla con existencias; venta persistida | PASS (E2E y recorridos) |
| AC-06 | Calzado e inventario responden talla, color, pares y sucursal en una vista | PASS |
| AC-07 | Compras: orden, recepción parcial y cierre del pendiente | PASS (E2E) |
| AC-08 | Reportes en pantalla y 5 PDF; permisos y aislamiento | PASS (E2E e integración) |
| AC-09 | Responsive 1920–360 px sin desbordamiento | PASS (capturas 1920, 1440*, 1366, 1024, 768, 390, 360) |
| AC-10 | Accesibilidad: nombres, etiquetas, foco, táctil 44 px, movimiento reducido | PASS (verificación automatizada básica; no equivale a una auditoría WCAG completa) |
| AC-11 | APK release autónomo | PASS |
| AC-12 | Android validado con datos en un dispositivo | BLOCKED |

\*1440 px queda cubierto entre las capturas de 1366 y 1920; no se archivó por separado.

### Correcciones de esta etapa
- Sistema de diseño: se eliminaron reglas CSS huérfanas (disclosure, timeline, utilidades `span-*`, estado `is-expanded` nunca activado) y una regla contradictoria de cuadrícula en teléfono; se comprobó que todos los tokens usados están definidos.
- Revisión como zapatería: barra flotante del carrito oculta mientras el carrito está a la vista; mosaicos de modelo en una columna en teléfono; impresión del POS limitada al comprobante; Inicio sin huecos (modelos más vendidos bajo la gráfica) y enlace a la lista completa de reposición.
- Android: el release no contenía las rutas de Expo Router (pantalla «Unmatched Route») → el script copia `src` real; el logotipo mostraba un recuadro de foco → no enfocable.
- Demo: la API también escucha en `::1` (loopback IPv6) para el túnel USB, sin exponerse a la red.

### Bloqueos que requieren tu intervención
1. **Teléfono Android físico** conectado por USB para la lista de aceptación de `android-redesign-install.md`.
2. **Firma de producción** del APK (clave privada propia) si se distribuirá fuera de la demostración.
3. Para usar la app sin cable: un backend publicado con **HTTPS** (requiere tu autorización; no se publicó nada).
