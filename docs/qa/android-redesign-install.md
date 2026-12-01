# Android — Instalación y conexión del APK (release autónomo)

Actualizado: 2026-12-01. Rama `feature/professional-ux-redesign`.

## APK vigente para teléfono (producción)
| Dato | Valor |
|---|---|
| Archivo | `C:\ERP\.qa-android\release\JAFORA-ERP-v1.0.0-20261130-2246-produccion.apk` |
| Tamaño | 53 225 676 bytes (50,8 MB) |
| SHA-256 | `e74945449f3bd225b1d67ac0f956f49569078b3dbe0e8e1598668ee01eff9abc` |
| Paquete / versión | `com.jafora.mobile` · 1.0.0 (versionCode 1) · minSdk 24 · targetSdk 36 |
| Arquitectura | `arm64-v8a` (teléfonos) y `x86_64` (emulador, sin traducción ARM) |
| API embebida | **`https://jafora-api.onrender.com/api/v1`**, la misma que la web. Es la única del bundle: no hay direcciones locales |
| Seguridad de red | `cleartextTrafficPermitted=false`, sin excepciones: solo HTTPS, con los certificados del sistema |
| Firma | **Clave de depuración** (v2, `CN=Android Debug`): sirve para instalarla directamente; no es apta para Google Play |
| Compilación | `npx tsx scripts/prepare-android-qa.ts --build --release` (el destino `production` es el predeterminado). Opcional: `JAFORA_ANDROID_ARCHS=arm64-v8a,x86_64` |

**Verificación en teléfono físico (2026-12-01): PASS.** El propietario instaló este APK en su teléfono e inició sesión con su cuenta de la web. Lo informó el propietario; no se registraron capturas ni datos de la cuenta.

### Por qué fallaba el inicio de sesión («No hay conexión con JAFORA»)
- Los APK `…-20261129-1736-release.apk` y anteriores del rediseño se compilaron para la **demo local**, con la API `http://127.0.0.1:4000/api/v1`.
- En un teléfono, `127.0.0.1` es **el propio teléfono**, donde no hay ninguna API. La conexión se rechaza y la app muestra «No hay conexión».
- La causa estaba en el script: cualquier release sin variable quedaba apuntando a esa dirección local. Ahora el destino predeterminado es **producción**.
- La demo local por USB pide `JAFORA_ANDROID_TARGET=demo` explícitamente, y el emulador `JAFORA_ANDROID_TARGET=emulator`.
- **Mensajes de la app:**
  - «No hay conexión con JAFORA (servidor)»: falla de red.
  - «Correo o contraseña incorrectos»: 401.
  - «JAFORA tardó demasiado…»: el servidor gratuito de Render está despertando. El inicio de sesión espera hasta 75 s y avisa a los 5 s.

### Instalar en tu teléfono
1. Copia el APK al teléfono por USB, correo o Drive, ábrelo y permite «Instalar apps desconocidas».
2. **Si ya tienes JAFORA instalada:**
   - Si viene de tus APK originales (otra firma), Android rechazará la actualización. Desinstala primero la app; solo se borra la sesión guardada en el teléfono.
   - Si viene del APK `…-1736` (misma firma de depuración), se actualiza encima.
3. Abre JAFORA e ingresa con tu cuenta de la web. La primera vez después de un rato sin uso puede tardar hasta un minuto mientras el servidor despierta.

### APK de demostración (solo con el PC)
`…-20261129-1736-release.apk` (SHA-256 `241620c3…eb76`) apunta a `127.0.0.1` y **solo funciona con la demo local por USB** (`adb reverse`). **No sirve para usar JAFORA real en el teléfono.**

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
