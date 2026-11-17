# Validación Android de JAFORA

La app usa Expo SDK 58 y React Native 0.88. La configuración fuente está en apps/mobile/app.json y package.json. Las pantallas nativas consultan la misma API y los mismos permisos/empresas que Web.

## Flujos añadidos

- Calzado y variantes: búsqueda por modelo, talla/color, SKU o código y paginación de 25 resultados.
- Existencias por sucursal: selección de empresa/sucursal autorizada, búsqueda y alertas sobre datos actuales de la API; conserva saldos de registros inactivos.
- Compras: consulta del historial, conservando usuarios, empresas, clientes, proveedores, productos, inventario y ventas anteriores.
- Sesiones: un par de tokens en una entrada cifrada de SecureStore, lectura compatible de claves antiguas, renovación compartida, cierre remoto tras expirar access y protección ante respuestas tardías de otra sesión.
- Fallos temporales de red no borran el refresh token. El cierre indica si pudo confirmarse revocación en el servidor.

## Comandos

Desde C:\ERP:

```powershell
npm.cmd run typecheck
npm.cmd run lint
npm.cmd test
npm.cmd run bundle:android
npm.cmd run mobile:prepare:qa
npm.cmd run mobile:build:qa
```

prepare:qa genera un proyecto privado en .qa-android/native-<hash>, con assets/configuración copiados y enlaces a los módulos/código instalados. Un marcador identifica los directorios propios. La carpeta Android existente permanece en su ubicación.

build:qa compila :app:assembleDebug para arm64-v8a con dos workers. JAFORA_ANDROID_ARCHS permite seleccionar explícitamente otra arquitectura o una lista de las admitidas; un build ARM64 no acredita un paquete universal. Es un build de desarrollo, no una firma ni un despliegue productivo. Gradle 9.4.1, JDK 17, plataforma/build-tools 37 y NDK 27.1.12297006 corresponden a las versiones observadas de esta instalación SDK 58. El Android generado previamente en apps/mobile/android conservaba Gradle 9.3.1 y fallaba la comprobación de versión.

En Windows se precarga scripts/expo-windows-glob.mjs exclusivamente al generar la copia de QA. Normaliza patrones absolutos enviados por config-plugins a tinyglobby; no modifica dependencias instaladas. Una prueba usa una jerarquía temporal propia y verifica descubrimiento exacto y resultado vacío en la carpeta inexistente. El resto de operaciones y plataformas conservan su comportamiento.

## Datos de prueba

`npm.cmd run test:serve` crea MongoDB efímero y publica API/Web solo en loopback. Sus cuentas son sintéticas y se recrean en cada inicio: admin@e2e.invalid y seller@e2e.invalid, contraseña SyntheticE2E123. Espera el mensaje de entorno aislado listo.

Para un emulador Android, configura EXPO_PUBLIC_API_URL=http://10.0.2.2:4610/api/v1 antes de iniciar Metro con `npm.cmd run dev:mobile`. Esa dirección apunta al servidor local del host, no al servicio publicado. Las pruebas automáticas de cliente usan fetch simulado; las integraciones usan su propio replica set.

## Estado de validación

El registro actualizado de resultados está en [development-progress.md](development-progress.md) y en el estado de entrega. Un bundle o un build correcto no demuestra interacción correcta en un dispositivo.

La prueba de interfaz nativa de esta sesión quedó BLOCKED: el dispositivo virtual nuevo Jafora_Gate presentó avisos de Pixel Launcher y System UI sin respuesta, y ADB quedó sin autorización antes de instalar JAFORA. Se inspeccionaron capturas del propio emulador y se detuvieron únicamente sus procesos. El emulador anterior no se modificó. Las capturas/logs locales quedan en .qa-android, fuera de Git.

La aceptación nativa pendiente debe verificar login, restauración tras reiniciar, búsqueda de variantes, stock de dos sucursales, cambio/revocación de roles y logout contra el servidor aislado, con un emulador o dispositivo funcional. La entrega de correo y los servicios bancarios/fiscales requieren validaciones externas independientes.

## Diagnóstico retomado — 2026-11-17

El build universal anterior terminó FAIL tras 1 h 6 min: :app:buildCMakeDebug[arm64-v8a], Ninja mkdir de rngesturehandler_codegen. La carpeta generada alcanzaba 260 caracteres. No fue un error TypeScript, JWT ni de conexión con la API. La primera reducción de staging permitió avanzar, pero otra ruta absoluta de shadowNodes volvió a superar el límite (FAIL en 2 min 47 s).

El generador de QA configura buildStagingDirectory dentro de .qa-android/cxx/<hash> y CMAKE_OBJECT_PATH_MAX=240 para acortar también nombres de objetos. Solo modifica su copia marcada de Android. La recompilación ARM64 y su resultado se registran en development-progress.md; no se acredita un paquete universal. Logs locales: .qa-android/build-arm64.log y build-arm64-object-path.log.

Resultado final: PASS ARM64 debug, BUILD SUCCESSFUL in 5m 21s, 463 tareas. Log: .qa-android/build-arm64-final.log. PASS bundle actualizado dist-gate6 (1296 módulos, 2,9 MB). El presupuesto 128 fue insuficiente porque ciertos directorios base ya lo excedían; 240 permitió completar el build. No se verificó un build universal ni instalación nativa.
