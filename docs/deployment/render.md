# Despliegue de JAFORA ERP en Render

Actualizado: 2026-11-30 (auditoría previa al despliegue). Lo que sigue se comprobó desde este equipo con peticiones de solo lectura a las URL públicas. No se vio el panel de Render: en el equipo no hay credenciales de Render y el repositorio no tiene `render.yaml`, Dockerfile ni configuración de otro proveedor.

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

## 6. Preparación verificada (30/11, sin tocar producción)
| Punto | Resultado |
|---|---|
| Rama publicada en GitHub | `feature/professional-ux-redesign`. El código desplegable está en `3a891ce`; `0a0c7c8` solo añade documentación, y esta guía y `scripts/db-counts.ts` se publican en un commit posterior |
| Índices nuevos sobre colecciones existentes | **Ninguno.** Se compararon `unique` e `index()` de todos los modelos que existían en `dcb9ca7`. Los índices únicos nuevos son de colecciones nuevas y vacías, así que el arranque no puede fallar por duplicados antiguos |
| Orden de arranque de la API | Conecta, crea índices y **después** abre el puerto. Si algo falla, el despliegue falla y Render deja en línea la versión anterior |
| Puerta de dependencias del CI (`npm audit --audit-level=high`) | PASS: solo 3 avisos moderados de la cadena de Expo |
| Typecheck, lint, pruebas, build y E2E | PASS en local el 30/11 (135/135 y 34/34). GitHub Actions no se ejecutó (§7) |
| Base de datos | MongoDB Atlas (`docs/database/README.md`). Si la URI no indica base, la API usa la base `test` |

## 7. Validación en GitHub Actions
`ci.yml` solo se ejecuta con push a `main`, `feature/preproduction-hardening` o `feature/shoe-store-stabilization`, o con un PR hacia `main` o `feature/preproduction-hardening`. Por eso no corrió con esta rama. Opciones, de menos a más invasiva:
1. **Recomendada: abrir un PR *draft*** de `feature/professional-ux-redesign` hacia `feature/preproduction-hardening`, **sin fusionarlo**. Se ejecutan `CI` (calidad completa + E2E) y `QA Core Integration`.
   - Abrir un PR no cambia ninguna rama ni Render.
   - Si Render sigue `feature/preproduction-hardening`, solo un *merge* desplegaría.
2. Añadir `workflow_dispatch` a `ci.yml` para lanzarlo a mano. Requiere un commit y un push nuevos.
3. Ya hecho: los mismos pasos en local (ver la tabla anterior).

## 8. Guía paso a paso en el panel de Render
No cambies nada hasta completar las fases A y B. Cada paso indica qué revisar y qué resultado esperar.

### Fase A — Inventario (solo mirar)
1. **`jafora-api` → Events.**
   - Revisa el último «Deploy live».
   - Esperado: un commit de la línea `feature/preproduction-hardening`.
   - Anota el SHA: es el punto de vuelta atrás.
2. **`jafora-api` → Settings → Build & Deploy.**
   - Anota *Repository*, *Branch*, *Root Directory*, *Build Command*, *Start Command*, *Auto-Deploy* y *Health Check Path*.
   - Esperado: repositorio `Antoniii28/ERP-dev` y la rama anterior.
   - El inicio debe ejecutar `tsx src/server.ts` del workspace `@erp/api`, por ejemplo `npm run start --workspace @erp/api`.
3. **`jafora-api` → Environment.** Comprueba solo que existen y su forma; no copies valores.
   - `NODE_ENV` = `production`.
   - `MONGODB_URI` empieza por `mongodb+srv://`.
   - `JWT_SECRET` y `JWT_REFRESH_SECRET` existen y son distintos.
   - `CORS_ORIGINS` = `https://jafora-web.onrender.com`.
   - `WEB_URL` = `https://jafora-web.onrender.com`. Si falta, el correo de recuperación apuntaría a `localhost`.
   - `RESEND_API_KEY` existe.
   - `EMAIL_FROM` usa un dominio verificado. Si no existe, se usa `onboarding@resend.dev`, que solo entrega al dueño de la cuenta de Resend.
   - **`MEDIA_DIR` no existe.**
   - `NODE_VERSION` no existe o es ≥ 22.16.
4. **`jafora-web` → Settings.**
   - Anota *Branch*, *Build Command*, *Publish Directory* y la regla *Redirects/Rewrites*.
   - Esperado: la publicación sale de `apps/web/dist` y hay una regla `/*` → `/index.html` (Rewrite).
   - En **Environment**, `VITE_API_URL` = `https://jafora-api.onrender.com/api/v1`.
5. **Atlas → Database.**
   - Anota el nivel del clúster (M0, Flex o M10+).
   - En *Network Access*, anota si Render entra por `0.0.0.0/0`.

### Fase B — Copia de seguridad verificable (antes de cualquier cambio)
- **M10 o superior:** Atlas → *Backup* → **Take Snapshot Now**. Espera a que termine y anota su hora.
- **Flex:** usa la instantánea diaria automática de *Backup* y haz además el volcado siguiente.
- **M0, sin instantáneas:** el volcado es obligatorio.

1. Instala las *MongoDB Database Tools*: `scoop install mongodb-database-tools`, o el MSI oficial de mongodb.com.
2. En Atlas → *Network Access*, añade tu IP actual como entrada **temporal** de un día.
3. Haz el volcado en PowerShell 7 (`pwsh`; `-MaskInput` no existe en Windows PowerShell 5.1), desde `C:\ERP`. La URI no queda en el historial:
```powershell
New-Item -ItemType Directory -Force C:\JAFORA-RESPALDOS | Out-Null
$env:DB_COUNTS_URI = Read-Host -MaskInput 'URI de producción'
npx tsx scripts/db-counts.ts C:\JAFORA-RESPALDOS\conteo-produccion.json
mongodump --uri $env:DB_COUNTS_URI --archive=C:\JAFORA-RESPALDOS\jafora-prod-2026-11-30.archive.gz --gzip
Remove-Item Env:DB_COUNTS_URI
```
4. **Verifica que la copia se puede restaurar**, en una base temporal local, nunca en producción:
```powershell
npm run db:memory          # en otra terminal; copia la URI local que imprime
$env:DB_COUNTS_URI = '<URI local que imprimió>'
mongorestore --uri $env:DB_COUNTS_URI --archive=C:\JAFORA-RESPALDOS\jafora-prod-2026-11-30.archive.gz --gzip
npx tsx scripts/db-counts.ts C:\JAFORA-RESPALDOS\conteo-restaurado.json
```
   - **Esperado:** en ambos JSON, las mismas colecciones con los mismos documentos y el mismo `total` (`basesVisibles` muestra en qué base están los datos).
   - Cierra `db:memory` con Ctrl+C.
   - Guarda el `.archive.gz` fuera de OneDrive y del repositorio, porque contiene datos reales.

### Fase C — API (cuando lo confirmes)
1. Si falta algo del paso A3, corrígelo antes. Añade `MEDIA_STORAGE` = `mongodb`, que es opcional pero explícito.
2. En `jafora-api` → Settings → *Branch*, elige `feature/professional-ux-redesign`.
   - Si Auto-Deploy está activado, el despliegue empieza solo; si no, usa **Manual Deploy → Deploy latest commit**.
   - No cambies los comandos de build ni de inicio.
3. **Logs esperados:**
   - `npm ci`/`npm install` sin errores.
   - `MongoDB connected and unique indexes ready.`
   - `API listening on port …`
   - Events: «Deploy live» con el commit de la rama nueva.
4. **Comprobaciones:**
   - `GET https://jafora-api.onrender.com/api/v1/health` → 200, `database: connected`.
   - `GET …/api/v1/catalog/models` → **401** (antes 404).
   - `GET …/api/v1/dashboard/summary` → 401 (sigue existiendo).
5. **Si falla:** Events → **Rollback** al SHA anotado en A1. La versión anterior no lee las colecciones nuevas, así que no se pierde nada.

Mientras no se despliegue la web, la versión publicada de la web sigue funcionando con la API nueva: las rutas antiguas se conservan.

### Fase D — Web (después de que la API esté bien)
1. En `jafora-web` → *Branch*, elige `feature/professional-ux-redesign` y despliega.
2. **Esperado:**
   - El build termina («✓ built»).
   - La página pública carga otro `index-*.js` (hoy es `index-MmUJT57Z.js`).
   - Al iniciar sesión aparece el Inicio nuevo con «Necesita atención».
3. **Si falla:** Rollback en `jafora-web`. La API nueva sigue sirviendo a la web anterior.

## 9. Pruebas de humo después del despliegue
Usa un usuario Administrador real tuyo y, si existe, una **sucursal de pruebas**. Las ventas y fotos en producción son datos reales.

| # | Prueba | Resultado esperado |
|---|---|---|
| 1 | Abrir `https://jafora-web.onrender.com/login` e iniciar sesión | Llega al Inicio nuevo, sin errores de red (F12 → Consola) |
| 2 | Inicio: filtros Hoy / 7 / 30 días | Las cifras cambian. «Hoy» usa el día de Ciudad de México |
| 3 | Selector empresa · sucursal | Cambia los datos; solo aparecen tus empresas |
| 4 | Calzado: lista y detalle | Carga. Los productos antiguos siguen visibles (modo heredado) |
| 5 | Fotos: subir una foto de prueba a un modelo y recargar | Aparece y persiste |
| 6 | Persistencia de la foto: espera más de 20 minutos sin uso (el servicio gratuito se duerme) y vuelve a abrir el modelo | **La foto sigue.** Este es el riesgo que corrige `MEDIA_STORAGE=mongodb` |
| 7 | Eliminar la foto de prueba | Desaparece y la URL anterior da 404 |
| 8 | POS: venta de 1 par en la sucursal de pruebas y luego cancelarla en Ventas | El folio aparece, la existencia baja y vuelve tras cancelar, y la cancelación queda registrada (no se borra) |
| 9 | Reportes: descargar un PDF | Se descarga, con «Zona horaria» y hora local |
| 10 | Usuarios / Roles con el Administrador; Calzado con un Vendedor | El Vendedor no ve los botones de fotos ni de administración |
| 11 | Recuperación con el correo de un usuario tuyo | Llega «Restablece tu contraseña de JAFORA ERP», el enlace abre `jafora-web.onrender.com/reset-password`, el cambio funciona, la sesión anterior se cierra y la nueva contraseña entra. Reutilizar el enlace da «inválido o ha expirado» |
| 12 | Render → `jafora-api` → Logs | Sin `Resend password reset failed` ni errores 500 |

Si falla la 11 con el log `Resend password reset failed: 403 validation_error`, falta el dominio verificado o `EMAIL_FROM` (§5).
