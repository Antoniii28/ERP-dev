# Auditoría funcional integral — escenario de zapatería (2026-11-30)

**Rama:** `feature/professional-ux-redesign`, desde `2e3a8ca`. Sin push ni despliegue.
**Entorno:** QA **aislado y vacío** (`scripts/qa-server.ts`):
- MongoDB local propia en `.qa-android/qa/data`, en los puertos 4100 (API) y 5273 (web).
- Correo desactivado y fotos en MongoDB, como en Render.
- El dueño se creó con `POST /auth/bootstrap`, igual que en producción.
- **No se tocó Atlas.**

**Recorrido:** `scripts/qa-zapateria.ts`, con navegador real y verificación contra la API.
**Evidencias:** `C:\JAFORA-EVIDENCIAS\auditoria-zapateria-2026-11-30`.

## 1. Problema de Usuarios → Nuevo usuario
**Reproducción en QA, con el mismo estado que producción:**
- **El dueño es una cuenta de plataforma:** sin empresa, con el rol global «Administrador» `*`. Aparece en la lista como «Plataforma».
- **Sin empresa elegida:** el formulario ofrecía el rol **global** «Administrador», pero el selector de empresa es obligatorio.
- **Al elegir «Zapatería Demo JAFORA»:** no había **ningún** rol. Las empresas se creaban sin roles, y el filtro (`role.companyId === empresa`) es correcto.
- **Defecto adicional:** el formulario **permitía crear el usuario sin roles** (`POST /users` → 201). Era una cuenta que entraba pero no podía hacer nada.

**Causa raíz:**
- Las empresas no tienen roles propios hasta que alguien los crea uno por uno en Roles y permisos.
- El único «Administrador» existente es el de plataforma, que la API rechaza, con razón, para usuarios de empresa (`*` está reservado a la plataforma).
- Además, la API no exigía al menos un rol.

**Corrección.** No se relajó ninguna validación.
- **Roles base por empresa** (`apps/api/src/services/roleTemplates.ts`):
  - Son «Administrador de empresa», «Vendedor», «Encargado de inventario» y «Consulta».
  - Son de la empresa, nunca llevan `*`, y el Administrador de empresa no puede crear empresas.
  - **Toda empresa nueva nace con ellos.** Para empresas existentes, como las de producción, se crean con `POST /roles/base` o con el botón **«Crear roles base para esta empresa»** del formulario de usuarios.
  - La creación es idempotente: no modifica roles existentes y respeta la delegación de permisos.
- **API:** un usuario de empresa debe tener al menos un rol, al crearlo y al editarlo.
- **Formulario:**
  - Ya no ofrece el rol global para usuarios nuevos: pide elegir primero la empresa.
  - Exige al menos un rol.
  - Si la empresa no tiene roles, ofrece crearlos.
- Se mantiene la protección del último administrador (409 `LAST_ADMIN` / `SELF_LOCKOUT`).

## 2. Confirmación de contraseña
- Componente `PasswordFields`, con «Contraseña» y «Confirmar contraseña», un botón para mostrar u ocultar cada campo y el mensaje **«Las contraseñas no coinciden»**.
- **Dónde se usa:**
  - Usuarios → Nuevo usuario.
  - Usuarios → Editar, solo si se escribe una contraseña nueva.
  - Restablecer contraseña.
  - No existe un registro público de cuentas; el alta inicial es `/auth/bootstrap`, sin interfaz.
- **Seguridad:**
  - La confirmación solo existe en el navegador y no se envía a la API.
  - En la base QA, 0 usuarios con el campo `confirmPassword` y 0 entradas de bitácora con contraseñas.
  - El hash y la longitud mínima (8) no cambian.

## 3. Resultados por módulo
| Módulo | Resultado | Evidencia y detalle |
|---|---|---|
| Diagnóstico de usuarios | **Reproducido** | `01-usuarios-diagnostico/` |
| Administración: roles base, administrador de empresa, vendedor, consulta, editar rol, desactivar y reactivar | **PASS** (corrida 1: 10/10; corrida final: 4/4) | `02-administracion/`. El administrador de empresa no puede crear empresas (403) |
| Empresa nueva: roles listos y administrador creado desde el formulario | **PASS** | `corrida-final/02-administracion/` |
| Confirmación de contraseña: distinta, vacía, corta, escritorio y móvil | **PASS** | E2E e integración; `corrida-final/10-movil/` |
| Calzado: fotos, 6 variantes con precio y costo; editar, archivar, reactivar y eliminar sin historial | **PASS** | `corrida-final/03-calzado/` |
| Compras: orden de 12 pares ($7,200), recepción parcial (+5) y total (+3, +4), cancelar el pendiente | **PASS** | `corrida-final/04-compras/` |
| Proveedor con historial: no se elimina | **PASS** | «2 compras y 2 órdenes de compra» |
| Inventario: merma −1 con motivo; movimientos +5, +3 y −1 = 7 | **PASS** | `corrida-final/05-inventario/` |
| Ventas: 3 pares, $3,897 − $97 = $3,800; existencias 7→5 y 4→3 | **PASS** | `corrida-final/06-ventas/` |
| Devolución parcial: 1 par, $1,266.67 con el descuento prorrateado | **PASS** | El Vendedor recibió el permiso «Registrar devoluciones» |
| Cancelación de venta: la existencia vuelve | **PASS** | |
| Cliente con historial: no se elimina | **PASS** | |
| Finanzas: cada venta (7) y compra (6) tiene exactamente su movimiento; compensaciones correctas; 0 duplicados | **PASS** | `corrida-final/07-finanzas/` |
| Reportes: 5 en pantalla y 5 PDF; las cifras del ejecutivo coinciden con un cálculo independiente | **PASS** | `09-reportes/`, `verificacion-pdf-y-bitacora.json` |
| Seguridad: el Vendedor no ve Usuarios, Compras ni Finanzas (API 403); otra empresa 403; último administrador protegido | **PASS** | `corrida-final/08-seguridad/` |
| Bitácora: todas las operaciones registradas, sin contraseñas | **PASS** | `verificacion-pdf-y-bitacora.json` |
| Móvil a 390 px: 7 pantallas sin desbordamiento horizontal | **PASS** | `corrida-final/10-movil/` |

**Corridas previas:** la 1 y la 2 tuvieron FAIL por errores del **script**, no de la aplicación:
- la lista de órdenes y la de movimientos exigen `branchId`;
- finanzas devuelve `{entries, summary}`;
- un reemplazo de texto en el script guardó el código del modelo como su nombre.

Se conservan como `resultados-corrida-1.json` y `resultados-corrida-2.json`.

## 4. Otros defectos encontrados y corregidos
- «1 pares» en el historial de clientes y proveedores y en Compras (`1 de 1 pares`): ahora se usa el plural correcto.

## 5. Pendientes
- **Producción:** si la empresa real ya existe sin roles, el dueño debe entrar a Usuarios → Nuevo usuario, elegir la empresa y pulsar «Crear roles base para esta empresa». La alternativa es `POST /roles/base`. Requiere desplegar esta versión.
- **Producción:** no se revisaron los usuarios reales. Si se creó alguno sin rol, aparecerá en la lista sin roles y se le asigna uno desde Editar.
- **Android:** fuera de esta auditoría; sigue en el estado de `docs/qa/cierre-2026-11-30.md`.
- **Roles y permisos:** no tiene su propio botón «Crear roles base». Está en el formulario de usuarios y en la API.
