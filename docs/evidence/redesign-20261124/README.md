# Evidencias visuales del rediseño

Capturas con datos sintéticos. No se incluyen contraseñas ni tokens; la identidad de sesión de las capturas nuevas está enmascarada desde Playwright. Los archivos de usuarios/login, credenciales, trazas y APK no se versionan.

## Antes y después
- [Dashboard anterior](dashboard-before-20261117.png): HISTÓRICO, captura real del17/11/2026 sobre el producto previo al rediseño. No se afirma que se capturó el24/11.
- [Dashboard rediseñado](dashboard-after.png): demo nueva del24/11/2026. Acciones por permiso, métricas reales, alertas y comparación de flujo acumulado. Las bases se recrearon con datos equivalentes, no son registros reales.
- [Dashboard móvil Web](mobile-dashboard.png):390px. No es Android nativo.

## Módulos
- [Punto de venta con carrito lateral](pos-after.png).
- [Catálogo y variantes](catalog-after.png).
- [Inventario por sucursal](inventory-after.png).
- [Clientes, vista enfocada](customers-after.png).
- [Finanzas, vista enfocada](finance-after.png).
- [Reportes y filtros](reports-after.png).
- [Reportes móvil Web](mobile-reports.png).

## Operación real en entorno sintético
- [Carrito de dos variantes](operation-cart.png):899 +549 -50 =1398 MXN.
- [Comprobante persistido](operation-receipt.png): cobro administrativo confirmado por API, sin cargo bancario.
La recarga y búsqueda del documento aprobado quedaron registradas en operation-results.json local ignorado.

## PDF
- [Ejecutivo renderizado](pdf-executive.png): identidad y filtro, resumen y barras por sucursal.
- [Tercera página de ventas](pdf-long-page3.png): caso de60 ventas/total600, detalle50 y límites impresos. Los encabezados, pies y numeración se repiten.
PyMuPDF reabrió/renderizó los cinco tipos y el caso extenso; verificó texto dentro de la página. Ejemplos completos, renders de todas las páginas y metadatos quedan en .qa-android/redesign.

## Android
No hay captura física del rediseño: adb devices no listó equipos. El código, bundle y resultado de compilación se documentan por separado. Ninguna captura móvil Web se presenta como validación Android.

Consulta [entrega y criterios](../../qa/redesign-delivery.md) y [diagnóstico](../../qa/redesign-diagnosis.md).

## Metadatos verificables
- [Resultados QA consolidados](qa-results.json): transcripción identificada de comandos ejecutados; sin inventar cobertura porcentual.
- [Build Android y huellas](android-build.json): contenedor debug reutilizado, bundle actual y bloqueo físico.
