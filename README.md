# JAFORA ERP

ERP multiempresa para pequeños comercios, en adaptación a una zapatería. Monorepo con API Express/Mongoose, Web React/Vite y Android Expo/React Native.

## Requisitos
- Node.js 22.16 o posterior (CI usa la rama 22 de .nvmrc).
- MongoDB con replica set para transacciones comerciales.
- npm y el lockfile del repositorio.

## Instalar y comprobar
En Windows PowerShell usa npm.cmd si la política local bloquea npm.ps1. No cambies la política de ejecución para ejecutar el proyecto.

```powershell
npm.cmd ci
npm.cmd run typecheck
npm.cmd run lint
npm.cmd test
npm.cmd run build
```

El typecheck incluye móvil. El build raíz ejecuta los scripts disponibles; la API corre TypeScript con tsx. El bundle Android se verifica aparte:

```powershell
npm.cmd run bundle:android
npm.cmd run test:e2e
```

E2E inicia exclusivamente una API/Web en loopback y MongoDB efímero, con datos sintéticos. Nunca usa MONGODB_URI del entorno del usuario. Requiere Chromium: `npm.cmd exec -- playwright install chromium`.

## Desarrollo
Copia .env.example a .env, sin guardar secretos en Git. Configura MONGODB_URI con un replica set local o un entorno de desarrollo autorizado. `npm.cmd run db:memory` inicia uno efímero e imprime su URI; úsala en otra terminal antes de iniciar API/Web con `npm.cmd run dev`.
Sin secretos configurados, desarrollo genera secretos aleatorios por proceso; reiniciar exige autenticarse de nuevo. Producción exige secretos privados distintos y MongoDB configurado.
Web: http://localhost:5173. API: http://localhost:4000/api/v1. Health y readiness: /health y /health/ready bajo ese prefijo.

## Seguridad y administración
La cuenta inicial se crea mediante POST /auth/bootstrap. En producción requiere BOOTSTRAP_TOKEN y la cabecera X-Bootstrap-Token; no expongas el servicio antes de aprovisionarlo.
Las cuentas empresariales necesitan companyId. Una cuenta sin empresa solo puede actuar como administrador global explícito; la ausencia de empresa no concede acceso global por sí sola.
La asignación de roles está limitada por empresa y permisos delegables. Logout, cambios administrativos de credenciales y reset revocan sesiones. Cada nuevo login reemplaza la sesión anterior del usuario.
Los tokens anteriores al endurecimiento de noviembre de 2026 requieren nuevo inicio de sesión. No se modifican automáticamente cuentas heredadas; existe una operación explícita de plataforma para asignarles empresa y roles.
La recuperación necesita un proveedor de correo configurado; HTTP 200 no demuestra entrega.

## Estado y continuidad
Las fases 1–4 están implementadas y tienen gates locales registrados: seguridad, catálogo de variantes, inventario/comercio y reportes. La fase 5 añade consultas móviles y sesiones robustas; la fase 6 consolida validación y entrega. La aceptación en dispositivo Android y la entrega real de correo siguen pendientes. El diseño es aditivo y conserva documentos heredados.
- [Progreso y evidencia](docs/qa/development-progress.md)
- [Diseño de zapatería](docs/architecture/shoe-store-design.md)
- [Validación Android](docs/qa/android-validation.md)
- [Seguridad de dependencias](docs/qa/dependency-security.md)
- [Contexto y protocolo](docs/CONTEXTO_MAESTRO_JAFORA_ERP.md)

No hay despliegue productivo autorizado. Los APK heredados no forman parte de esta entrega; SDK 58 requiere un nuevo build nativo y validación en dispositivo.

## Demostración local de zapatería

Ejecuta npm.cmd run dev:demo. Crea un replica set MongoDB nuevo, datos ficticios y cuentas con contraseñas aleatorias. Usa únicamente loopback: API 4000 y Web 5173; si están ocupados busca el siguiente puerto libre sin detener servicios ajenos. La URL elegida y las credenciales de esa ejecución quedan solo en .qa-android/demo/session.json, ignorado por Git. No comparte base de datos con E2E ni producción y no envía correo.

El proceso debe permanecer abierto para conservar esta demostración. Al detenerlo se pierden sus datos; una nueva ejecución crea otra base y otras contraseñas. No inicies otra instancia si ya está disponible.

## Rediseño y entrega Web/Android — noviembre2026

La navegación prioriza tareas de tienda. Clientes, proveedores, compras y finanzas tienen accesos enfocados; Herramientas anteriores conserva /operations y /commercial. El POS muestra artículos y carrito juntos en escritorio; el catálogo mantiene su edición en una sección desplegable.

Reportes conserva descarga PDF y añade vista previa, cinco tipos, identidad empresarial, filtros y paginación. Sus límites de detalle están impresos; el resumen abarca todos los documentos del filtro.

- [Diagnóstico de superficies](docs/qa/redesign-diagnosis.md)
- [Entrega, SMART, WBS y cinco hitos](docs/qa/redesign-delivery.md)
- [Capturas antes/después](docs/evidence/redesign-20261124/README.md)
- [Instalación y aceptación Android](docs/qa/android-redesign-install.md)

Android QA necesita Metro: npm.cmd run dev:mobile:demo enlaza exclusivamente con la demo local. La compilación y aceptación física se informan por separado. El runner npm.cmd run test:e2e ejecuta cada navegador con su propia API/base efímera, conservando el límite real de autenticación.
