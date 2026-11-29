# Guía de demostración — Zapatería Paso Bonito (datos sintéticos)

## 1. Iniciar y detener con seguridad (Windows / PowerShell)
```powershell
cd C:\ERP
npm.cmd run dev:demo          # inicia web, API y base sintética (espera «DEMO READY»)
npm.cmd run demo:stop         # detiene de forma ordenada, cerrando la base
npm.cmd run dev:demo -- --reset   # reinicia desde cero SOLO la base de demostración
```

**Direcciones:**
- Web: http://127.0.0.1:5173
- API: http://127.0.0.1:4000/api/v1
- Solo escuchan en loopback: no son accesibles desde la red.

**Credenciales:**
- Están en `C:\ERP\.qa-android\demo\session.json`, excluido de git y del ZIP.
- Las contraseñas se renuevan en cada inicio.

**Aislamiento:**
- La base `jafora_synthetic_demo` corre en un mongod privado, con datos en `.qa-android\demo\data` (base en `db`, fotos en `media`).
- La demo fija su propia `MONGODB_URI` antes de cargar la API; nunca usa una base existente.
- `--reset` solo borra esa carpeta (el script verifica la ruta).

**Persistencia:**
- Ventas, productos y fotografías se conservan entre reinicios.
- La siembra ocurre una sola vez, así que no se duplican datos.
- Si una siembra se interrumpe, el siguiente inicio la repite desde cero.

## 2. Qué contiene

| Elemento | Cantidad |
|---|---|
| Empresa | Zapatería Paso Bonito · DEMO (zona `America/Mexico_City`) |
| Sucursales | 2: Centro · DEMO y Plaza · DEMO |
| Usuarios | 4: Administrador, Vendedor, Encargado de inventario, Consulta |
| Modelos | 20, en 9 categorías (tenis casuales y deportivos, botas, botines, zapatos formales, zapatos casuales, sandalias, escolar, infantil) |
| Variantes (SKU) | 195, en tallas mexicanas de 15 a 29 |
| Fotografías | 37 fotos por color en 18 modelos; 2 modelos sin foto para mostrar el estado neutro |
| Clientes / proveedores | 8 / 3 (ficticios) |
| Compras | 6 recepciones con proveedor, más 2 órdenes (una parcial y otra pendiente de recibir) |
| Ventas | Unas 150 en 44 días, con demanda distinta por modelo; incluye 2 ventas a las 23:40 y a las 00:20, hora de la Ciudad de México |
| Gastos | 8: renta, nómina, servicios, publicidad y papelería |
| Agotados y bajos | Combinaciones sin compra y existencias de 1 a 2 pares |

- Las fotos son **ilustraciones originales** generadas por el proyecto (`scripts/demo-photos.ts`): sin marcas ni recursos de terceros.
- Se cargan con el **mismo endpoint** que usan las personas.
- Todos los indicadores se calculan con los datos guardados; no hay cifras fijas.

## 3. Guion de presentación (unos 15 minutos)

### Escenario 1 — Registro de un producto (Administrador)
1. **Calzado → Nuevo modelo.**
2. Captura nombre, marca, modelo, categoría y código.
3. En **Fotografías**, pulsa **Elegir archivos…** o arrastra imágenes desde cualquier carpeta. Verás la vista previa; la primera será la principal.
4. Pulsa **Guardar modelo**. Se abre **Agregar curva de tallas**: elige tallas, colores, precio, costo y mínimo.
5. En el detalle, asigna a cada foto su color, márcala como principal o reemplázala (↻).
6. Busca el modelo en la lista: aparece su miniatura y la matriz talla × color.
7. Para registrar existencias: **Compras** → recepción de mercancía, o **Existencias → Ajustar**.

### Escenario 2 — Venta (Vendedor)
1. **Vender** → elige la sucursal.
2. Busca por nombre o SKU, o identifica el modelo por su foto.
3. Elige un color: la foto cambia al color elegido. Elige la talla; se muestran las existencias de la sucursal.
4. Agrega al carrito, ajusta la cantidad, asigna el cliente y el descuento si corresponde, y cobra.
5. Revisa el comprobante (sucursal y cliente). En **Existencias**, el par se descontó.

### Escenario 3 — Abastecimiento (Encargado de inventario o Administrador)
1. **Inicio → Necesita atención**, o **Existencias** con filtro «Por reponer».
2. **Compras → Nueva orden** → recibe la orden pendiente «Reposición de temporada escolar».
3. Verifica las existencias actualizadas en **Existencias** y en la matriz de **Calzado**.

### Escenario 4 — Administración (Administrador)
1. **Usuarios**: ve los 4 perfiles, crea uno y activa o desactiva cuentas (con confirmación).
2. **Roles y permisos**: permisos agrupados por módulo con descripciones claras. Los sensibles se marcan con ⚠.
3. Cambia de sucursal en la barra superior.
4. Entra como **Vendedor**: no ve Compras, Finanzas ni Administración, y el servidor responde 403 si intenta usarlas.

### Escenario 5 — Reportes
1. **Inicio**: filtra Hoy, 7 días, 30 días o el mes en curso, y por sucursal. Revisa los modelos más vendidos (agrupados por modelo).
2. **Reportes** → elige uno de los 5 tipos → vista previa → **Descargar PDF**.
3. En teléfono, la vista previa abre el visor del sistema.
4. Los días se agrupan con la hora de la Ciudad de México.

### Escenario 6 — Android
1. Instala el APK (ver `docs/qa/android-redesign-install.md`) y conecta el teléfono por USB con `adb reverse tcp:4000 tcp:4000`.
2. Inicia sesión.
3. En **Calzado**: miniaturas, y en el detalle, la foto del color elegido.
4. **Agregar foto:** elegir de la galería o tomar una foto → vista previa → color → subir.
5. Recarga la web: la foto subida desde el teléfono aparece en el catálogo. Ocurre igual en sentido inverso.
6. Haz una venta en **Vender** y compruébala en **Ventas** de la web.
