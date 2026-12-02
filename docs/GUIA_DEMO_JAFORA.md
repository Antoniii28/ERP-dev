# Guía de demostración de JAFORA ERP

La demostración usa una **base local aislada con datos ficticios**:
- Está en `.qa-android/demo/data` y no se conecta a MongoDB Atlas ni a la empresa real.
- Nada de lo que se haga aquí aparece en producción.

## 1. Encender y apagar
En PowerShell, dentro de `C:\ERP`:
```powershell
npm.cmd run dev:demo        # espera «DEMO READY»
npm.cmd run demo:stop       # apagado ordenado
```
- **Web:** http://127.0.0.1:5173
- **API:** http://127.0.0.1:4000/api/v1

Las dos solo son accesibles desde este equipo.
- `npm.cmd run dev:demo -- --reset` reinicia la demo desde cero, con ventas de fechas recientes. **Borra lo que se haya hecho en la demo.**

## 2. Cuentas de demostración
Las contraseñas temporales están **solo** en `C:\ERP\.qa-android\demo\data\credenciales-demo.json`:
- Ese archivo está excluido de Git y no aparece en el código, los commits ni la bitácora.
- Se generan una vez y se mantienen entre reinicios. Con `--reset` se generan otras.

| Rol | Correo | Puede |
|---|---|---|
| Administrador de la zapatería | admin.demo@jafora.invalid | Todo lo de su empresa: vender, catálogo y fotos, existencias, compras, clientes y proveedores, finanzas, reportes y PDF, usuarios, roles, empresa y sucursales. **No** es administrador de plataforma |
| Vendedor | vendedor.demo@jafora.invalid | Vender, consultar ventas, calzado y existencias, registrar clientes, ver reportes. Sin compras, finanzas ni administración |
| Encargado de inventario | inventario.demo@jafora.invalid | Catálogo y fotos, ajustes y transferencias de existencias, recibir compras, consultar proveedores. No vende |
| Consulta | consulta.demo@jafora.invalid | Solo lectura de ventas, calzado, existencias, compras, clientes, proveedores, finanzas y reportes |

## 3. Datos de la demo
- **Empresa:** «Zapatería Paso Bonito · DEMO», con datos comerciales ficticios y dos sucursales (Centro y Plaza).
- **Calzado:**
  - 20 modelos en 9 categorías: tenis, botas, botines, formales, sandalias, escolar, infantil…
  - 195 variantes por talla y color, con precio y costo.
  - 37 fotografías en 18 modelos. Son ilustraciones originales del proyecto (`scripts/demo-photos.ts`), no imágenes de terceros.
  - 2 modelos sin foto, para mostrar el estado neutro.
- **Contactos:** 8 clientes y 3 proveedores, con contacto de ejemplo.
- **Operación:**
  - unas 150 ventas de los últimos 30 días, varias de hoy, con efectivo, tarjeta y transferencia, algunas con descuento;
  - 2 ventas cerca de medianoche, para mostrar la zona horaria;
  - compras recibidas, una orden parcial y una pendiente, y movimientos de inventario.
- **Finanzas y reportes:** ingresos y gastos generados por las operaciones; los 5 reportes PDF.

## 4. Recorrido recomendado (unos 15 minutos)
1. **Administrador → Inicio:** ventas netas, ticket promedio, «Necesita atención» y modelos más vendidos. Cambia entre Hoy, 7 días y 30 días.
2. **Calzado:**
   - abre «Bota Sierra»: matriz de talla × color por sucursal y fotos por color;
   - muestra Archivar y «Eliminar», que explica por qué no se puede borrar un modelo con ventas.
3. **Vender:**
   - modelo → color (cambia la foto) → talla con pares disponibles;
   - elige cliente, forma de pago y descuento, y cobra;
   - la existencia baja.
4. **Ventas:** abre la venta recién hecha y registra una **devolución parcial**; inventario y finanzas se compensan.
5. **Compras:** recibe la orden pendiente; la existencia sube y se registra el gasto.
6. **Reportes:** Resumen ejecutivo y Ventas en pantalla, y **Exportar PDF**.
7. **Usuarios y Roles:**
   - crea un usuario: empresa, rol, contraseña y confirmación;
   - intenta desactivar el rol Administrador: JAFORA lo impide para no quedarse sin administradores.
8. **Vendedor:** cierra sesión y entra como vendedor. Solo ve Inicio, Vender, Ventas, Calzado, Existencias, Clientes y Reportes.
9. **Sesiones simultáneas:** entra con la misma cuenta en otro navegador y en Android; ninguna sesión cierra a la otra. En el menú de la cuenta está «Cerrar sesión en otros dispositivos».

## 5. Android con la demo
La demo vive en el PC, así que el teléfono la alcanza **por USB**:
1. Instala el APK de demostración `…-demo-usb.apk` de `C:\ERP\.qa-android\release`. **No** es el de producción.
2. Activa la depuración USB, conecta el teléfono y ejecuta:
   ```powershell
   & "$env:LOCALAPPDATA\Android\Sdk\platform-tools\adb.exe" reverse tcp:4000 tcp:4000
   ```
3. Entra con una de las cuentas de la demo y recorre Inicio, Calzado (fotos, todas las tallas y existencias), Vender, Ventas, Clientes y Más.

El APK de **producción** (`…-produccion.apk`) se conecta a la API pública y no ve la demo.

## 6. Mostrar la demo por Internet (no configurado)
Para que el equipo entre desde sus casas habría dos opciones:
- una empresa de demostración **dentro de producción**;
- un servicio de demostración aparte en Render.

La primera mezcla datos ficticios con la base real (reportes de plataforma, respaldos, riesgo de confundir ventas). La segunda tiene costo.

**Ninguna está activada.** Requieren la autorización del propietario.
