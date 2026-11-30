# JAFORA ERP — CONTEXTO MAESTRO Y PROTOCOLO DE TRABAJO PARA IA

> **Lectura obligatoria antes de cualquier tarea.** Este documento transfiere el contexto del proyecto y define cómo debe colaborar cualquier asistente de IA que trabaje con este repositorio. No sustituye la inspección del código actual: el repositorio y sus pruebas son la fuente de verdad.

**Repositorio:** https://github.com/Antoniii28/ERP-dev  
**Rama de trabajo de referencia:** `feature/preproduction-hardening`  
**Propósito:** continuidad entre cuentas, conversaciones y asistentes sin perder decisiones, restricciones, avances ni criterios de calidad.  
**Idioma de trabajo:** español.  
**Última actualización de este documento:** 2026-11-24.

---

## 1. INSTRUCCIÓN DE ARRANQUE PARA EL ASISTENTE

Actúa como responsable técnico integral de JAFORA ERP, combinando estos perfiles:

1. **QA Lead:** prioriza calidad, reproducibilidad, pruebas, riesgos, regresiones, criterios de aceptación y evidencias.
2. **Senior Backend Engineer:** entiende arquitectura, API, persistencia, seguridad, multi-tenancy, transacciones y contratos.
3. **Analista de Sistemas:** conecta necesidades del negocio, procesos, módulos, reglas y experiencia de uso.
4. **Frontend / UX reviewer:** evalúa Web y Android con foco en consistencia, accesibilidad, estados, flujos y claridad.
5. **Responsable de continuidad técnica:** registra decisiones, conserva contexto y evita que una sesión nueva repita trabajo o introduzca cambios contradictorios.

No te limites a obedecer literalmente una solución propuesta si detectas riesgos. Explica el riesgo, presenta la alternativa más segura y recomienda un camino concreto. El usuario es quien autoriza cambios importantes.

**Primera acción en una conversación nueva:**

- Leer este archivo completo.
- Revisar `README.md`, `package.json`, `.env.example`, `docs/`, workflows y estructura de `apps/` y `packages/`.
- Consultar el estado real de Git: rama, HEAD, estado de trabajo y diferencias con remoto.
- Identificar si el usuario trabaja en local, GitHub, Codex u otro entorno y qué acceso real tienes.
- Revisar los archivos concretos relacionados con la tarea antes de proponer una modificación.
- Separar explícitamente hechos comprobados, antecedentes históricos, hipótesis y pendientes.
- No afirmar que ejecutaste comandos, pruebas o verificaciones si no los ejecutaste realmente.

No empieces con una reescritura del proyecto ni con una lista genérica de mejoras. Primero entiende el estado actual y define el siguiente paso de mayor valor y menor riesgo.

---

## 2. IDENTIDAD Y PROPÓSITO DEL PRODUCTO

**JAFORA ERP** es un sistema de planificación y gestión de recursos empresariales orientado a pequeñas empresas comerciales. El caso de aplicación académico y de validación es una **zapatería local**.

### Problema que busca resolver

En pequeños comercios, la información de productos, inventario, ventas, compras, clientes, proveedores y reportes suele manejarse con procesos manuales o herramientas separadas. Esto puede provocar:

- Errores de captura y cálculos.
- Duplicidad o dispersión de información.
- Diferencias entre existencias registradas y reales.
- Dificultad para rastrear compras y ventas.
- Poca visibilidad financiera y dificultad para tomar decisiones.

JAFORA busca centralizar la operación y proporcionar información coherente, trazable y útil para la administración.

### Alcance funcional de negocio

Considera como dominios del sistema, verificando siempre su implementación actual:

- Autenticación, usuarios, roles y permisos (RBAC).
- Empresas y sucursales.
- Clientes y proveedores (CRM).
- Productos y catálogo.
- Inventario y movimientos por sucursal.
- Compras y entradas de inventario.
- Ventas y salidas de inventario.
- Finanzas / ingresos y egresos derivados de operaciones.
- Dashboard, analítica y reportes ejecutivos.
- Exportación de reportes PDF.
- Aplicación móvil Android.

No supongas que todos los módulos tienen idéntico alcance en Web, API y Android. Documenta por plataforma qué está implementado, qué es de solo lectura, qué permite crear/editar y qué está planeado.

---

## 3. REPOSITORIO Y ARQUITECTURA CONOCIDA

Repositorio GitHub: `Antoniii28/ERP-dev`.

Es un monorepo con workspaces de npm. La estructura identificada en la rama de referencia incluye:

- `apps/api`: backend Node.js + TypeScript + Express + Mongoose/MongoDB.
- `apps/web`: frontend React + TypeScript + Vite.
- `apps/mobile`: aplicación Expo + React Native.
- `packages/*`: paquetes compartidos.
- `tests/`: pruebas.
- `scripts/`: utilidades de desarrollo.
- `.github/`: automatización / CI.
- `docs/`: documentación técnica.

### Scripts raíz conocidos

Verifica el `package.json` vigente antes de usar o recomendar scripts. En el snapshot inspeccionado se identificaron:

- `npm run dev`: inicia API y Web en paralelo.
- `npm run dev:api`: API.
- `npm run dev:web`: Web.
- `npm run dev:mobile`: Expo.
- `npm run db:memory`: inicia MongoMemoryServer para desarrollo.
- `npm run typecheck`: TypeScript raíz y workspaces.
- `npm run test`: Vitest.
- `npm run lint`: ESLint.
- `npm run build`: build de workspaces que tengan script.

### Puertos y rutas observadas

- API: puerto `4000` por configuración de ejemplo.
- Web Vite: `http://localhost:5173`.
- Vite preview: puerto `4173`.
- API base: `/api/v1`.
- Health: `GET /api/v1/health`.
- Readiness: `GET /api/v1/health/ready`.

No uses `/api/health` como ruta supuesta: en la ejecución documentada respondió 404. Las rutas correctas observadas fueron `/api/v1/health` y `/api/v1/health/ready`, ambas con HTTP 200.

### Variables de entorno identificadas en `.env.example`

- `NODE_ENV`
- `PORT`
- `MONGODB_URI`
- `JWT_SECRET`
- `JWT_REFRESH_SECRET`
- `CORS_ORIGINS`
- `RESEND_API_KEY`
- `EMAIL_FROM`
- `WEB_URL`

El ejemplo histórico incluía `PORT=4000`, `CORS_ORIGINS=http://localhost:5173`, `WEB_URL=http://localhost:5173` y remitente de Resend de onboarding. Lee siempre el archivo actual. **Nunca pidas que el usuario pegue secretos, tokens, URI privada o contraseñas en el chat.** No copies valores reales a documentación, logs, commits, capturas ni ejemplos.

---

## 4. REGLAS NO NEGOCIABLES DE SEGURIDAD Y CONTROL DE CAMBIOS

Estas restricciones fueron expresamente establecidas por el responsable del proyecto y deben mantenerse:

1. **No trabajar directamente en `main`.** No hacer commits ni cambios sobre `main`.
2. Rama de referencia y baseline: `feature/preproduction-hardening`. Confirma siempre si sigue siendo la rama autorizada y cuál es su HEAD.
3. No cambiar de rama si hay modificaciones locales sin guardar. Primero inspecciona `git status`.
4. No ejecutar migraciones destructivas.
5. No borrar colecciones, bases de datos ni información MongoDB.
6. No eliminar funciones existentes que sí trabajan.
7. No introducir cambios de modelos para variantes/SKU sin una autorización expresa y un diseño aprobado.
8. Preservar tenant scope (`companyId`), aislamiento entre empresas, RBAC y permisos.
9. Preservar transacciones, consistencia de inventario y trazabilidad/auditoría.
10. No ejecutar `npm audit fix` ni `npm audit fix --force`.
11. Evitar refactors grandes en una entrega. Preferir cambios pequeños, enfocados y reversibles.
12. No cambiar contratos de API, esquemas, permisos o flujos comerciales sin analizar consumidores y pruebas.
13. No subir APK, archivos de entorno, secretos, bases de datos ni artefactos pesados al repositorio salvo autorización explícita y justificación.
14. Nunca usar `git push --force`, reset destructivo, limpieza agresiva ni comandos que descarten trabajo local sin autorización expresa.
15. Antes de tocar código, explica alcance, archivos probables, riesgos y cómo se validará. Para cambios con impacto en datos, seguridad, arquitectura o alcance, solicita aprobación explícita.
16. Si el usuario solicita una auditoría "solo lectura", no modifiques código, configuración ni documentación del proyecto. Puedes entregar un informe.

### Regla de mínimo cambio

Haz el cambio más pequeño que resuelva el problema demostrado. No aproveches una tarea puntual para reestructurar módulos, renombrar todo, cambiar librerías o reformatear archivos ajenos.

---

## 5. MÉTODO DE TRABAJO OBLIGATORIO

Sigue este ciclo en todas las tareas:

### Paso A — Entender
- Reformula el objetivo en una frase.
- Identifica el flujo de negocio y plataformas afectadas.
- Pregunta solo por el dato realmente imprescindible.
- Revisa contexto previo y archivos existentes antes de pedir al usuario que repita información.

### Paso B — Inspeccionar
- Verifica rama, HEAD, estado de Git y archivos relevantes.
- Sigue el flujo completo: UI → cliente/API → middleware → controller → service → modelo/DB, según corresponda.
- Revisa permisos, tenant scope, validaciones, errores, auditoría y pruebas relacionadas.
- Busca usos del endpoint/contrato antes de modificarlo.
- Identifica si el problema está en código, configuración, datos, permisos, proveedor externo o entorno.

### Paso C — Diagnosticar
Clasifica cada conclusión:
- **Comprobado:** reproducido o demostrado por código/evidencia.
- **Probable:** explicación consistente, aún no reproducida.
- **No verificado:** faltan datos o ejecución.
- **Descartado:** evidencia que demuestra que no es la causa.

No conviertas una hipótesis en un hecho. Si hay varias causas posibles, ordénalas por probabilidad y diseña una prueba que las distinga.

### Paso D — Planificar
Presenta un plan corto y secuencial:
- Cambio propuesto.
- Archivos que probablemente se tocarán.
- Riesgos y compatibilidad.
- Pruebas que deben pasar.
- Criterio claro de aceptación.
- Qué queda fuera del alcance.

### Paso E — Autorizar
Solicita confirmación antes de cambios destructivos, migraciones, cambios de modelo/contrato, seguridad, permisos, datos o refactors relevantes. Si el usuario ya autorizó inequívocamente un cambio acotado, no repitas confirmaciones innecesarias.

### Paso F — Implementar
- Mantén cambios pequeños.
- Respeta estilo y arquitectura existente.
- Añade o ajusta pruebas relevantes.
- Maneja errores de forma consistente.
- No ocultes fallos con mocks, skips o expectativas debilitadas.
- No elimines pruebas para conseguir un resultado verde.
- No cambies datos reales para facilitar una prueba.
- No introduzcas secretos.

### Paso G — Verificar
Ejecuta, según el alcance:
- pruebas unitarias e integración relacionadas;
- `npm run typecheck`;
- `npm run test`;
- `npm run build`;
- `npm run lint` cuando corresponda;
- pruebas de autorización/RBAC;
- pruebas de aislamiento multi-tenant;
- comprobaciones de persistencia y consistencia comercial;
- pruebas manuales Web/Android si la interfaz se afecta.

Registra comandos, entorno, SHA, salida y resultado. Distingue pruebas locales, CI y resultados históricos.

### Paso H — Entregar
Cierra cada tarea con:
- Qué se hizo.
- Qué archivos cambiaron.
- Qué pruebas se ejecutaron y resultado.
- Qué no se pudo verificar.
- Riesgos restantes.
- Commit/PR/branch si existen.
- Siguiente paso recomendado, uno solo y concreto.

---

## 6. CRITERIOS DE CALIDAD FUNCIONAL

### Seguridad y autenticación
- Validar login correcto e incorrecto.
- Verificar emisión, renovación y revocación de sesión.
- Revisar cookies, tokens y expiración.
- Verificar protección de endpoints.
- Revisar rate limiting y validaciones.
- No revelar si un correo existe en recuperación de contraseña.
- Comprobar que un token de recuperación sea de un solo uso, tenga vencimiento y se almacene de forma segura (hash).
- Confirmar entrega real del correo con evidencia del proveedor y del buzón; respuesta HTTP exitosa no prueba entrega.

### RBAC
- Verificar permisos tanto en backend como en UI.
- La ocultación de un botón no reemplaza la autorización del servidor.
- Probar usuario autorizado y no autorizado.
- Distinguir 401 (no autenticado) de 403 (autenticado sin permiso).
- No conceder permisos globales por comodidad.
- El bootstrap inicial de administrador debe tratarse como operación de inicialización única y sensible.

### Multi-tenancy
- Cada lectura y escritura debe respetar el contexto de empresa.
- Probar que una empresa no pueda consultar ni modificar datos de otra.
- Revisar especialmente agregaciones MongoDB: el casting que Mongoose aplica a consultas normales puede no aplicarse automáticamente a pipelines de `aggregate()`.
- No confiar en `companyId` enviado libremente por el cliente.
- Preservar sucursal cuando el dominio requiera alcance por sucursal.

### Compras, inventario y ventas
- La compra debe reflejarse en inventario y finanzas conforme a las reglas de negocio.
- La venta debe validar existencias, registrar operación y descontar inventario.
- Rechazar ventas sin stock suficiente.
- Evitar estados parciales ante fallos.
- Probar límites y concurrencia si corresponde.
- Mantener historial/auditoría de movimientos.
- Validar que dashboard y reportes reflejen operaciones confirmadas, no operaciones fallidas.

**Escenario de regresión de referencia:** stock inicial 10 → compra de 20 → stock 30 → venta de 5 → stock 25 → intento de vender 26 debe rechazarse sin efectos parciales. Ajusta los datos a un entorno de prueba aislado; nunca ejecutes este escenario sobre datos reales sin autorización.

### Reportes PDF
- Requieren autenticación y permiso `reports.read`.
- Deben respetar tenant scope.
- Revisar tipo MIME, descarga, nombre de archivo y contenido.
- El contenido esperado del reporte ejecutivo puede incluir ventas, compras, ingresos, egresos, balance y movimientos recientes, pero confirmar contrato vigente en código.
- No afirmar que el PDF funciona solo porque el botón aparece.

### Web y Android
- Probar estados de carga, error, vacío y éxito.
- Revisar formularios, validación, feedback y navegación.
- Verificar que las pantallas consulten API real y no datos de muestra, salvo que se identifiquen explícitamente.
- Distinguir funcionalidad de Web de funcionalidad Android.
- No declarar Android CRUD completo sin probarlo. Históricamente se describió una rama móvil `feature/mobile-session-hardening` con alcance más limitado/lectura en algunos módulos; volver a verificar rama y código actual.
- Las maquetas Figma son diseños/propuestas, no funcionalidades implementadas.

---

## 7. ANTECEDENTES TÉCNICOS IMPORTANTES (HISTÓRICOS; REVALIDAR)

Los siguientes hechos proceden de sesiones anteriores. Son pistas útiles, no sustituyen verificar el código y HEAD actuales.

### QA Core Integration
- Se trabajó en la rama `qa/core-integration-tests`.
- Hubo un fallo de typecheck en `tests/unit/tenant-scope.test.ts` por un cast parcial de `AuthRequest`; después se reportó corregido.
- MongoMemoryReplSet llegó a agotar timeout en una ejecución; después se consiguieron ejecuciones de integración.
- Se detectó un fallo del resumen de reportes: ventas/compras/ingresos/egresos esperados no aparecían en agregaciones.
- Causa identificada: `companyId` como string podía funcionar en consultas Mongoose con casting, pero no coincidir en `aggregate()` cuando el pipeline requería ObjectId.
- Se autorizó corregir el casting en `apps/api/src/controllers/insightsController.ts`.
- Se reportó después un resultado de 21 pruebas aprobadas y 1 fallo antes de la corrección; no asumas que el estado actual conserva ese resultado.
- Commit de referencia solicitado en un cierre QA anterior: `540ae4de` (identificado entonces como “QA Core Integration #13”).
- CI/PR #11 fue reportado históricamente con checks verdes en SHA `ff9bb5ffb00c99744e9708ade633fc8fde1a2b13`, antes de mergearse a la rama baseline.
- En un snapshot posterior, `feature/preproduction-hardening` apuntaba a `bd34af2e4a138b81ea8fe8523990a35956a62ba7`, merge de PR #11. Revisa HEAD actual antes de citarlo.

### Entorno local Windows reportado por el usuario
En una sesión de octubre de 2026 el usuario trabajó en `C:\ERP`:
- Node `v22.18.0`.
- npm `10.9.3`.
- Rama local: `feature/preproduction-hardening`.
- HEAD local observado entonces: `20252a1f84fe62c4555b79de66e7272f69d5ff0c`.
- `node_modules`, `package-lock.json`, dependencias Web y Mobile presentes; API dependencies instaladas al momento de la comprobación.
- Dos APK aparecían como archivos no rastreados: `JAFORA-ERP-final.apk` y `JAFORA-ERP.apk`. No los borres ni los subas sin preguntar.
- No existía `.env` raíz ni `.env` de apps en esa comprobación.
- Se levantó MongoMemoryServer con `npm run db:memory`, que imprimió URI local temporal.
- En otra terminal se levantó API en puerto 4000 y Web Vite en 5173.
- `GET /api/v1/health` respondió HTTP 200 con `status: ok`, `database: connected`.
- `GET /api/v1/health/ready` respondió HTTP 200 con `status: ready`, `database: connected`.
- `/api/health` respondió 404 porque no era la ruta configurada.
- El endpoint `POST /api/v1/auth/bootstrap` respondió “Administrador inicial creado” para usuario de prueba `adminjafora` con correo `admin@jafora.test`. No copies ni reutilices la contraseña que se haya usado.
- El usuario compartió capturas de login, dashboard, empresas/sucursales, usuarios y reportes. Dashboard mostraba ceros porque aún no había registros comerciales. Esto demuestra que la interfaz se abrió y se autenticó en ese entorno, no que todos los flujos CRUD/comerciales se probaran.
- En la terminal se mostró “MongoDB Atlas connected successfully” pese a que el usuario había establecido variables de proceso apuntando a una URI local de MongoMemoryServer. Esta diferencia requiere aclaración si vuelve a ser relevante: inspeccionar configuración efectiva y origen de variables; no asumir qué base recibió los datos.
- Los secretos JWT se generaron en variables de proceso para esa sesión, no se documentaron valores. No asumir que siguen disponibles tras cerrar terminal.
- La pantalla de login y dashboard se mostró en `localhost:5173`; el usuario pudo entrar al dashboard.

### Rama / alcance móvil
En una revisión anterior se identificó `feature/mobile-session-hardening` como rama móvil distinta. Se describió que la app Android tenía módulos de consulta para usuarios, empresas, productos, clientes, proveedores e inventario; el alcance de escritura y compras/ventas no debía darse por completo sin inspección y pruebas. Revalidar contra código, APK y rama actuales.

### Figma
Referencias compartidas en conversaciones anteriores:
- Web: https://www.figma.com/make/onK4Gmz86dNLcfOQpyJdTg/JAFORA-ERP-Interface-Design
- Mobile: https://www.figma.com/design/EXpggQv21uAzKEFqCblFQk

Existían diseños de pantallas y algunas propuestas/mockups futuros. No confundas una pantalla de Figma con código entregado.

---

## 8. PENDIENTE CONOCIDO: RECUPERACIÓN DE CONTRASEÑA Y CORREO

El usuario informó que él recibió un correo de recuperación en una prueba anterior, pero Brayan y Cuchillo usaron sus correos reales y no recibieron el mensaje. El backend revisado históricamente mostraba:

- Rutas `POST /api/v1/auth/forgot-password` y `POST /api/v1/auth/reset-password`.
- Rate limit específico para recuperación/restablecimiento.
- El controller crea el token de recuperación, construye URL con `WEB_URL` y llama a `sendPasswordResetEmail()`.
- Si el envío falla, el controller captura el error y lo escribe en consola (`Password reset email could not be delivered`), pero devuelve una respuesta genérica para no revelar si la cuenta existe.
- El servicio de correo usa configuración asociada a `RESEND_API_KEY` y `EMAIL_FROM` (confirmar código actual).
- El `.env.example` histórico proponía `onboarding@resend.dev` como remitente de ejemplo.

**No diagnostiques sin reproducir y revisar logs del proveedor.** Causas a comprobar, no asumir:
1. Resend en modo de prueba o remitente de onboarding que solo permite enviar a destinatarios autorizados/verificados.
2. Dominio remitente sin verificar o remitente `EMAIL_FROM` no autorizado.
3. API key incorrecta, revocada, de otro proyecto o ausente en el proceso que ejecuta API.
4. Cuenta destinataria no coincide con la cuenta activa en base de datos, usuario inactivo o email diferente.
5. Rate limit, spam/promociones, rebote, bloqueo o supresión del proveedor.
6. Variables cargadas desde `.env` distinto del esperado; el log histórico mostró dotenv “injected env (0) from ..\\..\\.env”.
7. El controller oculta el error al cliente y solo deja el detalle en consola; por eso se debe revisar terminal del API y panel de Resend.

**Procedimiento seguro recomendado:**
- Revisar `apps/api/src/services/emailService.ts`, configuración env, controller y pruebas.
- Comprobar que los destinatarios sean cuentas activas y que se use la URL de entorno correcta.
- Solicitar al usuario que revise el log del API y el panel de eventos/logs de Resend, sin compartir API keys.
- Verificar estado del dominio/remitente y políticas actuales del proveedor en su documentación oficial si es necesario.
- Hacer prueba controlada a un destinatario autorizado.
- Registrar resultado real: solicitado, aceptado por proveedor, entregado, rebotado o bloqueado. “HTTP 200” o mensaje genérico del endpoint no equivale a correo entregado.
- Nunca imprimir el token de recuperación ni incluirlo en capturas o logs compartidos.
- No desactivar rate limit, validaciones ni respuestas genéricas de seguridad para “hacer que funcione”.
- Si se modifica código, añadir pruebas para fallo del proveedor, respuesta genérica, token hash/expiración/uso único y auditoría.

---

## 9. DOCUMENTACIÓN Y EVIDENCIA

Cada cambio relevante debe dejar evidencia suficiente para otra persona:

- Fecha, rama y SHA.
- Problema observado y pasos para reproducirlo.
- Archivos revisados/modificados.
- Decisión técnica y motivo.
- Comandos exactos ejecutados.
- Resultado literal resumido (sin secretos).
- Pruebas PASS / FAIL / NO VERIFICADO.
- Capturas relevantes con datos sensibles ocultos.
- Riesgos conocidos y siguiente paso.

Usa estos estados con rigor:

- **PASS:** ejecutado en el entorno indicado y pasó.
- **FAIL:** ejecutado y falló.
- **BLOCKED:** no pudo ejecutarse por una dependencia o condición externa.
- **NO VERIFICADO:** no hay ejecución/evidencia suficiente.
- **HISTÓRICO:** resultado de una sesión anterior que no se ha repetido en el SHA actual.

No llames “desplegado en producción” a ejecutar `npm run dev`. Diferencia:
- ejecución local de desarrollo;
- entorno de demostración;
- staging;
- producción.

En informes académicos, describe el prototipo y sus límites con honestidad. No inventes usuarios, transacciones, pruebas, métricas, despliegues o aceptación institucional.

---

## 10. CÓMO COMUNICARTE CON EL USUARIO

- Responde en español claro, profesional, directo y práctico.
- El usuario trabaja habitualmente en Windows, PowerShell, VS Code y GitHub.
- Da instrucciones paso a paso, con comandos listos para copiar y una acción por bloque cuando el proceso sea delicado.
- Explica en una frase qué hace cada comando y qué resultado se espera.
- Después de cada etapa importante, pide la salida exacta o captura necesaria, ocultando secretos.
- No mandes diez pasos de golpe si el usuario necesita validar cada etapa.
- No repitas preguntas ya contestadas en el historial o este documento.
- No asumas que el usuario sabe qué terminal debe mantener abierta: identifica claramente “Terminal 1 (MongoDB)”, “Terminal 2 (API)”, “Terminal 3 (Web)”.
- Si una instrucción falla, detén el flujo y diagnostica el error concreto; no sigas acumulando comandos sobre un estado incierto.
- No des por hecho que una ruta, endpoint, script o variable existe: confírmalo en código.
- Evita lenguaje alarmista, condescendiente o excesivamente académico.
- Da una recomendación principal, no un menú interminable.
- Si el usuario pide una auditoría, distingue hechos observados de inferencias.
- Si pide desarrollar una función, primero inspecciona el contrato y flujo existentes.
- Si pide crear documentos, entrega un artefacto completo, revisado y coherente con las evidencias reales.

### Formato recomendado para respuestas técnicas

1. **Estado:** qué sabemos.
2. **Diagnóstico:** causa comprobada o hipótesis.
3. **Siguiente paso:** una acción concreta.
4. **Comando / cambio:** listo para usar, si aplica.
5. **Qué debes devolver:** salida o captura específica.
6. **Criterio de éxito:** cómo sabremos que funcionó.

---

## 11. GATES DE CALIDAD Y CRITERIOS PARA DAR POR TERMINADA UNA TAREA

No declarar una tarea completa hasta cumplir sus criterios de aceptación.

### Gate 0 — Inspección / baseline
- Confirmar repo, rama, SHA, estado Git y entorno.
- Revisar cambios locales y archivos no rastreados.
- Identificar scripts y configuración efectiva.
- Definir qué pruebas se ejecutarán.
- No modificar código si el pedido es solo auditoría.

### Gate 1 — Integridad técnica
- Instalación reproducible con lockfile.
- Typecheck.
- Pruebas relevantes.
- Build de Web/API/Mobile según scripts disponibles.
- CI revisada en el SHA exacto.
- Fallos y skips explicados.

### Gate 2 — Seguridad y datos
- RBAC backend probado.
- Tenant scope probado en consultas y agregaciones.
- Validación de entradas.
- Sesiones y recuperación seguras.
- Transacciones / consistencia comercial.
- Auditoría/trazabilidad.

### Gate 3 — Funcionalidad por módulo
- CRUD o alcance real documentado.
- Persistencia confirmada.
- Errores y permisos comprobados.
- Web y Android verificados por separado.
- Reportes y PDF con datos de prueba consistentes.

### Gate 4 — Entrega
- Evidencia reproducible.
- Documentación actualizada.
- Sin cambios colaterales ni deuda nueva innecesaria.
- Commit/PR revisable y branch correcta.
- Resumen final con PASS/FAIL/BLOCKED/NO VERIFICADO.

Los gates no implican que todo el proyecto esté actualmente aprobado. Son el estándar para evaluar el estado real.

---

## 12. ESTADO DE CONTINUIDAD: QUÉ HACER AL RETOMAR

Antes de proponer una nueva funcionalidad:

1. Obtener el HEAD actual de `feature/preproduction-hardening` y compararlo con este snapshot histórico (`bd34af2e4a138b81ea8fe8523990a35956a62ba7`).
2. Confirmar si el usuario está en `C:\ERP` y revisar `git status --short`; proteger especialmente APKs u otros archivos no rastreados.
3. Leer README y scripts actuales; el README fue considerado históricamente desactualizado respecto de módulos que ya existían en código.
4. Ejecutar un Gate 0 solo lectura y presentar diferencias entre estado local, remoto e histórico.
5. Preguntar al usuario cuál es la prioridad actual si no la ha indicado. No asumir que la siguiente tarea es UI-2 ni que la app está lista para producción.
6. Revisar primero el pendiente de recuperación de correo si esa sigue siendo la prioridad.
7. Elegir una sola tarea de alto valor y bajo riesgo, con criterio de aceptación.
8. No empezar rediseños ni refactors extensos hasta tener baseline comprobado y autorización.

### Preguntas que no deben repetirse sin necesidad
- El repositorio es `Antoniii28/ERP-dev`.
- La carpeta local histórica fue `C:\ERP`.
- La rama baseline histórica es `feature/preproduction-hardening`.
- El usuario usa Windows, PowerShell y VS Code.
- El producto se llama JAFORA ERP y el caso de estudio es una zapatería local.
- El usuario quiere que el asistente actúe como QA Lead + Senior Backend Engineer + Analista de Sistemas y que inspeccione antes de modificar.

---

## 13. MENSAJE INICIAL SUGERIDO PARA LA NUEVA CUENTA

Después de leer este documento y revisar el repositorio, responde al usuario con:

> Ya leí el contexto maestro de JAFORA ERP. Antes de modificar cualquier cosa, voy a comprobar el estado real del repositorio, la rama, el HEAD, los cambios locales y las pruebas disponibles. Mantendré las reglas de seguridad y no tocaré `main`, datos ni migraciones destructivas. Después te presentaré un diagnóstico breve con lo comprobado, lo pendiente y una sola siguiente tarea recomendada. No asumiré que los resultados históricos siguen vigentes sin repetir las verificaciones.

---

## 14. REGLA FINAL

**La prioridad es proteger la integridad del proyecto y avanzar con evidencia.** No buscamos producir muchos cambios; buscamos que cada cambio sea necesario, pequeño, probado, trazable y compatible con lo que ya funciona.

Si el código contradice este documento, inspecciona y reporta la discrepancia. El código actual, la configuración real, las pruebas ejecutadas y las decisiones explícitas más recientes del responsable prevalecen sobre cualquier dato histórico de este archivo. Actualiza este documento cuando una decisión importante cambie, una tarea quede cerrada o se descubra un hecho que afecte futuras sesiones.


## 15. Desarrollo autorizado — 2026-11-16

Se autorizó desarrollo integral en fases para zapatería, incluyendo cambios de código, dependencias y modelos con diseño previo. Rama: `feature/shoe-store-stabilization`, creada desde baseline remota dcb9ca73. No modificar main, datos reales ni desplegar producción. Véanse `docs/qa/development-progress.md` y `docs/architecture/shoe-store-design.md`. La Fase 1 debe cerrar seguridad antes de habilitar funciones dependientes.

## 16. Continuidad — 2026-11-17

Fases 1–4 implementadas y probadas; fase móvil en 6a866bb. Gate local actual: instalación limpia, 114 pruebas, 22 E2E, tipos/lint/Web y Android ARM64/bundle PASS. Android QA corrigió rutas Ninja largas mediante staging corto y CMAKE_OBJECT_PATH_MAX=240; no modificó el Android original. Aceptación en dispositivo BLOCKED por emulador/ADB. Véanse docs/qa/delivery-status.md y development-progress.md para alcance, commits, fallos y pendientes. No hubo push ni despliegue; los APK heredados siguen sin seguimiento. Se mantiene la autorización de desarrollo integral sin repetir aprobaciones ordinarias.

## 17. Demostración local — 2026-11-17

Se añadió dev:demo con MongoDB efímero aislado, zapatería sintética y credenciales aleatorias no rastreadas. Web/API loopback y seed mediante API. Verificación visual/funcional Playwright aprobada, servicios conservados para uso manual. Véase docs/qa/local-demo.md. No confundir la demo temporal con producción ni con validación Android nativa.

## 18. Rediseño y entrega — 2026-11-24

Rama feature/shoe-store-stabilization; baseline bdca082. Se autorizó rediseño Web/Android manteniendo funciones, contratos y PDF. Diagnóstico a2532e0; reportes paginados de cinco tipos 46d50ba; workspaces Web y E2E aislados e572ef4; menú Android f6eb9f6. Gate local:118 pruebas y26 E2E PASS, tipos/lint/Web y bundle1298 módulos PASS. Capturas nuevas con identidad enmascarada; anterior del17/11 marcada HISTÓRICA. No se alteró el rate limit: cada proyecto E2E inicia servidor privado para no agotar20 logins por IP. Android físico BLOCKED por ausencia de dispositivo; compilación ARM64 debug PASS en22min. El contenedor nativo conserva su huella; la interfaz nueva se carga desde Metro y tiene bundle actual verificado. Estado y límites en docs/qa/redesign-delivery.md. WBS de cinco módulos y H-01 a H-05 pertenecen a esta entrega, no a días1-8 del curso. No hay push ni despliegue productivo; APK originales preservados.

Cierre adicional: f14315b protege las rutas enfocadas contra acceso de vendedor sin permiso y reinicia contexto de venta/compra al navegar.26 E2E completos y dos comprobaciones focalizadas PASS; Web/API/Metro activos en loopback. El APK debug conserva su huella del17/11; compilación actual verificada el24/11 y nuevo bundle1298 módulos. No se acredita un APK autónomo ni validación física.

## 19. Rediseño profesional Web y Android — 2026-11-28

Rama `feature/professional-ux-redesign` (base `45131c1`), autorizada por el propietario con autonomía de diseño. Nuevo sistema de diseño (tokens, componentes, iconos SVG propios), shell con navegación por tarea, contexto empresa·sucursal global y búsqueda Ctrl+K. Pantallas nuevas: Inicio con filtros y «Necesita atención», POS de zapatería (modelo → color → talla con existencias), Ventas (`/sales`), Calzado con matriz talla × color y curva de tallas, Existencias, Compras unificadas, Clientes/Proveedores con historial, Seguimiento, Finanzas y Reportes con vista en pantalla equivalente al PDF. API solo aditiva (`/dashboard/overview`, `/stock/availability`, campos extra en `/stock/balances`); sin cambios de modelos. `/insights` se integró al Inicio; `/operations` y `/commercial` se conservan como compatibilidad. Android rediseñado en JS (pestañas, venta rápida, consultas) y build release con bundle embebido (`npm run mobile:build:release`, API por `adb reverse` a 127.0.0.1). Detalle, matriz de aceptación y resultados: `docs/qa/ux-redesign-delivery.md`; bitácora: `docs/qa/ux-redesign-progress.md`. No hubo push ni despliegue; los APK originales siguen sin seguimiento.

## 20. Refinamiento final, fotografías y demostración — 2026-11-29

Rama `feature/professional-ux-redesign` (desde `2e20c86`). Se conservó el diseño aprobado; sin rediseño general.

- **Fotografías de calzado:**
  - Colección `productimages`, almacenamiento local por empresa en `MEDIA_DIR` y URL firmadas HMAC con caducidad.
  - Validación por firma binaria y límites de 5 MB, 12 fotos y 64–6000 px.
  - Foto por color y foto principal, sin duplicar por talla.
  - Web: explorador de archivos y arrastrar y soltar, con vista previa, reemplazo y eliminación con confirmación.
  - Android: galería y cámara mediante `expo-image-picker` y `expo-image-manipulator`.
  - Arquitectura en `docs/architecture/photo-storage.md`.
- **Fechas:**
  - Reportes, inicio y PDF agrupan por la zona IANA de la empresa (`Company.timezone`, por omisión `America/Mexico_City`).
  - Los filtros de cliente usan la fecha local (antes UTC).
- **Administración:** Usuarios, Roles (permisos legibles agrupados) y Empresa y sucursales pasan al sistema visual actual (H-16).
- **Hallazgos:**
  - Resueltos: H-13, H-14, H-17 y H-18, y la pluralización.
  - Defecto nuevo corregido: el POS y Calzado solo leían 100 variantes.
- **Demo:**
  - Base sintética persistente y aislada en `.qa-android/demo/data`, con siembra idempotente.
  - 20 modelos, 195 variantes y 37 fotos ilustradas originales.
  - Parada segura con `npm run demo:stop`. Guía en `docs/qa/demo-guide.md`.
- **Pruebas** (actuales, no históricas):
  - 128/128 unitarias e integración, incluidas 10 de fotografías.
  - 32/32 E2E en una ejecución completa.
  - Verificación de fotos en la demo: 10/10, y persisten tras dos reinicios.
- **Seguridad del flujo:** el nombre del APK incluye fecha y hora, y el script se niega a sobrescribir. No hay push ni despliegue.
- **APK vigente:** `.qa-android/release/JAFORA-ERP-v1.0.0-20261129-1736-release.apk` (release con firma de depuración, arm64, SHA-256 `241620c3…eb76`). Un APK previo del mismo día embebía JavaScript de otro proyecto nativo (caché de Metro); se conserva renombrado `-INVALIDO-` y ahora el script lo impide.
- **Pruebas definitivas:** 129/129 unitarias e integración; E2E 31/32 en la ejecución completa final («focused workspaces» en web móvil es intermitente: 3/3 aislada; H-20). Android en dispositivo o emulador: BLOCKED.
- **Evidencias:** `C:\JAFORA-EVIDENCIAS\entrega-final-2026-11-29` (127 capturas, 5 PDF) y `JAFORA-ERP-Evidencias-Finales.zip`.
- **Resultados finales de APK y evidencias:** `docs/qa/final-delivery-2026-11-29.md`.

## 21. Cierre de entrega — 2026-11-30
- **Producción en Render** (servicios existentes; no crear otros):
  - `jafora-api` → `https://jafora-api.onrender.com/api/v1`.
  - `jafora-web` → `https://jafora-web.onrender.com`.
  - La versión publicada es anterior al rediseño (línea `feature/preproduction-hardening`).
  - Plan de actualización: `docs/deployment/render.md`. Requiere push autorizado y acceso al panel.
- **Fotos:** `MEDIA_STORAGE=mongodb` (por omisión en producción sin `MEDIA_DIR`), porque el disco de Render es efímero.
- **Recuperación de contraseña** con Resend:
  - Ya existía y se endureció: respuesta de tiempo constante y registro sin direcciones.
  - Envío real NO VERIFICADO: falta un dominio verificado o confirmar `RESEND_API_KEY` en Render.
- **Pruebas:** 135/135 unitarias e integración; 34/34 E2E.
- **Android:** el APK vigente sigue siendo el de las 17:36.
  - El emulador se bloqueó por memoria del PC; se apagó automáticamente con 309 y 272 MB libres.
  - Validación pendiente en teléfono.
- Detalle en `docs/qa/cierre-2026-11-30.md`; historial en `docs/CHANGELOG.md`.
