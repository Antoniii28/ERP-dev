# Fotografías de calzado — arquitectura y decisiones (2026-11-29)

## Resumen
Las personas suben fotografías desde **sus propios archivos**: el explorador del sistema, arrastrar y soltar, la galería del teléfono o la cámara. El backend valida el contenido real, guarda el archivo en un almacenamiento local por empresa y entrega cada imagen mediante una **URL firmada temporal**. No se usan servicios externos ni con costo.

## Modelo de datos
Colección `productimages` (`apps/api/src/models/ProductImage.ts`):

| Campo | Uso |
|---|---|
| `companyId`, `productId` | Aislamiento por empresa; la foto pertenece al **modelo** (no a cada talla) |
| `color` / `colorKey` | Foto opcional por color. `colorKey` usa la misma normalización que las variantes (mayúsculas `es-MX`) |
| `file`, `thumbFile` | Nombres generados por el servidor (`<32 hex>.jpg`, `<32 hex>-t.jpg`) |
| `mime`, `bytes`, `width`, `height` | Metadatos medidos en el servidor |
| `isPrimary`, `sortOrder` | Foto principal y orden |

- **No se duplica por talla**: todas las tallas de un color comparten la misma foto.
- En listados, cada variante recibe la miniatura de su color. Si no existe, recibe la principal del modelo.
- El campo histórico `imageUrls` (URL externas) se conserva, como opción avanzada, por compatibilidad.

## Almacenamiento
- **Dos modos, elegidos con `MEDIA_STORAGE`:**
  - `disk`: el valor local por omisión. Los archivos van a `MEDIA_DIR/<companyId>/<archivo>`; `MEDIA_DIR` vale `storage/media` si no se define y está excluida de git.
  - `mongodb`: cada archivo es un documento de la colección `mediablobs`, con clave única empresa + archivo.
  - En producción sin `MEDIA_DIR`, el modo es `mongodb`, porque el disco de Render se borra en cada reinicio o despliegue. Detalles en `docs/deployment/render.md`.
- En ambos modos el nombre lo genera el servidor, la entrega usa URL firmadas y la eliminación borra el contenido.
- **Respaldo:**
  - En modo `mongodb`, el respaldo de la base ya incluye las fotos.
  - En modo `disk`, copia `MEDIA_DIR` junto con el respaldo de MongoDB. Sin esa carpeta los registros quedan sin imagen; la interfaz muestra un estado neutro, nunca una imagen rota.
- En la demo: `.qa-android/demo/data/media`. En las pruebas: carpetas temporales propias.
- Escritura con `flag: 'wx'` (no sobrescribe archivos) y nombres aleatorios: no se usa el nombre ni la ruta del equipo del usuario.

## Validación (servidor; el cliente solo optimiza)
- **Formato por firma binaria**, no por extensión ni por `Content-Type`: PNG (IHDR), JPEG (marcador SOFn) y WebP (VP8/VP8L/VP8X). Se rechazan GIF, SVG, ejecutables y textos con extensión falsa.
- Límites: 5 MB por foto (por encima se responde 413), 600 KB por miniatura (máximo 800 px), entre 64 y 6000 px por lado, y 12 fotos por modelo.
- El cuerpo binario llega con `express.raw` solo en estas rutas; el resto de la API sigue limitado a JSON de 1 MB.

## Optimización
- **Web:** en el navegador se reduce a 1600 px (JPEG 0.86) cuando la foto supera 1600 px o 1.5 MB, y se genera una miniatura de 400 px.
- **Android:** `expo-image-manipulator` hace lo mismo (1600 px y 400 px).
- Las listas cargan miniaturas con `loading="lazy"`; el detalle carga la imagen completa.

## Seguridad y permisos

| Operación | Permiso | Ruta |
|---|---|---|
| Ver | `products.read` (o crear/editar) | `GET /catalog/models/:id/images` |
| Subir | `products.create` o `products.update` | `POST /catalog/models/:id/images` (+ `/catalog/images/:id/thumbnail`) |
| Reemplazar, cambiar principal o color, eliminar | `products.update` | `PUT`, `PATCH`, `DELETE /catalog/images/:id` |

- Toda consulta se filtra por `companyId` (`scopedCompanyId`). Para otra empresa, la foto no existe (404).
- **Entrega de archivos** (`GET /api/v1/media/:companyId/:file?exp&sig`):
  - Firma HMAC-SHA256 ligada a empresa, archivo y caducidad (12–13 h).
  - Un `<img>` funciona sin exponer el token de sesión.
  - Una firma alterada, caducada o de otra empresa responde 404.
  - Solo se aceptan nombres con el patrón del servidor, así que no hay recorrido de rutas.
  - Cabeceras: `nosniff`, `Content-Security-Policy: default-src 'none'; sandbox`, `Content-Disposition: inline`. Nunca se ejecuta ni se interpreta el archivo.
- Cada carga, reemplazo, cambio o eliminación queda en la auditoría (`catalog.image.*`).

## Eliminación y huérfanos
- Eliminar una foto borra su registro y sus archivos (completo y miniatura). **No toca el modelo, las variantes ni las existencias.** Si era la principal, se promueve la siguiente.
- Al reemplazar, se borran los archivos anteriores después de guardar el nuevo.
- Si falla el registro en base de datos tras escribir el archivo, el archivo se elimina en el mismo flujo.
- Verificado: 74 archivos antes y 74 después de subir y eliminar en la demo (`scripts/verify-photos-demo.ts`).

## Decisiones descartadas
- **Guardar binarios en MongoDB:** encarece respaldos y consultas.
- **Servicios en la nube (S3 u otros):** generan costo y requieren autorización.
- **URL `blob:` del navegador:** son temporales y no persisten.
- **Rutas locales `C:\...`:** no sirven en otro dispositivo.
- **Procesar imágenes en el servidor con `sharp`:** añade una dependencia nativa. Se optimiza en el cliente y el servidor valida.

## Pruebas
- **Integración** (`tests/integration/images.test.ts`, 10 casos):
  - carga válida y entrega firmada, con persistencia en un listado posterior;
  - formatos falsos: PHP, GIF y SVG con tipos de imagen;
  - más de 5 MB (413) y mínimo de 64 px;
  - permisos: el rol de consulta ve las fotos, pero no sube ni elimina; sin sesión, 401;
  - aislamiento entre empresas, firma alterada o caducada, recorrido de rutas;
  - reemplazo conservando color y principal, con borrado del archivo anterior;
  - eliminación sin afectar modelo ni variantes, con promoción de la siguiente foto;
  - foto del color en existencias;
  - límite de 12 fotos por modelo;
  - lectura de dimensiones por firma.
- **E2E web:** selector de archivos real, rechazo de un archivo falso, vista previa, persistencia tras recargar y eliminación con confirmación.
- **Demo:** `npx tsx scripts/verify-photos-demo.ts ops|snapshot|check`; las fotos persisten tras dos reinicios.
