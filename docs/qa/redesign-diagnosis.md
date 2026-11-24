# Diagnóstico UX/UI y alcance del rediseño
Fecha: 2026-11-24. Baseline: bdca082. Rama: feature/shoe-store-stabilization. APK originales preservados; sin cambios previos de código sin guardar.

## Método y límites
Se leyó contexto maestro, README, scripts, informes de entrega y pruebas. Se siguieron rutas React/Expo, controles de formularios, consumo de API, permisos y exportación PDF. La demo anterior estaba apagada: se inició un replica set nuevo exclusivamente sintético en loopback. La matriz distingue inspección de código, regresiones automatizadas y validación física pendiente. No equivale a una prueba manual exhaustiva de cada combinación de campos.

## Inventario y clasificación
| Superficie | Clasificación | Evidencia / decisión |
|---|---|---|
| Login, recuperación, reset Web | Funcional y necesario; correo externo pendiente | AuthContext y pantallas auth; regresiones de sesión/reset. Se conserva seguridad, respuestas genéricas y revocación. No se afirma entrega de correo. |
| Dashboard | Funcional, difícil de usar | DashboardPage y dashboard/summary. Tarjetas sin tareas frecuentes; se priorizan acciones, alertas y flujo real, sin tendencias inventadas. |
| Menú Web | Funcional, redundante | Sidebar, AppShell; rutas antiguas mezclan dominios. Se agrupa por tarea, búsqueda, etiquetas explícitas, teclado/Escape/foco e inert móvil. |
| /pos | Funcional, difícil de usar | TradeDeskPage; catálogo largo antes del carrito. Se muestran juntos en escritorio y en secuencia responsive. Se conserva backend y claves de operación. |
| /catalog | Funcional y necesario; formulario extenso | CatalogPage y API catalog. Edición/alta al final genera ruido; disclosure para tareas de mantenimiento. SKU y variantes no cambian de modelo. |
| /stock | Funcional y necesario | StockPage, ajustes/transferencias y ledger. Se conserva motivo, responsable, saldo esperado, permisos y tablas desplazables. |
| /purchase-orders | Funcional y necesario | PurchaseOrdersPage y compra parcial atómica. Se conservan recepción y cierre del pendiente; estados traducidos. |
| /operations | Funcional, redundante y de compatibilidad | CoreOperationsPage también contiene productos/inventario heredados. Nuevas vistas /customers y /suppliers reutilizan su lógica con permisos y búsqueda. Ruta anterior permanece. |
| /commercial | Funcional, redundante y de compatibilidad | CommercialPage conserva ventas/compras heredadas y finanzas. /finance enfoca solo finanzas; ruta anterior permanece y no pierde formularios. |
| /purchases | Acceso nuevo a función existente | Reutiliza TradeDeskPage en compra inicial; sin nuevo contrato comercial. |
| /crm | Funcional y necesario para seguimiento | CrmPage e interactions. Se mantiene separado de directorio de clientes; no se elimina por solapamiento aparente. |
| /reports | Funcional, incompleto para documentos extensos | ReportsPage, reportService e insightsController. PDF anterior de una página corta a siete ventas/compras; se reemplaza renderer, no generación ni permiso. |
| /insights | Funcional, útil para alertas | InsightsPage usa recomendaciones API; se conserva como Alertas y análisis. |
| /users, /roles | Funcional y necesario | Aprovisionamiento, permisos y empresa explícitos, controles API probados. Se conserva asignación segura y desactivación. |
| /organizations | Funcional y necesario | Empresas/sucursales, tenant scope y desactivación. No se retiran ni simplifican reglas de autorización. |
| Android login/sesiones | Funcional por pruebas de cliente, físico no verificado | api.ts/sessionStore, regresiones. No se altera contrato de autenticación. |
| Android catálogo/stock | Consultas necesarias | CatalogStockModule, API compartida y permisos. Se conserva carga, errores, sucursal, búsqueda y paginación. |
| Android ventas/compras/contactos | Consultas existentes, navegación difícil | index.tsx: lista plana de chips. Tarjetas agrupadas por tarea con descripciones; no se presenta como POS/escrituras nativas. |
| Android productos/inventario previos | Compatibilidad necesaria | Se mantienen en grupo Compatibilidad, sin sustitución de registros. |
| Validación física Android | BLOCKED | adb devices -l no lista dispositivos en esta sesión. Un build no acredita aceptación física. |

No se identificó una función que pudiera retirarse con evidencia suficiente de inutilidad. Ninguna función ni dependencia fue eliminada por razones estéticas. Las rutas de compatibilidad conservan consumidores Web/móvil y pruebas.

## Riesgos encontrados durante implementación
- Regla de gráfica anidada produjo overflow en reportes a390px; se acotó al hijo directo y a columnas minmax.
- Primer lint señaló un import móvil sin uso; se corrigió.
- Primera ejecución de tipos detectó una firma incorrecta del parser de prueba Supertest; se ajustó al tipo Response de Superagent, sin cambiar aserciones.
- Traducción de estados del POS se extendió a órdenes y sus pruebas: Parcial/Cancelada en UI, tokens internos intactos.
- Timeouts bajo carga del host se registran como fallos; no se aumentan automáticamente límites de casos ni se desactivan pruebas.

## Evidencia
118 pruebas unitarias/integración PASS en primera suite actual, incluidos dos casos nuevos de PDF y dos de menú móvil. E2E, renders y builds de entrega deben verificarse en el gate final. Capturas de antes del 17/11 son HISTÓRICAS y no se presentan como capturadas el24/11. Las capturas actuales se generan en la demo nueva.
