# Manual de usuario — JAFORA ERP (zapatería)

## Entrar
Abre la dirección de JAFORA, escribe tu correo y contraseña y pulsa **Ingresar a JAFORA**. Arriba eliges empresa y sucursal; el menú solo muestra lo que tu rol permite.

### Olvidé mi contraseña
1. En la pantalla de acceso pulsa **¿La olvidaste?**, escribe tu correo y pulsa **Enviar enlace de recuperación**. El mensaje es el mismo exista o no la cuenta, para no revelar qué correos están registrados.
2. Abre el correo «Restablece tu contraseña de JAFORA ERP». El enlace sirve **una sola vez** y caduca en **30 minutos**.
3. Escribe la nueva contraseña dos veces (mínimo 8 caracteres) y pulsa **Actualizar contraseña**. Las sesiones abiertas en otros equipos o en Android se cierran: vuelve a entrar con la nueva contraseña.
4. Si el enlace caducó o ya se usó, solicita uno nuevo. Solo se permiten 5 solicitudes cada 15 minutos.
5. En Android, la recuperación se hace desde JAFORA Web; después entra en la app con la nueva contraseña.

Si el correo no llega, revisa la carpeta de spam. Si sigue sin llegar, el administrador debe comprobar la configuración de Resend (`docs/deployment/render.md`, §5).

## Menú
| Grupo | Pantallas |
|---|---|
| Operación | **Inicio** (indicadores y pendientes), **Vender** (punto de venta), **Ventas** (historial, devoluciones, comprobantes) |
| Inventario | **Calzado** (modelos, tallas, colores y fotos), **Existencias** (pares por sucursal, ajustes y transferencias) |
| Abastecimiento | **Compras** (órdenes, recepción, cancelación), **Proveedores** |
| Gestión | **Clientes** (con seguimiento), **Finanzas** (ingresos y gastos), **Reportes** (5 PDF) |
| Administración | **Empresa y sucursales**, **Usuarios**, **Roles y permisos** |

## Fotografías de productos
**Formatos:** JPG, PNG o WebP, hasta 12 por modelo. Las fotos grandes se reducen automáticamente (máximo 1600 px) y el servidor rechaza archivos que no sean imágenes reales.

### En la computadora
1. **Calzado → Nuevo modelo**. En **Fotografías**, pulsa **Elegir archivos…** para abrir el explorador de Windows y escoge una o varias imágenes de cualquier carpeta, o arrástralas al recuadro punteado.
2. Revisa las vistas previas. La primera será la **principal**; quita la que no quieras con ✕.
3. Pulsa **Guardar modelo**: las fotos se suben al guardar.

Para un modelo existente, ábrelo en **Calzado** y usa la sección **Fotografías**:
- **Color**: asigna la foto a un color. En Vender, al elegir ese color se muestra su foto.
- ★ **Usar como principal**: será la miniatura del modelo.
- ↻ **Reemplazar**: elige otro archivo; se conservan el color y el orden.
- 🗑 **Eliminar**: pide confirmación y borra solo la foto, nunca el modelo, sus tallas ni sus existencias.

**Permisos:** ver requiere *Consultar modelos*; subir requiere *Registrar* o *Editar*; reemplazar, eliminar o cambiar la principal requiere *Editar precios, variantes y fotografías*.

### En Android
1. **Calzado** → toca el modelo → **Fotografías**.
2. **Elegir de la galería** (selector del sistema; no da acceso a todas tus fotos) o **Tomar foto** (pide permiso de cámara solo en ese momento).
3. Revisa la vista previa, indica el color y pulsa **Subir fotografía**.
4. **Principal** y **Eliminar** (con confirmación) aparecen si tu rol lo permite.

Las fotos que subas desde la web se ven en Android y al revés.

## Archivar o eliminar un modelo
En **Calzado**, selecciona el modelo; en su encabezado están **Archivar** y **Eliminar**. Los productos del registro anterior tienen los mismos botones en *Registro anterior de productos y contactos*.

- **Archivar** (requiere *Editar precios, variantes y fotografías*):
  - Oculta el modelo del punto de venta y de la lista «Activos».
  - Ventas, compras, existencias, fotos y reportes **no cambian**.
  - Lo encuentras con el filtro **Inactivos** y lo recuperas con **Reactivar**.
- **Eliminar** (requiere el permiso sensible *Eliminar productos sin historial*):
  - Antes de borrar, JAFORA revisa el modelo.
  - **Si no tiene historial** (ventas, compras, órdenes, movimientos, transferencias ni existencias), pide confirmación. Después lo borra definitivamente junto con sus variantes y fotografías y lo deja registrado en la bitácora.
  - **Si tiene historial**, no se puede borrar, para que los comprobantes y reportes sigan siendo correctos. JAFORA explica el motivo (por ejemplo, «9 ventas, 6 compras») y ofrece **Archivar en su lugar**.
- El administrador inicial (`*`) tiene ambos permisos. A otros roles se les otorga *Eliminar productos sin historial* en **Roles y permisos**; solo lo puede otorgar quien ya lo tiene.

## Archivar o eliminar clientes y proveedores
Abre el cliente o proveedor (**Clientes** o **Proveedores** → **Editar**). Abajo está **Mantenimiento del registro**:
- **Archivar / Reactivar** (permiso de edición):
  - Lo oculta de las listas activas y no permite usarlo en ventas, compras u órdenes nuevas.
  - Su historial no cambia. Lo encuentras en el filtro **Inactivos**.
- **Eliminar definitivamente** (permiso sensible *Eliminar clientes/proveedores sin historial*):
  - Solo es posible si no tiene ventas ni seguimientos, en el caso de un cliente, o compras ni órdenes, en el de un proveedor.
  - Pide confirmación y es **permanente**.
  - Si tiene historial, JAFORA explica el motivo (por ejemplo, «7 ventas y 1 seguimiento») y ofrece **Archivar en su lugar**.

## Dar de alta usuarios
1. En **Usuarios**, pulsa **Nuevo usuario**.
2. Si administras la plataforma, elige primero la **empresa**. Solo verás los roles de esa empresa.
3. Si la empresa todavía no tiene roles, pulsa **Crear roles base para esta empresa**. Se crean «Administrador de empresa», «Vendedor», «Encargado de inventario» y «Consulta». Las empresas nuevas ya nacen con ellos.
4. Escribe la contraseña dos veces (**Contraseña** y **Confirmar contraseña**, mínimo 8 caracteres). El ojo la muestra u oculta. Si no coinciden, aparece «Las contraseñas no coinciden» y no se guarda.
5. Marca al menos un rol. Un **Administrador de empresa** administra solo su empresa: no es administrador de plataforma.

## Eliminar usuarios, sucursales o empresas
- En el panel de edición, **Mantenimiento del registro → Eliminar definitivamente**.
- Solo se permite si no hay historial:
  - **Usuario:** sin ventas, compras, movimientos ni fotos a su nombre.
  - **Sucursal:** sin documentos, movimientos, finanzas ni existencias.
  - **Empresa:** vacía.
- Si no se puede, JAFORA explica por qué. Usa **Desactivar** (usuarios) o desmarca **activa** (empresa o sucursal), y la información se conserva.

## Usuarios y roles: protección de la administración
JAFORA impide quedarse sin nadie que administre la empresa:
- No se puede desactivar al último administrador ni cambiarle el rol, ni desactivar o recortar el rol que administra, si con eso nadie quedaría con permisos para editar usuarios y roles.
- Tampoco puedes desactivar tu propia cuenta ni quitarte esos permisos. Lo hace otro administrador.
- La pantalla explica el motivo. El intento queda registrado en la bitácora.

## Vender (punto de venta)
1. Elige la sucursal.
2. Busca el modelo por nombre, SKU o código de barras, o reconócelo por la foto.
3. Elige color y talla; se muestran los pares disponibles en la sucursal.
4. Agrega al carrito, ajusta la cantidad, el cliente y el descuento autorizado, y cobra con el método de pago.
5. Imprime o consulta el comprobante. El inventario se descuenta automáticamente.

## Reportes
**Reportes** → tipo (Resumen ejecutivo, Ventas, Compras, Inventario, Finanzas) → periodo y sucursal → **Vista previa** → **Descargar PDF**.

- Las fechas corresponden a la zona horaria de la empresa, configurable en **Empresa y sucursales**.
- El «flujo neto» (ingresos menos gastos registrados) **no** es utilidad contable.
