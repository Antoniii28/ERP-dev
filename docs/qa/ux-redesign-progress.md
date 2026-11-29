# Bitácora persistente — Rediseño UX profesional (2026-11-28)

Rama: `feature/professional-ux-redesign`. Base: `45131c1`. APK originales sin seguimiento y preservados.
Documento de entrega con matriz de aceptación: [ux-redesign-delivery.md](ux-redesign-delivery.md).

## Recuperación rápida (si se reanuda en otra sesión)
- Demo: `npm.cmd run dev:demo` → Web http://127.0.0.1:5173, API http://127.0.0.1:4000/api/v1. Credenciales aleatorias en `.qa-android/demo/session.json` (ignorado).
- Capturas: `npx tsx scripts/ux-capture.ts <salida> [rutas] [WxH,...]` (una sola sesión; respeta el límite de 20 inicios de sesión por 15 min). `UX_BRANCH=1` elige sucursal; empezar por un ancho ≥ 761 px si se usa.
- Recorridos interactivos: `npx tsx scripts/ux-flows.ts <salida> 1366x768`.
- Android release: `npm.cmd run mobile:build:release` (variables en `.qa-android/build-release.cmd`); el APK se copia a `.qa-android/release/` con `latest.json` (SHA-256).
- Íconos de la app: `npx tsx scripts/brand-icons.ts`.

## Estado por paquete
| # | Paquete | Estado | Commit |
|---|---|---|---|
| 1 | Benchmarking | HECHO (fuentes de reseñas bloqueadas, documentado) | `b1cf6ec` |
| 2 | Sistema de diseño | HECHO | `b1cf6ec` |
| 3 | Shell y navegación | HECHO | `b1cf6ec` |
| 4 | API aditiva | HECHO | `b1cf6ec`, `b983685` |
| 5 | Inicio | HECHO | `b1cf6ec` |
| 6 | Vender (POS) | HECHO | `b1cf6ec` |
| 7 | Ventas | HECHO | `b1cf6ec` |
| 8 | Calzado | HECHO | `b983685` |
| 9 | Existencias | HECHO | `b983685` |
| 10 | Compras | HECHO | `b983685` |
| 11 | Clientes, Proveedores, Seguimiento, Finanzas | HECHO | `b983685`, `d6326ad` |
| 12 | Reportes y PDF | HECHO | `b983685`, `3fa11d5` |
| 13 | Administración y login | Login nuevo; administración con `compat.css` | `b1cf6ec`, `b983685` |
| 14 | Android | Rediseño HECHO; APK release y validación en emulador según documento de entrega | `b983685`, `3fa11d5` |
| 15 | Pruebas y documentación | Ver documento de entrega, sección 9 | — |

## Registro de incidencias resueltas
- Selectores E2E: el asterisco de obligatorio formaba parte de la etiqueta → se movió a pseudo-elemento oculto a lectores.
- Error real: con el administrador de plataforma, el directorio de contactos se vaciaba porque `companyId` llega poblado → corregido con `refId`.
- El compositor de compras se abría antes de cargar las sucursales → preselección reactiva.
- Estilos en línea anulaban las reglas responsive (superposición a 360 px) → clases `split--dash/catalog/reports`.
- Compilación Android: `NoDefaultCurrentDirectoryInExePath` impedía ejecutar `gradlew.bat` → ruta explícita `.\gradlew.bat`.
- Las pruebas PDF fallaron una vez bajo la carga de la compilación nativa y pasaron al aislarlas; se repiten en la puerta final.

## Auditoría visual y funcional — 2026-11-29
- Evidencias fuera del repositorio: `C:\JAFORA-EVIDENCIAS\auditoria-2026-11-29` (246 PNG, 7 PDF, informe, índice y galerías) y `C:\JAFORA-EVIDENCIAS\JAFORA-Auditoria-Visual-Completa.zip`. La corrida preliminar se conserva en `auditoria-2026-11-28-corrida-preliminar`.
- Scripts reproducibles: `scripts/audit-evidence.ts` (Web, 4 roles, procesos y permisos), `scripts/audit-followup.ts` (verificaciones), `scripts/android-audit.ts` (ADB), `scripts/audit-gallery.ts` (índice y galerías).
- Correcciones: `87c1204`, `5eef526`, `b6f1318`, `b643414`, `7ebf136`, `1138e08`. Hallazgos y estado en `INFORME-AUDITORIA.md` (H-01…H-20).
- Android: APK de teléfono `.qa-android/release/JAFORA-ERP-redesign-20261129-release.apk` (release, firma de depuración, bundle embebido). Variante solo para emulador: `…-emulator-qa.apk` (API 10.0.2.2). En este equipo `adb reverse` no transmite datos; teléfono físico pendiente.
- Pendientes: H-13 (indicador de recarga en Android), H-16 (placeholder como etiqueta en Administración), H-18 (texto del KPI de alertas), H-17 (agrupación en UTC), H-14 (rejilla de KPI en tableta).
