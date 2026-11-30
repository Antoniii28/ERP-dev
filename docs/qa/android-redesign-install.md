# Android — Instalación y conexión del APK (release autónomo)

Actualizado: 2026-11-30. Rama `feature/professional-ux-redesign`.

## APK vigente
| Dato | Valor |
|---|---|
| Archivo | `C:\ERP\.qa-android\release\JAFORA-ERP-v1.0.0-20261129-1736-release.apk` |
| Tamaño | 30 315 336 bytes (28,9 MB) |
| SHA-256 | `241620c37cc919cddf1264ed506489c64033d42794cc540dc18e7b42a4b5eb76` |
| Paquete / versión | `com.jafora.mobile` · 1.0.0 (versionCode 1) · minSdk 24 · targetSdk 36 |
| Arquitectura | `arm64-v8a` (teléfonos actuales). No incluye `x86_64`, así que no se instala en el emulador x86 |
| Tipo / firma | **Release** firmado con la **clave de depuración** (esquema v2, `CN=Android Debug`). Apto para demostración e instalación directa; **no** es una versión comercial ni apta para Google Play |
| Bundle | JavaScript (Hermes) **embebido**, idéntico al generado: no depende de Metro. Origen verificado por sourcemap: código de este proyecto, incluida la gestión de fotos |
| API embebida | `http://127.0.0.1:4000/api/v1` (loopback). HTTP sin cifrar solo hacia `127.0.0.1`/`localhost`; cualquier otro destino exige HTTPS |
| Permisos | Internet, cámara (se pide solo al pulsar «Tomar foto»), almacenamiento con `maxSdkVersion=32` (Android 12 o anterior) y los de la plantilla Expo. Respecto al APK anterior solo se añadió **CAMERA** |

**APK que no debes instalar** (se conservan; no se sobrescribió ninguno):
- `…-1312-release-INVALIDO-bundle-antiguo.apk`: la caché de Metro embebió JavaScript de otro proyecto nativo. Detalles en `LEEME-APK-INVALIDO.txt`.
- `…-1413-release.apk` y `…-1438-release.apk`: válidos, pero superados (no incluyen el aviso «Foto de otro color» ni los textos corregidos de Android).
- Tus APK originales `C:\ERP\JAFORA-ERP.apk` y `C:\ERP\JAFORA-ERP-final.apk` están intactos.

## Configuración del backend
- La app usa la URL definida al compilar (`EXPO_PUBLIC_API_URL`). Con la demo local es `http://127.0.0.1:4000/api/v1`; el teléfono llega a ella por USB mediante `adb reverse`.
- Para un servidor real, compila con una URL **HTTPS**:
```powershell
$env:EXPO_PUBLIC_API_URL='https://<servidor>/api/v1'
npx tsx scripts/prepare-android-qa.ts --build --release
```
- Sin HTTPS el script se detiene, salvo para direcciones de loopback.
- Las fotografías se piden a la misma API (`/api/v1/media/...`) con enlaces firmados; no hace falta configurar nada más.

## Instalar en un teléfono Android (USB)
1. En el teléfono, activa **Opciones de desarrollador → Depuración USB** y conéctalo. Acepta la huella del equipo.
2. En PowerShell, dentro de `C:\ERP`:
```powershell
$adb = "$env:LOCALAPPDATA\Android\Sdk\platform-tools\adb.exe"
& $adb devices        # el teléfono debe aparecer como "device"
& $adb install -r .qa-android\release\JAFORA-ERP-v1.0.0-20261129-1736-release.apk
```
Si tienes una versión anterior firmada con otra clave, Android rechaza la actualización (`INSTALL_FAILED_UPDATE_INCOMPATIBLE`). Desinstala primero la app desde el teléfono; solo se borra la sesión local.

## Conectar con la demo local (sin exponer servicios a la red)
```powershell
npm.cmd run dev:demo                 # espera «DEMO READY»
& $adb reverse tcp:4000 tcp:4000     # túnel USB hacia la API local
```
Las credenciales sintéticas están en `.qa-android\demo\session.json` (local; excluido de git y del ZIP) y cambian en cada inicio de la demo.

## Estado de la validación
| Verificación | Estado |
|---|---|
| Compilación release, firma, ABI, permisos y bundle embebido | **PASS** (`aapt`, `apksigner` y SHA-256 del bundle dentro del APK = bundle generado) |
| Código de fotografías presente en el bundle (sourcemap) | **PASS** |
| Tipos (`tsc`) y lint del código Android | **PASS** |
| Variante para emulador `JAFORA-ERP-v1.0.0-20261129-1546-emulator-qa.apk` (x86_64, API `10.0.2.2`; SHA-256 `98a7bc1c…1201`, 30 825 784 bytes) | **PASS**: compilación, firma v2 y bundle verificado |
| Emulador: instalación y apertura sin Metro; pantalla de acceso y validación de campos vacíos | **PASS** (`15-android/01`, `02`) |
| Emulador (2.º intento, tras cerrar aplicaciones; emulador de 1,25 GB y demo solo con API): inicio de sesión del Administrador, Inicio con datos reales y filtro «Hoy», Calzado con miniaturas y foto del color en el detalle | **PASS** (`15-android/03`–`08`) |
| Emulador: carga desde la galería, venta, Ventas, Más, sin conexión, Vendedor | **BLOCKED**: la memoria libre del PC volvió a bajar a unos 170 MB y el emulador quedó `offline`; un tercer intento no pudo ni iniciar sesión |
| Hallazgo en emulador: «1 órdenes de compra por recibir» y «variantes en o bajo mínimo» en Android | Corregido en el APK de las 17:36 (no se volvió a comprobar en el emulador) |
| 30/11, intento 1: APK vigente **1736** (arm64) en el emulador, con traducción ARM y 1,25 GB | Instalación **PASS** (`Success`, ABI arm64-v8a). Apertura **NO VERIFICADO**: el sistema del emulador se saturó (ANR) y el vigilante de memoria lo apagó con 309 MB libres en el PC (`15-android-apk-1736`) |
| 30/11, intento 2: variante `…-20261130-0024-emulator-qa.apk` (x86_64, mismo código móvil que el 1736, SHA-256 `3d7598d3…e069`), con 1 GB y Google Fotos desactivado | Pantalla de acceso y validación **PASS**. El inicio de sesión quedó en «Ingresando…» y el vigilante apagó el emulador con 272 MB libres (`15-android-x86-0024`). No se repitió más |
| `adb reverse` en el emulador de este equipo | **BLOCKED** (acepta la conexión pero no transmite datos; ver la auditoría anterior) |
| Teléfono físico | **BLOCKED**: no hay dispositivo conectado |

## Lista de aceptación en el teléfono (pendiente del propietario)
- [ ] Instalar y abrir; anotar modelo, versión de Android y SHA-256 del APK.
- [ ] Iniciar sesión como Administrador y como Vendedor; comprobar las pestañas según permisos.
- [ ] Calzado: miniaturas; al cambiar de color cambia la foto; aviso «Foto de otro color» cuando corresponda.
- [ ] Fotografías (Administrador): «Elegir de la galería» → vista previa → color → «Subir fotografía». La foto debe aparecer en la web (Calzado).
- [ ] «Tomar foto»: el permiso de cámara se pide en ese momento; si lo rechazas, aparece un aviso y puedes usar la galería.
- [ ] Vendedor: ve las fotos pero no tiene botones para agregar ni eliminar.
- [ ] Vender: modelo → color → talla → Cobrar; la venta aparece en la web (`/sales`) y la existencia se descuenta.
- [ ] Desconectar el cable: aviso «Sin conexión» y botón Reintentar. Cerrar y reabrir: la sesión se restaura.
