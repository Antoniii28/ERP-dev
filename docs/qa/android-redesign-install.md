# Android de QA: instalación y aceptación del rediseño

La app conserva Expo58 / React Native0.88 y el contrato de sesiones/consultas. No es un POS nativo completo: permite login, restauración/refresh/logout, catálogo, stock por sucursal y consultas de ventas/compras/contactos según permisos. El nuevo menú agrupa tareas y conserva Compatibilidad.

## Artefacto
El build QA usa una copia marcada .qa-android/native-<hash>, sin sobrescribir apps/mobile/android ni los APK originales.
Estado en esta versión: PASS, build actual verificado el24/11/2026 en22min (463 tareas). Arquitectura arm64-v8a; variante debug; necesita Metro. El bundle dist-redesign sí aprobó1298 módulos. El APK no se sube a Git ni se acredita como release firmado para producción.
La ruta exacta del proyecto generado está en .qa-android/active-project.json.

El APK debug es un contenedor nativo que carga el JavaScript actual desde Metro. Conserva la huella del17/11; el bundle rediseñado se generó el24/11. El build actual verificó los módulos nativos, sin reescribir un contenedor idéntico. No se presenta como un APK autónomo con la interfaz embebida. Para distribución autónoma quedará pendiente revisar una variante release firmada después de la aceptación física.

SHA-256 del contenedor: 45596b5697a3c13a1d5f2cdb248e2a9517d707d0c42acb3c59ffa31621f4b2c9; 91798785 bytes.

## Preparar la computadora
Desde C:\ERP, conserva dev:demo ejecutándose. La demostración actual usa API4000 y Web5173 en127.0.0.1. Si ya responde, no inicies otra.

Conecta un Android ARM64 por USB, activa opciones de desarrollador/depuración USB y acepta el diálogo del equipo. Comprueba:
```powershell
& "$env:LOCALAPPDATA\Android\Sdk\platform-tools\adb.exe" devices -l
```
Continúa solo con el equipo autorizado en estado device; no se acredita instalación si aparece unauthorized.

## Instalar el contenedor de QA verificado
```powershell
$qaProject = Get-Content .qa-android/active-project.json -Raw | ConvertFrom-Json
$qaApk = Join-Path $qaProject.target 'android\app\build\outputs\apk\debug\app-debug.apk'
& "$env:LOCALAPPDATA\Android\Sdk\platform-tools\adb.exe" install $qaApk
```
Si aparece ALREADY_EXISTS o incompatibilidad de firma, conserva la instalación actual y revisa compatibilidad antes de reemplazarla. No se requiere borrar datos ni desinstalar la app existente para estas instrucciones.

## Conectar con la demo, sin producción
En la computadora, prepara los túneles USB:
```powershell
$demoSession = Get-Content .qa-android/demo/session.json -Raw | ConvertFrom-Json
$demoApiPort = ([uri]$demoSession.apiUrl).Port
& "$env:LOCALAPPDATA\Android\Sdk\platform-tools\adb.exe" reverse "tcp:$demoApiPort" "tcp:$demoApiPort"
& "$env:LOCALAPPDATA\Android\Sdk\platform-tools\adb.exe" reverse tcp:8081 tcp:8081
$env:EXPO_OFFLINE='1'
$env:EXPO_NO_TELEMETRY='1'
npm.cmd run dev:mobile:demo
```
Este launcher comprueba readiness de la demo, permite solo una URL HTTP127.0.0.1 y configura EXPO_PUBLIC_API_URL para Metro. Usa el development client instalado para abrir el servidor local de8081. No uses el endpoint publicado ni cuentas reales para esta aceptación.

Las cuentas aleatorias se leen únicamente en el archivo local ignorado de la demo. No copies secretos a capturas, repositorio o bitácora.

## Lista de aceptación física pendiente
- [ ] Instalar y abrir el paquete en el equipo autorizado; registrar modelo, Android, ABI, fecha y build/hash.
- [ ] Login administrador y vendedor; módulos diferentes por permiso.
- [ ] Cerrar y reabrir la app; restauración y renovación.
- [ ] Consultar modelo/talla/color/SKU y stock de Centro/Plaza contra API aislada.
- [ ] Consultar ventas y compras con importes/estado correctos; no afirmar escritura nativa.
- [ ] Probar error offline y reintento sin borrar refresh por fallo transitorio.
- [ ] Desactivar rol/usuario sintético y comprobar rechazo; logout y revocación.
- [ ] Revisar teclado, legibilidad, targets táctiles y accesibilidad; capturas sin credenciales.

Estado físico actual: BLOCKED. adb devices -l no encontró dispositivos. No se instaló ni manipuló ningún teléfono ni se presentan capturas Web como evidencia nativa.

Metro fue iniciado y comprobado en127.0.0.1:8081/status (packager-status:running). Si continúa respondiendo, utiliza esa instancia; no abras otra. Backend/Web también permanecen activos.
