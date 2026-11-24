# JAFORA ERP - Entrega Web y Android con rediseño
Fecha: 2026-11-24. Rama: feature/shoe-store-stabilization.
Baseline de producto: bdca082. Baseline remota comprobada directamente en GitHub: dcb9ca73 (sin nuevos commits en feature/preproduction-hardening). No se integraron cambios remotos ni se modificó main.

## 1. Propósito y justificación
Concentrar la operación diaria de una zapatería en tareas comprensibles: vender, consultar calzado/existencias, recibir compras, atender contactos y revisar caja/reportes. Se conserva identidad JAFORA, arquitectura multiempresa, permisos y compatibilidad. El rediseño cambia estructura y jerarquía: navegación por tarea con búsqueda, pantallas enfocadas, dashboard accionable, carrito junto al catálogo, formularios progresivos y documentos paginados.

No se incorporaron pagos bancarios, fiscalización ni otras funciones ajenas a las operaciones existentes. No se retiraron generación PDF, endpoints, modelos ni rutas heredadas. El diagnóstico detallado está en [redesign-diagnosis.md](redesign-diagnosis.md).

## 2. Objetivos SMART
| ID | Objetivo medible de esta entrega | Límite y evidencia |
|---|---|---|
| O-01 | Al cerrar H-02, ofrecer acceso directo por rol a venta, inventario y contactos; separar clientes/proveedores/finanzas sin perder rutas anteriores | 17 pantallas recorridas y 26 E2E escritorio/móvil; navegación, foco y Escape verificados. No se inventan resultados de estudio con usuarios. |
| O-02 | Al cerrar H-02, mantener documento sin overflow horizontal a 390 px y carrito junto a artículos en escritorio | Capturas y comprobación DOM en siete módulos; tablas conservan desplazamiento interno accesible. |
| O-03 | Al cerrar H-03, descargar cinco tipos PDF filtrados, con identidad, totales, paginación y vista previa | Tests de cinco tipos, RBAC/tenant, 60 ventas/total600 frente a detalle50; renders de todas las páginas. |
| O-04 | En esta entrega, generar el bundle actual y verificar la compilación del contenedor APK ARM64; antes de distribuir, aprobar una sesión física de login, restauración, consulta y revocación | Bundle PASS. Build nativo PASS, ARM64 debug (22 min). Dispositivo físico BLOCKED: adb devices no lista equipos. |
| O-05 | Al cerrar H-05, registrar tipos/lint/build, 118 pruebas y 26 E2E, commits y evidencias reproducibles | Gate local registrado; aceptación Android, CI remota y servicios externos se distinguen de pruebas locales. |

## 3. EDT/WBS de cinco módulos
| WBS | Módulo | Paquetes de trabajo y salida |
|---|---|---|
| 1 | Experiencia e identidad | Diagnóstico, tokens, shell, menú por rol, búsqueda, foco/teclado, dashboard con acciones, componentes de estados y badges. |
| 2 | Operación comercial | Catálogo/variantes, carrito, inventario, compras/órdenes, clientes/proveedores, compatibilidad y regresiones de persistencia. |
| 3 | Control y reportes | Finanzas enfocadas, resumen, cinco tipos PDF, fechas/sucursal, gráficas reales, vista previa, paginación y límites explícitos. |
| 4 | Android | Menú táctil agrupado, contratos de consulta y sesión existentes, launcher Metro para demo, bundle/APK e instrucciones USB. |
| 5 | Calidad y entrega | Pruebas, capturas antes/después, render PDF, bitácora, criterios, riesgos, commits y seguimiento de bloqueos. |

Las actividades del día1 al8 pertenecen al curso del desarrollador. No se consideran fases, hitos ni evidencia ejecutada del ERP. No se incorporaron contenidos de curso sin evidencia comprobada en repositorio o herramientas. Las fases históricas del desarrollo quedan como antecedentes.

## 4. Matriz de criterios de aceptación
| ID | Criterio | Estado / evidencia |
|---|---|---|
| AC-01 | Rama autorizada y preservación de APK/datos | PASS Git, sin cambios en main; los dos APK originales no se agregaron ni borraron. Datos exclusivamente sintéticos. |
| AC-02 | Accesos según rol y tenant | PASS regresiones backend, E2E vendedor/admin y módulos móviles; no se concede acceso por ocultación de botones. |
| AC-03 | Clientes, proveedores y finanzas en pantallas enfocadas | PASS /customers, /suppliers, /finance; las rutas /operations y /commercial conservan funcionalidades anteriores. |
| AC-04 | Catálogo, stock, carrito, orden y recepción mantienen reglas | PASS E2E y pruebas comerciales/transaccionales; claves, rollback, cantidades y permisos no se debilitaron. |
| AC-05 | Móvil Web usable sin overflow del documento | PASS390px: dashboard, catálogo, stock, POS, clientes, finanzas y reportes; tablas desplazables. |
| AC-06 | Menú operable con teclado y cierre móvil accesible | PASS búsqueda, Escape y foco de vuelta al disparador; fondo inert mientras menú abierto. |
| AC-07 | PDF autenticado y con scope correcto | PASS cinco tipos, rechazo de tipo inválido y empresa ajena; reports.read permanece obligatorio. |
| AC-08 | PDF extenso no corta silenciosamente a siete filas | PASS detalle50 ventas paginado en3 páginas; total600 cubre60 documentos; encabezados repetidos y límites impresos. |
| AC-09 | PDF profesional y coherente con registros | PASS renders, identidad, importes, cancelaciones/devoluciones, tablas, número de página y fecha UTC. Vista previa y descarga E2E PASS. |
| AC-10 | Android compila y conserva sesiones/consultas | Bundle PASS 1298 módulos; menú y sesiones en pruebas. Build nativo PASS, ARM64 debug (22 min). |
| AC-11 | Android aprobado en dispositivo real | BLOCKED: ningún dispositivo conectado. No se acredita con bundle, APK ni capturas de móvil Web. |
| AC-12 | Gate técnico y trazabilidad | PASS local: tipos, lint, Web, 118 pruebas y 26 E2E. GitHub CI NO VERIFICADO en nuevos commits; sin push ni despliegue. |

## 5. Cinco hitos
| Hito | Resultado verificable | Estado |
|---|---|---|
| H-01 | Diagnóstico y alcance sin eliminación insegura | PASS, a2532e0 y matriz de superficies. |
| H-02 | Rediseño Web con tareas enfocadas y compatibilidad | PASS, e572ef4, capturas y 26 E2E. |
| H-03 | Reportes PDF paginados, filtrados y con vista previa | PASS, 46d50ba, pruebas y renders. |
| H-04 | Android actualizado y aceptación nativa | PARCIAL: f6eb9f6, bundle PASS; compilación ARM64 debug PASS; prueba física BLOCKED. |
| H-05 | Entrega técnica y evidencia integral | PARCIAL: gate Web/API PASS; cierre de distribución condicionado a AC-11 y CI. |

## 6. Riesgos y mitigaciones
| Riesgo | Impacto | Mitigación / aceptación pendiente |
|---|---|---|
| No hay hardware autorizado | No se demuestra experiencia física Android | Mantener AC-11 BLOCKED y ejecutar lista USB antes de distribución. |
| APK debug ARM64 requiere Metro | No equivale a release autónomo ni universal | Instrucciones de dev client; no subir a tiendas ni distribuir como producción. Firma/release requiere revisión independiente. |
| Compatibilidad con registros antiguos | Retirar rutas podría romper consumidores y datos | Conservar componentes/endpoints y enlaces bajo Herramientas anteriores; regresiones de caminos heredados. |
| Cambios de layout afectan cobro | Botón puede quedar oculto o tabla desbordar | Carrito lateral/sticky, fallback de una columna, tablas con scroll y E2E reales de compra/venta. |
| Límite de autenticación en E2E | Más de20 logins por IP agotan la política real | Servidor/API/replica set privado por navegador. No se cambió el limit20 ni se omitieron casos. |
| Datos efímeros y credenciales de demo | Reiniciar recrea la demostración | Guardado únicamente local e ignorado; ningún secreto en documentación, capturas o commits. |
| Reportes acotados | Resumen puede tener más documentos que el detalle | Mostrar límites50/50/100/25/100 y base temporal; resumen completo del filtro. Inventario PDF presenta resumen y alertas actuales, no histórico completo de cada SKU. |
| Fuente PDF estándar | Soporta español/latín; no se acredita cobertura universal de glifos | QA de acentos y nombres sintéticos. Evaluar fuente Unicode embebida si el catálogo exige otros alfabetos. |
| Correo/bancos/CFDI y producción | No hay evidencia de integración externa real | NO VERIFICADO; no confundir respuesta API o método de pago administrativo con entrega/cargo/fiscalización. |

## 7. Bitácora técnica
- Inicio bdca082: árbol limpio salvo dos APK originales. Lectura completa de contexto y documentación.
- Diagnóstico estático y recorrido de17 pantallas de demo nueva; no se eliminó funcionalidad por apariencia redundante.
- PDF extraído a reportPdfService con cinco tipos, identidad autorizada, encabezados, tablas, barras y páginas.
- Primer typecheck falló por tipo del parser Supertest en prueba nueva; se usó Response de Superagent sin cambiar aserciones.
- Primer lint falló por import can sin uso; corregido.
- Primera revisión visual detectó overflow de gráfica a390px; regla CSS anidada acotada, revisión posterior PASS.
- Primera suite E2E:19 PASS/7 FAIL. Hubo desajustes de traducción de estados, un timeout de login bajo carga y agotamiento comprobado del rate limit en los casos finales.
- Se tradujeron los estados de órdenes de forma coherente y se ejecutaron proyectos con servidor privado independiente. Gate posterior:13/13 escritorio y13/13 móvil Web, sin cambiar límites ni aserciones de negocio.
- Suite Vitest:118/118, 12 archivos; incluye pruebas de cinco tipos, scope, paginación y menú móvil.
- Caso extenso adicional capturado:1 prueba PASS y33 filtradas por selección explícita del comando -t; no se presenta como suite completa.
- Gate final: typecheck completo, lint y build Web PASS. Vite 50 módulos; JS377,51kB (gzip106,87kB).
- Visual final:17 pantallas,0 errores capturados, siete módulos a390px, búsqueda/Escape/foco PASS. Identidad de sesión enmascarada al capturar.
- Bundle Android:1298 módulos,2,9MB, API de demo loopback configurada.
- Operación visual adicional: venta sintética de dos variantes, descuento50, total1398, persistencia tras recargar y reporte posterior. No se procesó pago bancario.
- Compilación Android PASS: BUILD SUCCESSFUL in22m,463 tareas (418 ejecutadas/45 actualizadas). El contenedor debug conserva su huella del17/11 porque carga JavaScript desde Metro; el rediseño está en el bundle nuevo y en los fuentes.
- APK verificado: C:/ERP/.qa-android/native-4e32d90c8d/android/app/build/outputs/apk/debug/app-debug.apk; 91798785 bytes; SHA-256 45596b5697a3c13a1d5f2cdb248e2a9517d707d0c42acb3c59ffa31621f4b2c9. Archivo nativo reutilizado, verificado de nuevo el24/11, sin modificar los APK originales.
- Segundo adb devices: sin equipos conectados. La aceptación física permanece BLOCKED.
- Auditoría en línea npm audit --audit-level=high PASS: cero altas/críticas y tres moderadas Expo/fingerprint/minimatch. No se aplicó la propuesta de downgrade forzado.
- Idioma del documento Web corregido a es-MX; respuesta HTML comprobada.
- Comprobación final de roles: vendedor rechazado por URL directa en compras/finanzas/proveedores. Vistas compartidas usan claves de contexto para reiniciar modo al navegar por enlaces;26 E2E completos PASS y dos ejecuciones focalizadas adicionales PASS. Tipos Web/E2E, lint y build Web repetidos tras este ajuste, todos PASS.
- Web/API/Metro HTTP200; Metro packager-status:running, en modo offline/local.
- No se volvió a ejecutar npm ci porque no cambiaron dependencias ni lockfile. No se ejecutó audit fix.

## 8. Evidencias y commits
Capturas seleccionadas: [índice visual](../evidence/redesign-20261124/README.md). La captura anterior del dashboard es HISTÓRICA del17/11; las posteriores son nuevas del24/11. Datos iniciales sintéticos equivalentes; las operaciones nuevas tienen evidencia independiente.

Archivos locales completos (ignorados): .qa-android/redesign/visual-results.json, operation-results.json, pdf-render-results.json, PDF y renders, android-build.log. Los screenshots de móvil Web no se presentan como Android nativo.

| Commit | Alcance |
|---|---|
| a2532e0 | Diagnóstico y clasificación de superficies. |
| 46d50ba | Motor PDF paginado y pruebas API. |
| e572ef4 | Navegación, dashboard, pantallas enfocadas, carrito, reportes y E2E aislados. |
| f6eb9f6 | Menú táctil Android y regresiones de permisos. |
| f14315b | Guardas de vistas enfocadas, contextos de navegación y documento es-MX. |

## 9. Uso local y siguiente aceptación
Web de esta ejecución: http://127.0.0.1:5173. API loopback4000. Servicios conservados para revisión manual. Las credenciales aleatorias se consultan únicamente en el archivo local ignorado .qa-android/demo/session.json; no se publican aquí. Si la demo se detiene: npm.cmd run dev:demo crea una nueva y muestra la URL, con datos y credenciales nuevos.

Android: [instrucciones de instalación y aceptación](android-redesign-install.md). La siguiente condición de cierre es un Android autorizado para AC-11, seguida de CI en la rama publicada y revisión de release antes de producción. No hay autorización ni despliegue productivo.

Verificación final de escucha:127.0.0.1:4000 (API),127.0.0.1:5173 (Web) y127.0.0.1:8081 (Metro). Dashboard abierto en una ventana de Chrome con la cuenta sintética, sin publicar credenciales. Metadatos consolidados: [qa-results.json](../evidence/redesign-20261124/qa-results.json) y [android-build.json](../evidence/redesign-20261124/android-build.json).
