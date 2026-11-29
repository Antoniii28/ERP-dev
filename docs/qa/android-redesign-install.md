# Android — Instalación y conexión del APK rediseñado (release autónomo)

Actualizado: 2026-11-28. Rama `feature/professional-ux-redesign`.

## Artefacto
- **APK release**: `C:\ERP\.qa-android\release\JAFORA-ERP-redesign-20261129-release.apk`. La ruta y el SHA-256 vigentes están en `.qa-android\release\latest.json`.
- Arquitecturas: `arm64-v8a` (teléfonos) y `x86_64` (emulador). Paquete `com.jafora.mobile`, nombre visible «JAFORA ERP».
- El bundle JavaScript va **embebido**: la app **no depende de Metro**.
- API embebida: `http://127.0.0.1:4000/api/v1`. La configuración de red permite HTTP sin cifrar **solo** hacia `127.0.0.1` y `localhost`, pensado para usarse por USB con `adb reverse`. Cualquier otro destino exige HTTPS.
- Firma: clave de depuración del proyecto generado. Sirve para demostración e instalación directa; **no** es apta para Google Play.
- Los APK originales `C:\ERP\JAFORA-ERP.apk` y `C:\ERP\JAFORA-ERP-final.apk` no se modificaron.

Regenerar (≈50 min la primera vez; 3 min si solo cambia JavaScript):
```powershell
cd C:\ERP
$env:JAFORA_ANDROID_ARCHS='arm64-v8a,x86_64'
$env:EXPO_PUBLIC_API_URL='http://127.0.0.1:4000/api/v1'
npm.cmd run mobile:build:release
```

## Instalar en un teléfono Android (USB)
1. En el teléfono, activa **Opciones de desarrollador → Depuración USB** y conecta el cable. Acepta la huella del equipo.
2. En PowerShell, en `C:\ERP`:
```powershell
$adb = "$env:LOCALAPPDATA\Android\Sdk\platform-tools\adb.exe"
& $adb devices                      # debe aparecer el equipo como "device"
& $adb install -r .qa-android\release\JAFORA-ERP-redesign-20261129-release.apk
```
Si ya tienes instalado un APK anterior con otra firma, Android rechaza la actualización (`INSTALL_FAILED_UPDATE_INCOMPATIBLE`). En ese caso desinstala primero la app anterior **desde el teléfono**; esto borra solo la sesión local de la app.

## Conectar con la demo local (sin exponer servicios)
1. Mantén la demo corriendo: `npm.cmd run dev:demo` (API 4000 y Web 5173, solo loopback; la API escucha en `127.0.0.1` y `::1`).
2. Crea el túnel USB y abre la app:
```powershell
& $adb reverse tcp:4000 tcp:4000
```
3. Inicia sesión con las cuentas sintéticas de `.qa-android\demo\session.json` (archivo local e ignorado). Cada reinicio de la demo genera contraseñas nuevas.

## Resultado de la validación en emulador (2026-11-28)
| Verificación | Estado | Evidencia |
|---|---|---|
| Instala y abre sin Metro (x86_64, Android 16/API 36) | PASS | `docs/evidence/ux-redesign-20261128/android/01-login.png` |
| Pantalla de inicio de sesión rediseñada | PASS | Igual |
| Mensaje comprensible ante falta de conexión | PASS | `02-error-conexion.png` |
| Defecto encontrado y corregido: Expo Router no incluía las rutas en el bundle release («Unmatched Route») porque `src` era una junction | PASS tras la corrección | `scripts/prepare-android-qa.ts` copia `src` real en modo release |
| Inicio de sesión y pestañas con datos a través de `adb reverse` | **BLOCKED** | En este equipo el túnel acepta la conexión en el emulador pero no transmite datos (la API responde 200 desde el PC y desde el emulador vía 10.0.2.2). No se relajó la configuración de red para evitarlo. |
| Teléfono físico | **BLOCKED** | No hay dispositivo conectado |

## Lista de aceptación pendiente (teléfono físico)
- [ ] Instalar, abrir y registrar modelo, versión de Android y SHA-256 del APK.
- [ ] Iniciar sesión como administrador y como vendedor; verificar las pestañas por permiso (el vendedor no ve Compras ni Proveedores).
- [ ] Inicio: periodo Hoy/7/30 días y sucursal.
- [ ] Vender: buscar modelo → color → talla → Cobrar; confirmar la venta en JAFORA Web (`/sales`) y la existencia descontada.
- [ ] Calzado: matriz de tallas por sucursal.
- [ ] Cerrar y reabrir la app (restauración de sesión); cerrar sesión.
- [ ] Desconectar el cable: aviso «Sin conexión» y botón Reintentar.
