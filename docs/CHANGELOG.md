# Registro de cambios — JAFORA ERP

Rama de trabajo: `feature/professional-ux-redesign`. Fechas en hora de Ciudad de México.

## 2026-12-02 — Sesiones simultáneas y demostración
- **Varias sesiones por cuenta.** Colección `sessions` con una sesión por dispositivo o navegador; el identificador (`sid`) va dentro de los tokens.
  - **Refresh token:** se guarda como hash, se **rota** en cada renovación y se valida en su propia sesión.
  - **Reutilización:** si se usa un refresh token ya rotado, se revoca esa sesión. Excepción: una carrera entre pestañas en los 30 s siguientes a la rotación, que no revoca.
  - **Cierre de sesión:** solo cierra el dispositivo actual.
  - **Endpoints nuevos:**
    - `GET /auth/sessions`;
    - `DELETE /auth/sessions/:id`;
    - `POST /auth/sessions/revoke-others`;
    - `POST /users/:id/sessions/revoke` (administración).
  - **Cierre de todas las sesiones:** al cambiar la contraseña (también por recuperación), desactivar la cuenta, cambiar sus roles o asignarle empresa.
  - **Migración:** los refresh tokens anteriores se migran una sola vez, así que nadie pierde la sesión al desplegar.
  - **Interfaz web:** «Cerrar sesión en otros dispositivos» en el menú de la cuenta y «Cerrar todas sus sesiones» en el panel del usuario.
- **Demo:** contraseñas y claves de sesión estables por base, guardadas solo en `.qa-android/demo/data/` (fuera de Git). Guía en `docs/GUIA_DEMO_JAFORA.md`.

## 2026-12-01 — Cierre: eliminación segura de usuarios, sucursales y empresas; paginación Android
- **Usuarios:** eliminación definitiva con el permiso sensible `users.delete`.
  - Solo procede para cuentas **sin actividad registrada** a su nombre: ventas, compras, órdenes, movimientos, transferencias, seguimientos ni fotos.
  - Nunca la propia cuenta, el último administrador de la empresa ni el último de plataforma.
  - Con actividad responde 409 y recomienda desactivar.
  - La bitácora se conserva; se registra `user.delete` con usuario y correo.
- **Sucursales** (`branches.delete`) **y empresas** (solo plataforma): eliminación solo si no tienen nada relacionado.
  - Si tienen información, responde 409 y recomienda desactivar. **Sin cascada.**
  - Al eliminar una empresa vacía se borran también sus roles, que son configuración sin historial.
- **Interfaz:** «Mantenimiento del registro», con explicación del bloqueo, en los paneles de usuario, empresa y sucursal.
- **Roles base:** «Administrador de empresa» incluye `users.delete` y `branches.delete` en empresas nuevas.
- **Android:** Vender y Calzado cargan **todas** las páginas de existencias y modelos (antes solo 100).

## 2026-12-01 — Android: conexión con la API de producción
- **Causa del error «No hay conexión con JAFORA» en el teléfono:**
  - Los APK de release del rediseño se compilaban siempre para la demo local, con `http://127.0.0.1:4000/api/v1`.
  - En un teléfono esa dirección es el propio teléfono.
- **`scripts/prepare-android-qa.ts`:**
  - Nuevo destino `production`, el predeterminado: toma la API HTTPS del propio cliente móvil, que es la única fuente.
  - En producción no hay excepciones de tráfico sin cifrar.
  - Verifica que el bundle contenga la URL esperada y ninguna API local.
  - La demo por USB y el emulador exigen elegirse explícitamente (`JAFORA_ANDROID_TARGET=demo` o `emulator`).
- **Cliente móvil:**
  - El inicio de sesión y la comprobación de salud esperan hasta 75 s, porque el servicio gratuito de Render tarda en despertar.
  - El aviso «Conectando con el servidor…» aparece a los 5 s.
  - El mensaje sin conexión indica el servidor; el de 401 es «Correo o contraseña incorrectos».
- **Nuevo APK:** `JAFORA-ERP-v1.0.0-20261130-2246-produccion.apk` (`arm64-v8a` + `x86_64`).

## 2026-11-30 — Auditoría de zapatería: alta de usuarios y confirmación de contraseña
- **Defecto corregido: no se podía crear un administrador de empresa.**
  - Causa: las empresas nacían sin roles y el único «Administrador» era el global de plataforma (`*`), que la API rechaza con razón para usuarios de empresa.
  - Ahora cada empresa nueva nace con 4 roles base («Administrador de empresa», «Vendedor», «Encargado de inventario», «Consulta»), sin `*`.
  - Para empresas existentes hay `POST /roles/base` y el botón «Crear roles base para esta empresa».
- **Defecto corregido:** se podía crear un usuario de empresa sin roles. Ahora la API y el formulario exigen al menos uno.
- **Formulario de usuarios:** ya no ofrece el rol global para usuarios nuevos; pide elegir primero la empresa.
- **Confirmar contraseña:** en el alta y edición de usuarios y en restablecer contraseña.
  - Botón para mostrar u ocultar; mensaje «Las contraseñas no coinciden».
  - La confirmación no se envía a la API.
- **Pluralización:** «1 par» en el historial de contactos y en Compras.
- **Herramientas de QA:**
  - `scripts/qa-server.ts`: entorno vacío y aislado.
  - `scripts/qa-zapateria.ts`: recorrido de zapatería con navegador. Informe en `docs/qa/auditoria-zapateria-2026-11-30.md`.

## 2026-11-30 — Segunda etapa: clientes y proveedores
- **Archivar y reactivar.** Botones en el panel de cada cliente o proveedor, bajo «Mantenimiento del registro».
  - Usan el permiso `*.update` y la ruta existente `PATCH {isActive}`.
  - La API ya impedía usar registros archivados en ventas, compras y órdenes nuevas, y los excluye de las listas de selección.
- **Eliminar definitivamente:** permisos nuevos y sensibles `customers.delete` y `suppliers.delete`.
  - Solo procede **sin historial**:
    - **Cliente:** sin ventas (`Sale.customerId`) ni seguimientos (`CrmInteraction.customerId`).
    - **Proveedor:** sin compras (`Purchase.supplierId`, que incluye las recepciones) ni órdenes de compra (`PurchaseOrder.supplierId`).
  - Si tiene historial, responde 409 con el motivo y recomienda archivar. **Nunca hay borrado en cascada.**
  - Se hace en una transacción, con nueva comprobación del historial dentro de ella.
  - Bitácora: `customer.delete` y `supplier.delete`. Los intentos rechazados quedan como `*.delete.blocked`.
  - Otra empresa recibe 404.
  - Endpoints: `GET /customers/:id/usage`, `DELETE /customers/:id` y sus equivalentes en `/suppliers`.

## 2026-11-30 — Segunda etapa: protección del último administrador
- **Regla nueva, validada en la API:** ninguna operación puede dejar a una empresa sin administradores activos. «Administrador» es quien suma, con sus roles activos de la empresa, `users.update` y `roles.update`.
  - Aplica a desactivar un usuario, cambiar sus roles, desactivar un rol o quitarle permisos.
  - Respuesta: 409 con `code: LAST_ADMIN`.
- **Nadie puede quitarse a sí mismo la capacidad administrativa** ni desactivar su propia cuenta (409, `SELF_LOCKOUT`).
- **Cambios simultáneos:** cada cambio corre en una transacción que incrementa un contador de la empresa (`Company.adminGuard`). Si dos cambios coinciden, solo uno se aplica.
- **Bitácora:** los intentos bloqueados se registran como `security.admin_guard.blocked`, con la operación y el motivo.

- **Productos: archivar, reactivar y eliminar de forma segura.** Aplica a los modelos de Calzado y a los productos del registro anterior.
  - Antes no había eliminación y desactivar solo era una casilla dentro de «Editar».
  - Ahora hay botones visibles. La eliminación usa el permiso nuevo `products.delete` y pide confirmación.
  - **Solo se puede eliminar un producto sin historial** (ventas, compras, órdenes, movimientos, transferencias) **y sin existencias**. Si tiene historial, se rechaza (409) y se ofrece archivar.
  - Al eliminar se borran también sus variantes, fotografías (registros y archivos) y reservas de SKU, y queda registrado en la bitácora.
  - Endpoints nuevos:
    - `GET` y `DELETE /catalog/models/:id/usage` y `/catalog/models/:id`;
    - `GET` y `DELETE /products/:id/usage` y `/products/:id`.
- **Calzado:** mientras cargan las existencias, la columna «Pares» muestra «…» en vez de un «0» engañoso.
- **Fotografías en producción:** nuevo modo `MEDIA_STORAGE=mongodb` (colección `mediablobs`).
  - Es el modo por omisión en producción sin `MEDIA_DIR`, porque el disco de Render se borra al reiniciar.
  - Sin servicios ni costos nuevos.
- **Recuperación de contraseña:**
  - La respuesta ya no espera al envío del correo, así que el tiempo de respuesta no revela si una cuenta existe.
  - Los errores de Resend se registran sin direcciones.
  - Prueba HTTP completa: respuesta genérica, enlace de un solo uso, cambio efectivo, sesiones anteriores revocadas y límite de solicitudes.
  - Prueba E2E de las pantallas.
- **Despliegue:** auditoría de los servicios existentes de Render y plan de actualización coordinada (`docs/deployment/render.md`).
- **Android:** el recorrido por ADB guarda su registro tras cada paso, para no perder lo validado si se detiene el emulador.

## 2026-11-29 — Refinamiento final, fotografías y demostración
- **Fotografías de calzado:**
  - En la web, con explorador de archivos o arrastrando y soltando; en Android, con galería o cámara.
  - Foto principal, foto por color, reemplazo y eliminación con confirmación.
  - Validación por firma binaria y URL firmadas.
- **Zona horaria del negocio** (`America/Mexico_City`) en periodos, agrupación diaria y PDF (H-17).
- **Administración** migrada al sistema de diseño (H-16).
- **KPI de alertas** «N agotadas · N bajas» (H-18); tableta en 3 + 2 (H-14).
- **Pluralización.**
- **Demo** persistente con 20 modelos y 37 fotos.
- **APK vigente:** `JAFORA-ERP-v1.0.0-20261129-1736-release.apk`.

## 2026-11-28 — Rediseño profesional web y Android
- Sistema de diseño, navegación por tarea, POS de zapatería, Ventas, Calzado con matriz talla × color, Existencias y Reportes con vista equivalente al PDF.
- Android rediseñado.

## Octubre–noviembre de 2026 (versión publicada hoy en Render)
- Fases 1–5: autenticación con JWT y RBAC, empresas y sucursales, operaciones, comercio y finanzas, CRM, reportes PDF.
- Endurecimiento de preproducción (`feature/preproduction-hardening`).
