# Demostración visual local — 2026-11-17

Rama feature/shoe-store-stabilization. Inicio desde 04b857e; se conservaron los APK heredados y todos los cambios existentes.

## Entorno
- scripts/demo-server.ts / npm.cmd run dev:demo.
- MongoMemoryReplSet nuevo y privado en cada ejecución. Nunca utiliza MONGODB_URI externo.
- API 127.0.0.1:4000, Web 127.0.0.1:5173 en esta ejecución. Si están ocupados, usa el siguiente puerto libre de su rango sin detener servicios ajenos.
- NODE_ENV=test, secretos de proceso aleatorios, correo deshabilitado y API Web exclusivamente local.
- Roles de administrador empresarial explícito y vendedor; ninguna cuenta real modificada.
- Contraseñas aleatorias solo en .qa-android/demo/session.json, ignorado por Git. No se incluyen en este documento.
- Servicios iniciados en segundo plano y conservados para uso manual; datos temporales hasta detener el proceso o reiniciar el equipo.

## Datos sintéticos
Zapatería Paso Bonito DEMO, sucursales Centro y Plaza, tres marcas/modelos (Paso Nube/Urbano, Camino Roble/Clásico, Brisa Clara/Verano), doce variantes MX24/MX26 y Negro/Arena. Precios 549/899/1199 MXN; stock por sucursal, clientes, proveedor, compras, ventas, gasto manual y orden recibida parcialmente. No se cargan fotografías ni recursos externos.

## Verificación ejecutada
- PASS arranque, readiness API, login Web y favicon HTTP200.
- PASS login administrador y vendedor mediante Playwright; vendedor sin administración de usuarios ni compras.
- PASS recorrido de trece pantallas con datos y capturas locales: dashboard, catálogo, stock, POS, órdenes, maestros, comercio/finanzas, CRM, reportes, analítica, usuarios, roles y organización.
- PASS venta UI 899 MXN, comprobante y persistencia tras recarga.
- PASS compra UI recibida, 2 unidades a 420 MXN, total840.
- PASS saldo del SKU DEMO-0-24-ARENA en Centro: 7 - 1 + 2 = 8, verificado en la tabla de existencias.
- PASS alta y recarga de Cliente prueba visual DEMO.
- PASS movimiento financiero UI de125 MXN y persistencia tras recarga.
- PASS reporte y descarga PDF real, 3807 bytes, cabecera %PDF-.
- PASS layout a390px en dashboard, catálogo, stock, POS y reportes; sin overflow del documento. Capturas desktop/móvil inspeccionadas.
- PASS typecheck completo, lint y build Web.
- Un selector de stock coincidió también con el historial. Se acotó a la región Existencias por sucursal; se continuó sin repetir venta/compra.
- Corregido detalle visual: favicon ausente y título genérico de pestaña. favicon.svg responde200 y título JAFORA ERP.

Capturas, logs y PDF quedan en .qa-android/demo, fuera de Git. No se volvieron a ejecutar las114 pruebas históricas; esta tarea valida una demo real nueva y su UI.

## Límites
Sin entrega de correo, servicios bancarios ni CFDI. Las fotos están vacías de forma explícita. Android nativo mantiene su aceptación externa pendiente. En Productos e inventario se conservan productos heredados; para los doce SKU de calzado usar Calzado y variantes, Inventario por sucursal y Punto de venta y compras.

No hubo despliegue, push ni cambios en main o información real.
