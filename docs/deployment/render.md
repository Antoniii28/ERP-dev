# Despliegue de JAFORA ERP en Render

Actualizado: 2026-11-30. Lo que sigue se comprobó desde este equipo con peticiones de solo lectura a las URL públicas. No se vio el panel de Render: en el equipo no hay credenciales de Render y el repositorio no tiene `render.yaml`, Dockerfile ni configuración de otro proveedor.

## 1. Servicios existentes (no crear otros)
| Servicio | Tipo | URL pública | Estado comprobado |
|---|---|---|---|
| `jafora-api` | Web Service (Node, Oregon) | `https://jafora-api.onrender.com/api/v1` | `GET /health` → 200 `{"status":"ok","database":"connected"}` |
| `jafora-web` | Static Site | `https://jafora-web.onrender.com` | 200. Las rutas profundas (`/reset-password`, `/sales`) devuelven la SPA, así que la regla de reescritura existe |

- **Web conectada a la API:** el JavaScript publicado llama a `https://jafora-api.onrender.com/api/v1`, es decir, `VITE_API_URL` está definida en `jafora-web`.
- **CORS:** la API responde `Access-Control-Allow-Origin: https://jafora-web.onrender.com`.
- **Base de datos:** la API informa `database: connected`. Desde fuera no se puede saber a qué clúster apunta `MONGODB_URI`. Compruébalo en Render → `jafora-api` → Environment, sin copiar el valor.
- Mini Inventario es otro repositorio (`Antoniii28/mini-inventario`) y no interviene aquí.

## 2. Versión publicada frente al código actual
La versión publicada es **anterior al rediseño**. Rutas comprobadas en `jafora-api`:

| Ruta | Producción | Código actual |
|---|---|---|
| `/dashboard/summary`, `/insights/recommendations`, `/crm/lookups`, `/reports/summary` | Existen (401 sin sesión) | Existen |
| `/catalog/models`, `/stock/availability`, `/dashboard/overview`, `/media/...` | **404** | Existen (calzado, existencias, Inicio nuevo, fotos) |

- La web publicada no contiene «Necesita atención», «Fotografías», «Foto de otro color» ni «Zona horaria».
- Sí incluye las pantallas de recuperación de contraseña, que existen desde el 2 de octubre de 2026.

**Conclusión:** se publicó la línea de `feature/preproduction-hardening`, fases 1–5 y endurecimiento de octubre de 2026. La rama `main` (`a878521`) no puede ser, porque no tiene `/companies`.

**Rama y commit exactos:** GitHub no registra *deployments* ni *checks* de Render, así que el commit no se puede ver desde aquí. Está en Render → servicio → **Events** (último «Deploy live», con su commit) y en **Settings → Build & Deploy → Branch**.

## 3. Configuración necesaria para la versión nueva
Nombres de variables, sin valores. Define los secretos solo en el panel de Render.

**`jafora-api`**
| Variable | Requerida | Nota |
|---|---|---|
| `NODE_ENV` | Sí | `production` |
| `MONGODB_URI` | Sí | La base actual. Haz una copia de seguridad antes de desplegar (instantánea de Atlas o `mongodump`) |
| `JWT_SECRET`, `JWT_REFRESH_SECRET` | Sí | Distintos entre sí. La API se niega a arrancar si son iguales. También firman los enlaces de fotos |
| `CORS_ORIGINS` | Sí | `https://jafora-web.onrender.com` |
| `WEB_URL` | Sí, para la recuperación | `https://jafora-web.onrender.com`. Con ella se arma el enlace del correo |
| `RESEND_API_KEY` | Sí, para la recuperación | Sin ella, en producción el correo no se envía y el error queda en el registro. La pantalla muestra el mismo mensaje genérico de siempre |
| `EMAIL_FROM` | Recomendado | Remitente de un **dominio verificado en Resend** (ver §5) |
| `MEDIA_STORAGE` | Recomendado | `mongodb`. Es también el valor automático en producción si no hay `MEDIA_DIR` |
| `MEDIA_DIR` | **No definir** | Solo sirve con un disco persistente de Render, que es de pago |
| `BOOTSTRAP_TOKEN` | No | Solo para inicializar una base vacía |

**`jafora-web`**
- `VITE_API_URL=https://jafora-api.onrender.com/api/v1`, como ahora.
- Construcción: `npm ci && npm run build --workspace @erp/web`, con publicación en `apps/web/dist`. Conserva la regla de reescritura `/* → /index.html`.

**Node:** el código nuevo exige Node ≥ 22.16. `.nvmrc` indica `22`, y Render usa esa versión si no hay `NODE_VERSION`. Si existe `NODE_VERSION`, debe ser 22.16 o superior.

## 4. Fotografías en Render
- El disco de un servicio gratuito de Render se **borra en cada despliegue o reinicio**, y el servicio gratuito se reinicia tras unos 15 minutos sin uso.
- Con almacenamiento en disco las fotos desaparecerían. Por eso, en producción, la API guarda las fotos en **MongoDB** (colección `mediablobs`): la misma base y la misma copia de seguridad, sin servicios nuevos ni costos.
- Límites: 5 MB por foto, aunque la web y Android ya las envían optimizadas a unos cientos de kB, y 12 por modelo.
- En el plan gratuito de Atlas (512 MB) caben miles de fotos optimizadas. Vigila el uso en Atlas.
- Alternativa de pago: un disco persistente de Render con `MEDIA_DIR`. Requiere tu autorización.

## 5. Recuperación de contraseña con Resend
- Ya está integrada en `apps/api/src/services/emailService.ts`; no hay que añadir otra integración.
- Para que lleguen correos a cualquier usuario:
  1. En resend.com → **Domains**, añade y verifica un dominio propio: los registros DNS SPF y DKIM se configuran en tu proveedor de DNS.
  2. Define `EMAIL_FROM`, por ejemplo `JAFORA ERP <no-responder@tu-dominio>`, y `RESEND_API_KEY` en `jafora-api`.
- **Limitación:** con el remitente por omisión (`onboarding@resend.dev`), Resend solo entrega al correo de la cuenta de Resend. Los demás usuarios no recibirían el enlace.
- **Prueba:** desde `https://jafora-web.onrender.com/forgot-password`, usa el correo de un usuario de prueba que sea tuyo. Recibe el correo, abre el enlace, cambia la contraseña e inicia sesión con la nueva.
- En Render → `jafora-api` → **Logs**, un fallo aparece como `Resend password reset failed: <código> <tipo>`, sin direcciones ni claves.

## 6. Actualización coordinada (cuando autorices el push)
1. **Copia de seguridad** de la base de producción.
2. **Publicar la rama** en GitHub: `git push origin feature/professional-ux-redesign`. No cambia nada en Render mientras ningún servicio siga esa rama.
3. **API primero.** En `jafora-api` → Settings → Build & Deploy → Branch, elige `feature/professional-ux-redesign`. Otra opción es fusionar la rama, mediante un PR, en la rama que ya siga el servicio.
   - Conserva los comandos actuales; por ejemplo, el inicio es `npm run start --workspace @erp/api`.
   - Revisa las variables del §3 y lanza **Manual Deploy → Deploy latest commit**.
   - Comprueba que `GET /api/v1/health` responde 200 y `GET /api/v1/catalog/models` responde **401** (antes 404).
4. **Web después.** En `jafora-web` elige la misma rama y despliega. Comprueba que la página publicada muestra el Inicio nuevo («Necesita atención»).
5. **Prueba de humo:**
   - Inicio de sesión.
   - Inicio con datos.
   - Calzado: subir una foto, recargar y esperar a que el servicio se reinicie; la foto debe seguir ahí.
   - POS con una venta de prueba que luego se cancela.
   - Un PDF.
   - Recuperación de contraseña (§5).
6. **Si algo falla:** Render → servicio → Events → **Rollback** al despliegue anterior. Los cambios de datos son aditivos (colecciones nuevas), así que la versión anterior sigue leyendo sus colecciones.

**Riesgo identificado:** al arrancar, la API crea los índices nuevos (`model.init()`). Si la base real tuviera duplicados que choquen con un índice único nuevo, por ejemplo SKU repetidos en una empresa, el arranque fallaría y Render mantendría la versión anterior en línea. En ese caso no se borra nada: hay que revisar los duplicados.
