# JAFORA ERP — implementación para zapatería

Fecha de inicio: 2026-11-16.

## Autorización y baseline

El responsable autorizó correcciones y desarrollo integral en fases, con pruebas aisladas y commits incrementales. No se autorizaron cambios de datos reales ni despliegue productivo.
Se revisaron los 13 commits remotos y se creó `feature/shoe-store-stabilization` desde `dcb9ca73e277f0eede6bd10e5714de62e5d2e25d`. La rama local baseline original y main no fueron modificadas. Se preservaron ambos APK sin seguimiento.

## Fase 1 — en curso

Implementado:

- Asignación explícita de empresa desde plataforma y herencia de empresa en administración tenant.
- Roles empresariales sin herencia del administrador global; delegación limitada por permisos del actor.
- Rechazo de cuentas globales no administradoras y de empresas inactivas.
- Roles inactivos excluidos de los permisos efectivos.
- JWT con identificador aleatorio, versión de sesión, emisor, audiencia y validación estricta.
- Rotación refresh por comparación y actualización atómica; revocación por logout/cambio de contraseña.
- Reset de contraseña con consumo atómico y revocación de sesiones.
- Protección de origen en endpoints de autenticación y secreto de bootstrap en producción.
- Auditoría de compras, ventas, finanzas manuales y ajuste de inventario dentro de su transacción.
- Catálogos mínimos de operación para no exigir permisos administrativos a vendedores.
- Formularios de usuarios con empresa explícita y múltiples roles, y de roles con alcance empresarial.
- Typecheck móvil incorporado al gate raíz; corrección de estilos inexistentes detectados por él.
- Secretos aleatorios en desarrollo cuando no se configuran; no se imprimen enlaces de recuperación.
- MongoDB efímero de desarrollo usa replica set para soportar transacciones.

## Evidencia ejecutada

- Suite inicial tras primeros cambios: 38/38 pruebas, 5 archivos, PASS.
- Se añadieron regresiones posteriores de auditoría, origen, revocación administrativa y stock 10→30→25: pendientes de la siguiente ejecución.
- Typecheck detectó dos estilos móviles inexistentes que el gate antiguo omitía; fueron implementados y su revalidación está en curso.
- Actualización controlada de dependencias en curso; no se ejecutó audit fix.

## Compatibilidad y pendientes

Los JWT anteriores carecen de la nueva versión y deben rechazarse: será necesario volver a iniciar sesión al desplegar. No hay migración automática de usuarios globales heredados; requieren asignación administrativa explícita y roles apropiados.
La entrega real de correo y los binarios Android necesitan validación externa.
No se considera terminada la fase hasta repetir tipos, lint, pruebas, build y auditoría de dependencias.

## Checkpoint de seguridad
- PASS: 45/45 pruebas unitarias e integración, cinco archivos.
- PASS: 6/6 E2E de escritorio y móvil Web, con API y MongoDB efímeros.
- PASS: build Web Vite 8.3.8 y typecheck con móvil incluido en la última ejecución.
- PASS: lint sin errores ni advertencias en la última ejecución.
- La actualización de Expo 57 a 58 está en curso para retirar tres vulnerabilidades altas transitivas; la Fase 1 permanece abierta hasta su revalidación.

## Cierre de Fase 1 — gate local
- Commit de controles críticos: 5efa2c6.
- PASS npm ci completo: 961 paquetes instalados, lockfile reproducible.
- PASS typecheck raíz, API, Web y móvil.
- PASS lint, sin errores ni advertencias.
- PASS 45 pruebas Vitest en cinco archivos.
- PASS 8 E2E (escritorio y móvil Web), incluyendo venta persistida, aprovisionamiento de usuarios, refresh entre pestañas y logout.
- PASS build Web Vite 8.3.8.
- PASS bundle Android Expo SDK 58 / RN 0.88.1, 1295 módulos.
- Dependencias: cero críticas/altas; tres moderadas de Expo/fingerprint/minimatch quedan como P2 documentado.
- NO VERIFICADO: instalación en dispositivo Android, entrega real de correo y ejecución de CI en GitHub.
- No se modificaron datos reales, main ni los APK. La siguiente fase es catálogo/variantes según el diseño documentado.

## Cierre de Fase 2 — catálogo de calzado
Implementado:
- Product.kind inmutable (legacy/style); no se convierten registros existentes.
- Modelos con marca, modelo, categoría y fotografías por URL HTTP/HTTPS.
- Variantes con SKU, talla/sistema MX/EU/US/UK/CM, color, barcode opcional, precios/costo, mínimo y estado.
- Índices por empresa y reservas de SKU entre productos heredados y variantes; identificadores históricos no se reasignan.
- API GET/POST/PATCH con RBAC, tenant scope, transacciones/auditoría, filtros literales escapados y paginación acotada.
- Pantalla Web funcional /catalog, edición y desactivación, filtros por empresa/estado/marca/categoría y búsqueda; UI responsive y tabla desplazable.
- Contratos de catálogo en packages/types; proyectos de tipos separados para E2E (DOM) y servidor.
- Los modelos padre se excluyen de ventas/stock heredados y de alertas de stock que no les corresponden.
- Arranque API espera índices únicos; fixtures aislados esperan las mismas restricciones.

Evidencia:
- PASS 61/61 pruebas Vitest, seis archivos, incluyendo 16 casos de catálogo.
- PASS 10/10 E2E escritorio/móvil Web: crear modelo, crear variante, recargar/persistir y desactivar.
- PASS typecheck raíz/API/Web/móvil/E2E, lint sin errores/advertencias y build Web.
- Capturas desktop/móvil inspeccionadas; no hay desbordamiento horizontal del documento en el caso E2E.
- La primera ejecución de catálogo falló por timeout de arranque y otra por timeout de teardown de MongoDB, antes del gate exitoso. Se ajustó exclusivamente el presupuesto de infraestructura (hooks 60 s y dos workers), sin omitir casos ni debilitar aserciones.

Alcance pendiente:
El catálogo no crea existencias por sí solo. Inventario por variante, transferencias, carrito multirrenglón, recepción y devoluciones se implementarán en Fase 3.
Fotografías se registran por URL; no hay servicio de subida de archivos ni asignación de códigos GS1.
No se han modificado datos reales ni generado/subido nuevos APK.

## Fase 3A — inventario y comercio transaccional
Implementado:
- VariantStock separado del inventario heredado; ledger de movimientos con responsable, motivo, antes/delta/después y referencia.
- GET /stock/balances y /stock/movements; POST /stock/adjustments y /stock/transfers con RBAC independiente inventory.transfer.
- Ajustes absolutos nuevos requieren saldo esperado; reintentos tienen clave empresa/actor/operación y payload inmutable. El endpoint heredado conserva su contrato y añade ledger.
- Ventas/compras con hasta 100 líneas de productos heredados o variantes; snapshots de SKU/talla/color, descuentos de venta y método de pago.
- POST /sales/:id/cancel, /sales/:id/returns y /purchases/:id/cancel: compensaciones atómicas de stock/finanzas/auditoría. No se borran documentos ni se procesan cargos/reembolsos bancarios.
- Prorrateo exacto en centavos para devoluciones parciales; no se devuelve más que lo vendido. Cancelar compra recibida exige stock disponible.
- Pantallas Web /stock y /pos con búsqueda, permisos, carrito, comprobantes administrativos, historial y acciones de reversión. Se conserva /commercial por compatibilidad.
- Resumen ejecutivo descuenta devoluciones del total de ventas; las canceladas se excluyen del total comercial y las compensaciones permanecen en el flujo financiero.

Validación ejecutada:
- PASS 79/79 pruebas Vitest (7 archivos); 18 casos nuevos en stock.test.ts, incluidas concurrencia, rollback, tenant scope, RBAC, idempotencia y comercio mixto.
- PASS 16/16 E2E escritorio/móvil Web; prueba de recarga para ajustes/cancelaciones y comprobante del carrito.
- PASS typecheck raíz/API/Web/móvil/E2E, lint y build Web.
- Se detectó y corrigió desbordamiento móvil que bloqueaba el botón de cobro; el primer intento E2E tuvo 2 fallos móviles y la regresión posterior completa aprobó.
- No se accedió a MongoDB real ni se tocaron los APK.

Pendiente dentro de Fase 3: órdenes con recepción parcial. Fase 4 ampliará dashboard/reportes de variantes y sucursales. La exportación Android más reciente sigue siendo la de Fase 1; no se presenta como prueba de estas pantallas Web.

## Cierre de Fase 3 — órdenes y recepciones
- PurchaseOrder guarda líneas, costos acordados, cantidades recibidas y estado ordered/partial/received/cancelled sin modificar stock ni finanzas al crear.
- Recepciones parciales POST /purchase-orders/:id/receive generan Purchase enlazada, ledger, existencias, egreso y auditoría juntos. Se rechaza sobre-recepción incluso concurrente.
- Cancelar el pendiente conserva entregas anteriores; cancelar una compra recibida actualiza los contadores de su orden en la misma transacción.
- Web permite crear órdenes desde /pos y consultar/recibir/cerrar en /purchase-orders; lectura de detalles conserva permisos.
- Permisos purchases.receive y purchases.cancel son explícitos, no se conceden automáticamente a roles existentes.
- ESLint excluye artefactos de Playwright y bundles generados; se resolvió un ENOENT al recorrer test-results mientras Playwright recreaba su directorio.

Gate final:
- PASS 85 pruebas Vitest, 7 archivos.
- PASS 18 E2E escritorio/móvil Web, incluidos creación de orden, recepción parcial y cierre; captura móvil inspeccionada.
- PASS typecheck completo, lint sin errores/advertencias y build Web.
- Sin migraciones, cambios de datos reales, APK nuevos, push ni despliegue.
Siguiente: Fase 4, reportes y dashboard conscientes de variantes, sucursales y compensaciones; después adaptación móvil y validación final.

## Cierre de Fase 4 — clientes, finanzas y reportes de zapatería
- Dashboard e insights incluyen variantes y unidades de ambas colecciones de stock; alertas por artículo/sucursal activa, sin contar modelos padre como existencias.
- Reportes admiten empresa/sucursal y rango inclusivo de días UTC. Resumen de todas las operaciones filtradas, desempeño por sucursal, hasta 25 productos/variantes vendidos netos y alertas actuales.
- Ventas netas descuentan devoluciones acumuladas del documento; flujo de caja usa fechas reales de cada movimiento. La UI explica esta diferencia y los límites de listados recientes.
- API /reports/lookups entrega filtros propios sin exigir administración de empresas/sucursales.
- PDF ejecutivo conserva filtros y muestra netos vigentes, incluyendo cero en documentos cancelados. Se corrigió contraste del encabezado y se verificó el render de dos exportaciones con importes no nulos.
- Clientes/proveedores: altas y cambios junto con auditoría dentro de transacción. Web permite desactivar/reactivar contactos y productos heredados, bloquea envíos durante guardado y muestra resultado real.
- Validación monetaria de productos heredados admite como máximo dos decimales.

Gate:
- PASS 91 pruebas Vitest, 7 archivos; incluye devoluciones/reportes por variante, aislamiento, rangos, permisos exclusivos y rollback de maestros.
- PASS 22 E2E escritorio/móvil Web, incluidos filtros, descarga PDF y desactivación/persistencia de cliente.
- PASS typecheck completo, lint y build Web.
- Un intento E2E anterior tuvo 20 PASS y dos fallos de selector al pasar de texto a input en edición. Se corrigió el selector sobre DOM observado y se añadió aserción del valor editado; la regresión completa posterior aprobó.
- QA PDF: PyMuPDF 2.1 instalado exclusivamente en directorio temporal del sistema, sin dependencias Python dentro del ERP. Dos PDFs reabiertos, texto extraído y páginas renderizadas/inspeccionadas.
Pendientes externos: entrega real de correo, validación Android en dispositivo y servicios bancarios/fiscales; los comprobantes y métodos de pago son administrativos.

## Retoma verificada — 2026-11-17

Rama feature/shoe-store-stabilization, HEAD inicial 0315e53, seis commits propios desde dcb9ca73. GitHub compara la referencia feature/preproduction-hardening con dcb9ca73 como idéntica (ahead/behind 0). Se conservaron todos los cambios móviles/comerciales pendientes y los dos APK heredados sin seguimiento.

Fases 1–4 completas dentro del alcance documentado y con gates históricos anteriores. Fase 5 implementa consulta nativa de variantes, stock por sucursal y compras; no equivale a POS móvil ni a aceptación en dispositivo. Fase 6 pendiente del gate sobre los cambios actuales.

Correcciones finales: reintentos idempotentes de la pantalla comercial heredada y de finanzas manuales; sesiones móviles con almacenamiento atómico, refresh compartido, errores transitorios y protección contra respuestas de otra sesión. El modo test de correo no contacta proveedores aunque exista una clave configurada.

Verificaciones en esta retoma: PASS typecheck completo; PASS lint; PASS 21 pruebas unitarias móviles/generación/correo. Los resultados anteriores de 93 PASS/18 omitidas por fallo de arranque y 109 PASS/2 timeouts no fueron gates aprobados. Se conserva la exigencia de aserciones y timeouts de casos comerciales. Solo se amplió el presupuesto de arranque de MongoDB efímero y el teardown seguro.

Android: FAIL anterior confirmado en log daemon-28844 (Gradle 9.4.1), Ninja mkdir de codegen alcanzaba 260 caracteres. Staging corto solo no bastó; CMAKE_OBJECT_PATH_MAX=128 resultó demasiado pequeño para directorios base y tampoco resolvió el build. Se ajusta a 240 en copia QA, con compilación ARM64 en curso. Véase android-validation.md. La interfaz nativa permanece BLOCKED por ANR del launcher/System UI y ADB no autorizado, antes de instalar JAFORA.

Resultado Android retomado: PASS npm.cmd run mobile:build:qa, BUILD SUCCESSFUL in 5m 21s; 463 tareas (25 ejecutadas, 438 actualizadas). APK debug ARM64 en .qa-android/native-4e32d90c8d/android/app/build/outputs/apk/debug/app-debug.apk, 91798785 bytes, SHA-256 45596b5697a3c13a1d5f2cdb248e2a9517d707d0c42acb3c59ffa31621f4b2c9. No se sube ni distribuye. El límite 128 falló porque era menor que algunos directorios base; 240 produjo nombres con hash de CMake y permitió completar Ninja. Interfaz nativa BLOCKED por emulador/ADB, independiente del build PASS.

Gate actual posterior al build nativo: PASS npm.cmd ci --cache .npm-cache --no-audit (961 paquetes, 8 min); PASS npm.cmd test (114/114, 11 archivos, 47,45 s, sin omisiones); PASS npm.cmd audit --audit-level=high (cero altas/críticas, tres moderadas Expo/fingerprint/minimatch). Ningún npm audit fix fue ejecutado. La demora de instalación correspondió a descarga del binario oficial MongoDB 8.2.6; el dominio respondió HTTP 200.

Gate consolidado posterior a npm ci: PASS typecheck (raíz, E2E, tests móviles y workspaces), PASS lint, PASS build Web Vite 8.3.8; PASS 22 E2E escritorio/móvil Web (1,5 min), incluidos PDF, tenant/RBAC y persistencia; PASS bundle Android dist-gate6 (1296 módulos, 2,9 MB). El primer intento E2E falló antes de ejecutar casos por uv_os_get_passwd ENOMEM de tsx en sandbox; el mismo comando con permisos del sistema arrancó y aprobó todos los casos, sin cambios en pruebas.
