# Bitácora persistente — Rediseño UX profesional (2026-11-28)

Rama: `feature/professional-ux-redesign`. Base: `45131c1`. APK originales sin seguimiento y preservados.
Objetivo: rediseño perceptible Web + Android (ver solicitud del propietario §1–23).

## Estado de recuperación (leer primero si se reanuda)
- Demo: `npm.cmd run dev:demo` → Web http://127.0.0.1:5173, API http://127.0.0.1:4000/api/v1. Credenciales en `.qa-android/demo/session.json` (ignorado).
- Captura visual: `npx tsx scripts/ux-capture.ts <salida> [rutas] [anchos]` (usa la demo activa; `UX_ROLE=Vendedor` para vendedor; `UX_FULL=1` página completa).
- Evidencia "antes": `docs/evidence/ux-redesign-20261128/before/` (1366 y 390 px, 17 rutas).
- Benchmarking: `docs/research/benchmarking-ux-2026-11.md`.

## Diagnóstico "antes" (comprobado con capturas 1366×768)
- Dashboard: saludo + 4 accesos + 4 KPI gigantes; alertas debajo del pliegue; sin filtros fecha/sucursal; métricas acumuladas sin periodo.
- POS (/pos): exige Tipo/Empresa/Sucursal antes de mostrar artículos; pantalla vacía al entrar; tabla plana de SKU sin agrupación por modelo/talla; carrito debajo en flujo; venta y compra mezcladas.
- /sales no existe (redirige al dashboard). El historial de ventas vive dentro del POS.
- Catálogo: tarjetas con placeholder "Sin fotografía" de 110 px; 1874 px de alto con 3 modelos.
- Reportes: 2389 px de alto a 1366.
- Navegación: 17 entradas + "Herramientas anteriores"; iconos de texto inconsistentes (⌂ ▣ # ↓ ↳).

## Plan de trabajo y estado
| # | Paquete | Estado |
|---|---|---|
| 1 | Benchmarking documentado | EN CURSO |
| 2 | Sistema de diseño (tokens, componentes CSS, iconos SVG) | PENDIENTE |
| 3 | Shell: sidebar colapsable por grupos, header con contexto, permisos | PENDIENTE |
| 4 | API aditiva: /dashboard/overview, /stock/availability, campos de variante en balances | PENDIENTE |
| 5 | Dashboard nuevo con filtros | PENDIENTE |
| 6 | POS zapatería (modelo → talla/color, carrito lateral) | PENDIENTE |
| 7 | Ventas (/sales) historial + detalle + devolución/cancelación | PENDIENTE |
| 8 | Calzado (catálogo + matriz talla×color + disponibilidad) | PENDIENTE |
| 9 | Existencias / movimientos / transferencias | PENDIENTE |
| 10 | Compras + órdenes/recepciones | PENDIENTE |
| 11 | Clientes, Proveedores, Finanzas | PENDIENTE |
| 12 | Reportes interactivos + PDF | PENDIENTE |
| 13 | Administración (sucursales, usuarios, roles), login | PENDIENTE |
| 14 | Android rediseño + build release autónomo | PENDIENTE |
| 15 | Pruebas, E2E, evidencias después, documentación de entrega | PENDIENTE |

## Registro
- 2026-11-28: Contexto leído; Git limpio salvo APK; demo levantada; capturas antes tomadas (0 errores consola, sin overflow).
