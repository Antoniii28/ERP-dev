# JAFORA ERP — Informe final: refinamiento, fotografías y demostración (2026-11-29)

**Rama:** `feature/professional-ux-redesign`, desde `2e20c86`. Sin push ni despliegue.
**Datos:** todo sintético; la base de demostración está aislada.
**Notación:** PASS, FAIL, BLOCKED, NO VERIFICADO e HISTÓRICO, con su significado habitual.

## 1. Mejoras entregadas
**Fotografías de calzado (nuevo).** Arquitectura en `docs/architecture/photo-storage.md`.
- **Web**
  - Carga con el explorador de archivos o arrastrando y soltando, al registrar un modelo o en uno existente.
  - Vista previa antes de guardar; optimización a 1600 px y miniatura de 400 px.
  - Foto principal, color por foto, reemplazo y eliminación con confirmación.
- **Backend**
  - Validación por firma binaria (no por extensión), con límites de 5 MB, entre 64 y 6000 px y 12 fotos por modelo.
  - Nombres de archivo generados por el servidor y almacenamiento por empresa en `MEDIA_DIR`.
  - URL firmadas con HMAC y caducidad, con cabeceras `nosniff` y `sandbox`; registro en auditoría; sin archivos huérfanos.
- **Catálogo, POS y existencias**
  - Miniaturas en las listas; en el POS, al elegir un color se muestra su foto.
  - Si el color no tiene foto propia, se usa una foto general o se avisa «Foto de otro color».
  - Estado neutro sin foto: nunca aparece una imagen rota.
- **Android:** galería (selector del sistema) y cámara, con permiso pedido solo al usarla; vista previa, color, principal y eliminación.

**Fechas y zona horaria (H-17).**
- `Company.timezone` (IANA; por omisión `America/Mexico_City`).
- Periodos, agrupación diaria, periodo anterior y PDF usan días locales; el PDF indica «hora local» y la zona.
- Los filtros de web y Android usaban la fecha UTC (después de las 18:00, «Hoy» consultaba el día siguiente): **corregido**.

**Administración (H-16).**
- **Usuarios:** tabla, panel por secciones, activar y desactivar con confirmación.
- **Roles:** permisos legibles agrupados por módulo, los sensibles marcados con ⚠ y solo se otorga lo que uno mismo tiene.
- **Empresa y sucursales:** formularios con etiquetas visibles y configuración de la zona horaria.

**Dashboard.**
- KPI de alertas con «N agotadas · N bajas» (H-18).
- En tableta los KPI se ordenan en 3 + 2 (H-14).
- Más vendidos agrupados por modelo también en Android.
- Pluralización correcta: par/pares, venta/ventas, ticket/tickets.

**Defectos nuevos encontrados y corregidos.**
- Android (visto en el emulador): «1 órdenes de compra por recibir» y «variantes en o bajo mínimo». Corregido en el APK de las 17:36.
- POS y Calzado solo leían 100 variantes: con un catálogo real faltaban modelos y los pares salían en 0.
- El script de Android podía sobrescribir APK del mismo día.
- La caché global de Metro embebía JavaScript **de otro proyecto nativo** (APK con bundle antiguo). Ahora hay caché por proyecto y el sourcemap se verifica antes de copiar el APK.

**Demostración.**
- Base persistente aislada, siembra idempotente y parada segura (`npm run demo:stop`).
- Guía en `docs/qa/demo-guide.md`; manual en `docs/qa/manual-usuario.md`.

## 2. Hallazgos de la auditoría anterior
| ID | Estado | Verificación |
|---|---|---|
| H-13 Indicador de recarga sobre el saludo (Android) | Corregido en código | El indicador solo aparece al deslizar; no se comprobó en dispositivo (NO VERIFICADO visualmente) |
| H-14 Quinto KPI solo a 768 px | **Corregido y verificado** | `14-responsive/09-768-dashboard.png` |
| H-16 Placeholder como etiqueta en Administración | **Corregido y verificado** | E2E localizan los campos por etiqueta; `12-administracion/*` |
| H-17 Días agrupados en UTC | **Corregido y verificado** | Ventas de las 23:40 y 00:20: la API coincide con el recálculo por día local (`17-pruebas-funcionales/zona-horaria-medianoche.json`); 4 pruebas unitarias |
| H-18 Texto del KPI de alertas | **Corregido y verificado** | «78 agotadas · 122 bajas» |
| H-19 Vista previa PDF en blanco en navegadores *headless* | Sin cambio: limitación de la herramienta | El PDF se genera y descarga (5/5) y sus páginas se renderizan (`16-pdf-generados/paginas`). En teléfono, la vista previa abre el visor del sistema (corregido el 29/11) |
| H-20 Prueba E2E móvil intermitente bajo carga | Persiste | Ver §4 |

## 3. Demostración
| Elemento | Cantidad |
|---|---|
| Modelos sembrados | 20, en 9 categorías |
| Variantes | 195 sembradas (211 con los modelos creados por los escenarios) |
| Fotografías | 37 en 18 modelos sembrados; 2 modelos sin foto a propósito. Total actual: 40 fotos en 20 modelos (80 archivos con miniaturas) |
| Usuarios y roles | 4: Administrador, Vendedor, Encargado de inventario, Consulta |
| Sucursales, clientes y proveedores | 2, 8 y 3 |
| Ventas | 154, incluidas 2 cerca de medianoche |

Las fotos son ilustraciones originales generadas por el proyecto (`scripts/demo-photos.ts`; sin marcas ni recursos de terceros) y se cargan con el mismo endpoint que usan las personas.

## 4. Resultados de pruebas (ejecutadas hoy)
| Verificación | Resultado |
|---|---|
| Typecheck (todos los workspaces), lint, build web | **PASS** (build: 55 módulos, 512,9 kB, 142,7 kB gzip) |
| Unitarias e integración | **129/129 PASS** (+11 de fotografías y +4 de zona horaria) |
| E2E: primera ejecución completa del día | **32/32 PASS** |
| E2E: ejecución completa definitiva (tras la última corrección) | **31/32**. «focused workspaces» en web móvil agotó el tiempo; aislada pasa **3/3 en cada proyecto**. Intermitente bajo carga (H-20) |
| Fotografías contra la demo (`verify-photos-demo.ts`) | **10/10 PASS**; persistencia tras 2 reinicios: 37/37 |
| Escenarios de demostración (evidencias) | **8/8 PASS** (E1 registro con fotos, E1-P persistencia, E1-G principal/reemplazo/eliminación, E2 venta, E3 abastecimiento, E4 administración, E4-P permisos del vendedor, E5 reportes) |
| PDF | **5/5** generados desde la interfaz; 21 páginas renderizadas; zona horaria, hora local, paginación y empresa en todos |
| Totales PDF frente a API | Ventas coinciden ($95,494). Compras y egresos difieren en $2,520: es la recepción del escenario 3, registrada después de generar los PDF |
| Permisos | El vendedor no ve controles de fotos (0) y recibe 403 al subir o eliminar; consulta solo lectura; empresas aisladas (integración) |
| APK | **PASS** en compilación, firma v2, ABI, permisos y bundle verificado (§5) |
| Android: variante para emulador (x86_64) | **PASS**: compilación, firma y bundle verificado; instala y abre sin Metro; la validación de acceso funciona |
| Android: recorrido con datos en el emulador | **PASS parcial**: inicio de sesión, Inicio con datos reales, filtros y Calzado con fotos (`15-android`). **BLOCKED** por memoria: galería, venta, Ventas, Más, sin conexión y Vendedor. Teléfono físico: BLOCKED (§6) |

## 5. APK
- **Archivo:** `C:\ERP\.qa-android\release\JAFORA-ERP-v1.0.0-20261129-1736-release.apk`
- **Tamaño:** 30 315 336 bytes.
- **SHA-256:** `241620c37cc919cddf1264ed506489c64033d42794cc540dc18e7b42a4b5eb76`
- **Tipo y firma:** release firmado con la **clave de depuración** (v2, `CN=Android Debug`). Es una versión de demostración, **no comercial**.
- **Contenido:** `com.jafora.mobile` 1.0.0, arm64-v8a, minSdk 24, targetSdk 36.
- **Bundle:** Hermes embebido, idéntico al generado, con origen verificado.
- **API:** `http://127.0.0.1:4000/api/v1` mediante `adb reverse`.
- Instalación y lista de aceptación: `docs/qa/android-redesign-install.md`.

## 6. Limitaciones y pendientes
1. **Teléfono físico:** BLOCKED (no hay dispositivo). Falta la lista de aceptación del documento de instalación.
2. **Emulador:** se compiló la variante x86_64 (`…-1546-emulator-qa.apk`). Con 1,25 GB para el emulador, el recorrido llegó hasta Calzado con fotos; después la memoria del PC (unos 170 MB libres) congeló el emulador. Faltan la galería, la venta, el modo sin conexión y el Vendedor: conviene probarlos en un teléfono o en un equipo con más memoria.
3. **Firma de producción:** se requiere un *keystore* propio para distribuir fuera de la demostración.
4. **H-20:** prueba E2E móvil intermitente bajo carga; conviene ejecutar la suite con el equipo descargado.
5. **Carga múltiple con asociación por SKU (opcional):** no se implementó. Sí existe la carga de varias fotos por modelo; la asociación automática no se hizo para evitar errores.
6. **Bundle web:** mayor de 500 kB (aviso no bloqueante); la división en partes queda como mejora.
7. **Auditoría de dependencias:** `npm audit` reporta 3 avisos moderados en la cadena de Expo (`expo`, `@expo/fingerprint`, `minimatch`). No se ejecutó `audit fix`, por regla del proyecto.
8. **Respaldo:** copiar `MEDIA_DIR` junto con el respaldo de MongoDB.

## 7. Matriz de aceptación
| Criterio | Estado |
|---|---|
| Diseño actual refinado, sin rediseño general | PASS |
| Hallazgos pendientes corregidos o justificados | PASS (H-13 corregido sin verificación en dispositivo; H-19 limitación de la herramienta; H-20 abierto) |
| Consistencia visual (Administración migrada al sistema actual) | PASS |
| Agregar fotos desde archivos propios (web y Android) | PASS web; Android implementado, NO VERIFICADO en dispositivo |
| Persistencia de fotos (recarga, reinicio, otro cliente) | PASS |
| Catálogo y POS usan las fotos | PASS |
| Demostración representativa | PASS |
| PDF correctos | PASS |
| Fechas e importes coherentes | PASS |
| Android con las mejoras finales | APK PASS; recorrido BLOCKED |
| Pruebas ejecutadas | PASS (31/32 E2E en la corrida definitiva, ver §4) |
| Evidencias reales | PASS: `C:\JAFORA-EVIDENCIAS\entrega-final-2026-11-29` |
| Documentación actualizada | PASS |

> **Actualización del 30/11:** ver `docs/qa/cierre-2026-11-30.md`. Incluye la recuperación de contraseña auditada y endurecida, el despliegue en Render (versión publicada anterior al rediseño; plan de actualización), el almacenamiento de fotos en MongoDB para Render, 135/135 pruebas unitarias e integración, 34/34 E2E y dos intentos más en el emulador, bloqueados por memoria.
