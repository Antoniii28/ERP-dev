# Estado de entrega y continuidad — 2026-11-17

Rama: feature/shoe-store-stabilization. Baseline GitHub verificada: dcb9ca73e277f0eede6bd10e5714de62e5d2e25d. No hubo nuevos commits remotos que integrar. La rama original y main se conservaron. No se publicaron cambios ni APK ni se desplegó producción.

## Fases y criterios de aceptación

| Fase | Implementación y evidencia | Estado / criterio pendiente |
| --- | --- | --- |
| 1. Estabilización | 5efa2c6, f7f8c07: delegación de roles, tenant scope, revocación, JWT/refresh, transacciones, dependencias y gates | PASS local. Regresiones de roles, empresas, sesiones y aislamiento incluidas en las 114 pruebas actuales. |
| 2. Catálogo | 0f7c8fd: modelos y variantes por talla/color, SKU y barcode por empresa, precios, fotos URL, estados y filtros | PASS local. Creación, duplicados, persistencia, permisos y UI cubiertos; no se ejecutan conversiones de datos existentes. |
| 3. Operaciones | 1eede29, c7d4cdb: ledger, ajustes, transferencias, carrito, devoluciones/cancelaciones, órdenes y recepciones parciales | PASS local. Sin stock negativo; concurrencia, idempotencia y rollback probados. Comprobantes y pagos administrativos. |
| 4. Clientes/reportes | 0315e53: maestros auditados, reportes netos por variante/sucursal, dashboard y PDF | PASS local. Filtros, permisos, persistencia y descarga real aprobados. Render PDF inspeccionado en la fase anterior. |
| 5. Web y Android | 6a866bb: consulta nativa de variantes/existencias/compras, sesiones y almacenamiento; build QA reproducible | Web PASS. Build ARM64 y bundle PASS. Aceptación nativa BLOCKED por dispositivo virtual/ADB. |
| 6. Gate integral | Instalación limpia, 114 pruebas, 22 E2E, tipos/lint/builds y seguimiento | PASS local para el alcance ejecutado. Entrega externa condicionada a dispositivo, CI y servicios externos. |

## Gate actual ejecutado

| Comando / validación | Resultado |
| --- | --- |
| npm.cmd ci --cache .npm-cache --no-audit | PASS, 961 paquetes, 8 min. |
| npm.cmd test | PASS, 114/114, 11 archivos, sin omisiones, 47,45 s. Incluye MongoDB efímero, RBAC, tenant scope, concurrencia y rollback. |
| npm.cmd run typecheck | PASS raíz, E2E, tests móviles y workspaces. |
| npm.cmd run lint | PASS. |
| npm.cmd run build | PASS, Web Vite 8.3.8. La API ejecuta TypeScript con tsx; no se inventa un compilado servidor. |
| npm.cmd run test:e2e | PASS, 22/22, escritorio y móvil Web, 1,5 min. API/Web loopback y MongoDB sintético. |
| npm.cmd run bundle:android -- --output-dir dist-gate6 | PASS, 1296 módulos, bundle Hermes 2,9 MB. |
| npm.cmd run mobile:build:qa | PASS ARM64 debug, 5 min 21 s, 463 tareas. |
| npm.cmd audit --audit-level=high | PASS del umbral, 0 altas/críticas; 3 moderadas Expo/fingerprint/minimatch pendientes de parche compatible. |
| UI en Android nativo | BLOCKED. Launcher/System UI sin respuesta y ADB no autorizado antes de instalar JAFORA. |
| GitHub CI en los commits nuevos | NO VERIFICADO. Cambios locales sin push. |
| Entrega real de correo | NO VERIFICADO. Requiere remitente/proveedor y buzón autorizado; los tests no envían correos. |
| Servicios bancarios/fiscales, firma/distribución productiva | NO VERIFICADO, fuera de las operaciones administrativas implementadas. |

Los fallos previos no se ocultaron: MongoDB tuvo timeouts bajo carga nativa, y E2E no arrancó en sandbox por uv_os_get_passwd ENOMEM. El gate completo de 114 pasó después de terminar Gradle; E2E pasó con permisos del sistema sin cambiar aserciones. No se debilitaron validaciones ni se eliminaron pruebas.

## Fallo Android investigado y corregido

El build anterior terminó FAIL en :app:buildCMakeDebug[arm64-v8a]: Ninja no pudo crear un directorio codegen de gesture-handler. Una ruta alcanzaba 260 caracteres. Acortar staging permitió avanzar pero otra ruta de shadowNodes excedió el límite. El presupuesto CMake 128 falló porque algunos directorios base ya eran más largos. El ajuste definitivo combina staging corto y CMAKE_OBJECT_PATH_MAX=240 en la copia marcada de QA; CMake generó nombres hash y el build terminó PASS.

Se conserva el Android generado original. No se tocaron node_modules para corregir código de dependencias ni se cambió el registro de Windows. El shim de glob se aplica solo al prebuild Windows de QA y tiene regresión propia.

Artefacto local ignorado: .qa-android/native-4e32d90c8d/android/app/build/outputs/apk/debug/app-debug.apk, 91798785 bytes.
SHA-256: 45596b5697a3c13a1d5f2cdb248e2a9517d707d0c42acb3c59ffa31621f4b2c9.
No se sube ni distribuye. Build debug no acredita release, build universal ni funcionamiento nativo.

## Correcciones finales adicionales

- CommercialPage conserva una clave de operación al reintentar el mismo envío. Ventas, compras y movimientos financieros la envían a la API.
- Finanzas manuales usa OperationReceipt: entrada, auditoría y recibo de operación se confirman juntos. Duplicados concurrentes crean una sola entrada; payload distinto devuelve 409; fallo de auditoría revierte todo y permite reintento.
- emailService en NODE_ENV=test nunca contacta un proveedor aunque exista una clave heredada. Regresión de fetch no invocado.
- Los presupuestos ampliados son solo de arranque del replica set de pruebas; los timeouts de casos comerciales no se aumentaron para esconder fallos.

Archivos finales: apps/api/src/controllers/commercialController.ts, routes/commercial.ts, services/emailService.ts; apps/web/src/screens/CommercialPage.tsx; tests/integration/stock.test.ts, commercial-core.test.ts, security-regression.test.ts; tests/unit/email-isolation.test.ts; scripts/test-server.ts; README y documentación de continuidad. Los archivos móviles, compartidos y del generador QA están registrados en 6a866bb.

## Pendientes concretos antes de distribuir

1. Dispositivo/emulador funcional: verificar login, restauración al reiniciar, búsqueda de talla/color/SKU, existencias de dos sucursales, errores offline, revocación y logout contra test:serve. Aceptar solo con evidencia de UI y persistencia/sesión; no contra datos reales.
2. Ejecutar CI sobre la rama publicada antes de integrar. No modificar main directamente.
3. Validar correo con proveedor/remitente configurado y destinatario autorizado, sin compartir secretos.
4. Reevaluar el parche compatible de las tres moderadas de herramientas Expo. No aplicar la propuesta automática de downgrade a Expo 52.
5. Android ofrece consultas de negocio; POS/escrituras móviles y paridad total con Web no se declaran terminados. Fotografías son URL, sin servicio de subida. Pagos y tickets no son integración bancaria ni CFDI.
6. Antes de producción: aceptación operativa con responsables, build/firma release, respaldo/restauración y configuración real revisada. Producción requiere aprobación expresa.

No se modificaron datos reales, no hubo migraciones destructivas, no se descartó trabajo ni se alteraron los dos APK heredados. El siguiente paso de mayor prioridad es desbloquear la aceptación nativa en un dispositivo funcional.
