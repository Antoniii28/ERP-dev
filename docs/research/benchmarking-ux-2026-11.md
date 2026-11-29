# Benchmarking UX — ERP/POS para zapaterías (JAFORA ERP)

- Fecha de consulta: 2026-11-28
- Alcance: Odoo ERP/POS, Lightspeed Retail, Shopify POS, Square for Retail, ERPNext, Zoho Inventory, Alegra POS (MX), Bind ERP (MX).
- Propósito: alimentar el rediseño de UI en curso con decisiones concretas. No es una evaluación comercial.
- Convenciones de evidencia:
  - **[U]**: opinión de un usuario individual (reseña o foro).
  - **[T]**: tendencia, es decir, el mismo patrón en 2 o más fuentes independientes.
  - **[V]**: afirmación del proveedor (documentación o marketing). Describe una capacidad, no la satisfacción del usuario.
  - **[S]**: solo se leyó el fragmento del buscador; la página completa no se pudo abrir.

---

## 1. Método y fuentes

Método: búsquedas web (WebSearch) y lectura de páginas (WebFetch) el 2026-11-28. Las 6 URLs iniciales sugeridas devolvieron **HTTP 403** y su contenido **no se usó**. Tampoco se usó Reddit: el dominio está bloqueado para el agente. Para compensar se usaron documentación oficial, foros oficiales de comunidad (Shopify, Odoo, Frappe) y reseñas editoriales accesibles.

| # | Fuente | URL | Tipo | Accesible | Consulta |
|---|---|---|---|---|---|
| 1 | G2: reseñas de Odoo ERP | https://www.g2.com/products/odoo-odoo-erp/reviews | reseñas | no (403) | 2026-11-28 |
| 2 | Capterra: reseñas de Lightspeed Retail | https://www.capterra.com/p/120491/Lightspeed-Retail/reviews/ | reseñas | no (403); solo fragmentos del buscador [S] | 2026-11-28 |
| 3 | TrustRadius: reseñas de Odoo | https://www.trustradius.com/products/odoo/reviews | reseñas | no (403) | 2026-11-28 |
| 4 | FitSmallBusiness: mejores POS con inventario | https://fitsmallbusiness.com/best-pos-inventory-system/ | comparativa | no (403) | 2026-11-28 |
| 5 | TechnologyAdvice: Lightspeed vs Shopify | https://technologyadvice.com/blog/sales/lightspeed-vs-shopify/ | comparativa | no (403) | 2026-11-28 |
| 6 | Capterra: Lightspeed vs Square | https://www.capterra.com/compare/120491-170272/Lightspeed-Retail-vs-Square-for-Retail | comparativa | no (403) | 2026-11-28 |
| 7 | Lightspeed R-Series: artículo sobre Matrix | https://retail-support.lightspeedhq.com/hc/articles/229130188 | documentación oficial | sí | 2026-11-28 |
| 8 | Lightspeed X-Series: variant products | https://x-series-support.lightspeedhq.com/ | documentación oficial | no (403); [S] | 2026-11-28 |
| 9 | Lightspeed: POS para zapaterías | https://www.lightspeedhq.com/pos/retail/shoe-store-pos/ | promocional | sí | 2026-11-28 |
| 10 | Shopify Help: procesar una venta | https://help.shopify.com/manual/sell-in-person/transactions/products/add-product | documentación oficial | sí | 2026-11-28 |
| 11 | Shopify Help: recibir órdenes de compra en POS (Stocky) | https://help.shopify.com/en/manual/sell-in-person/shopify-pos/inventory-management/stocky/pos-inventory-management/receiving-purchase-orders | documentación oficial | sí | 2026-11-28 |
| 12 | Shopify Help/Changelog: órdenes de compra y transferencias | https://help.shopify.com/en/manual/products/inventory/purchase-orders | documentación oficial | [S] | 2026-11-28 |
| 13 | Shopify Community: POS para tienda de calzado | https://community.shopify.com/t/pos-systems-what-would-be-the-best-for-a-footwear-store/411168 | comunidad | sí | 2026-11-28 |
| 14 | Shopify Community: qué le falta a Shopify POS | https://community.shopify.com/t/what-s-missing-in-shopify-pos-your-input-needed/408820 | comunidad | sí | 2026-11-28 |
| 15 | Shopify Community: búsqueda de variante por código de barras o SKU | https://community.shopify.com/t/cant-search-for-product-variant-using-the-variants-barcode-or-sku-in-pos-app-and-also-in-shopify/47816?page=2 | comunidad | sí | 2026-11-28 |
| 16 | Square Help: item options | https://squareup.com/help/article/6720 | documentación oficial | sí | 2026-11-28 |
| 17 | Square Help y Community: inventario básico y variaciones anidadas | https://square.com/help/us/en/article/5228 · https://community.squareup.com/t5/Square-for-Retail/Online-Store-How-can-I-have-a-variation-within-a-variation-on-a/td-p/119619 | documentación y comunidad | [S] | 2026-11-28 |
| 18 | Merchant Maverick: reseña de Square for Retail | https://www.merchantmaverick.com/reviews/square-retail-review/ | comparativa/reseña editorial | sí | 2026-11-28 |
| 19 | Capterra: reseñas de Square for Retail | https://www.capterra.com/p/170272/Square-for-Retail/reviews/ | reseñas | [S] | 2026-11-28 |
| 20 | Odoo 18: documentación de POS | https://www.odoo.com/documentation/18.0/applications/sales/point_of_sale.html | documentación oficial | sí | 2026-11-28 |
| 21 | Odoo 18: variantes en pedidos (grid entry) | https://www.odoo.com/documentation/18.0/applications/sales/sales/sales_quotations/orders_and_variants.html | documentación oficial | sí | 2026-11-28 |
| 22 | Odoo Forum: "Is it really this complex?" | https://www.odoo.com/forum/getting-started-3/is-it-really-this-complex-267739 | comunidad | sí | 2026-11-28 |
| 23 | Odoo Forum: inventario con variantes | https://www.odoo.com/es/forum/ayuda-1/problems-tracking-inventory-with-product-variants-250157 | comunidad | sí | 2026-11-28 |
| 24 | Odoo Apps: módulos de popup de variantes en POS | https://apps.odoo.com/apps/modules/18.0/dev_pos_product_variant (y similares) | promocional (terceros) | [S] | 2026-11-28 |
| 25 | Capterra y Trustpilot: reseñas de Odoo | https://capterra.com/p/135618/Odoo/reviews/ · https://www.trustpilot.com/review/odoo.com | reseñas | [S] | 2026-11-28 |
| 26 | Frappe Forum: usabilidad frente a Odoo en retail/POS | https://discuss.frappe.io/t/usability-in-comparison-to-odoo-for-retail-pos/110762 | comunidad | sí | 2026-11-28 |
| 27 | Frappe Forum: bugs y diseño del POS con variantes | https://discuss.frappe.io/t/current-pos-design-appears-to-be-flawed/25403 · .../46257 · .../21230 | comunidad | [S] | 2026-11-28 |
| 28 | ERPNext: blog sobre variantes | https://fosserpprod.frappe.cloud/blog/stock-management/item-variants-in-erpnext-overview-and-usage | documentación oficial (blog) | sí | 2026-11-28 |
| 29 | Zoho Inventory Help: item groups | https://www.zoho.com/inventory/help/items/item-groups.html | documentación oficial | sí | 2026-11-28 |
| 30 | Alegra Blog MX: retail | https://blog.alegra.com/mexico/como-aprovechar-al-maximo-alegra-si-tienes-un-negocio-de-retail/ | promocional | sí | 2026-11-28 |
| 31 | Capterra ES y SoftwareAdvice: Alegra POS | https://www.capterra.es/software/1024697/alegra-pos · https://www.softwareadvice.com/inventory-management/alegra-pos-profile/ | reseñas | [S] (0 reseñas) | 2026-11-28 |
| 32 | Capterra y SoftwareAdvice: Bind ERP | https://www.capterra.com/p/190643/bind-erp/reviews/ · https://www.softwareadvice.com/business-management/bind-erp-profile | reseñas | no (403); [S] | 2026-11-28 |
| 33 | Tiendanube Blog MX: Bind ERP | https://www.tiendanube.com/mx/blog/bind-erp | comparativa (tercero con integración comercial) | sí | 2026-11-28 |
| 34 | Reddit (r/smallbusiness, r/retail, r/Odoo, r/POS) | https://www.reddit.com | comunidad | no (dominio bloqueado) | 2026-11-28 |

---

## 2. Hallazgos por sistema

### Odoo ERP / POS
- **POS [V, fuente 20]:** el flujo es sesión → apertura con control de efectivo → tocar productos → teclado Qty / % Desc / Precio sobre la línea → Cliente → Pago → Validar → Nueva orden. El cierre muestra el total esperado por método de pago y un conteo de efectivo con calculadora. Es un modelo claro de "turno de caja" que vale la pena imitar.
- **Carga parcial del catálogo [V, 20]:** al abrir la sesión solo se carga una parte de los productos; el resto se busca con "Search more". Es un costo de rendimiento que la propia documentación hace visible al usuario.
- **Variantes en POS [S, 24]:** el comportamiento nativo pide un popup por atributo. Existen al menos 8 módulos de terceros que lo reemplazan por una cuadrícula de variantes con stock, búsqueda y cierre automático. Que exista ese mercado sugiere que el selector nativo se queda corto (inferencia, no dato de usuarios).
- **Order Grid Entry en ventas [V, 21]:** una tabla de variantes en la que se capturan cantidades por celda y se confirma todo de una vez. Es el patrón correcto para compras de calzado (tallas × color).
- **Complejidad [T, 22, 25, 26]:** "abrumador para tareas básicas" (respuesta en el foro oficial), "demasiado complicado para un negocio de una persona" [S, Capterra], "interfaz excesivamente compleja" [S, Trustpilot]. Hay contrapuntos que elogian la interfaz moderna [S].
- **Fragilidad de configuración [U, 26]:** activar efectivo en el POS rompió la apertura, y el arreglo estaba en otro módulo.

### Lightspeed Retail
- **Matrix [V, 7]:** un conjunto de hasta 3 atributos (Color, Talla, Color/Talla). La matriz guarda valores por defecto (precio, costo, etiquetas) que heredan sus items, y "Group Items" permite capturar UPC de todas las variantes a la vez. La documentación no describe la vista de stock por celda.
- **Calzado [V, 9]:** hasta 200 variantes por producto (talla, color, estilo; no menciona ancho), transferencias entre tiendas, puntos de reorden, y tallas y marcas preferidas en el perfil del cliente, visibles en el POS.
- **Usuarios [S, 2]:** sentimiento de 76% positivo y 17% negativo. Varios dicen que recibir mercancía es "a breeze". Las quejas: lentitud con más de 10k SKU, un precio cambiado en la OC que no actualiza el artículo, mal manejo de backorders, fiabilidad y soporte.

### Shopify POS
- **Búsqueda [V, 10]:** por nombre o SKU, y **cada variante aparece como una línea propia** en los resultados. Solo se muestran productos con stock en la ubicación del dispositivo.
- **Descuentos [V, 10]:** de carrito (porcentaje, monto o código; 3 toques más captura) y de línea (unos 4 toques). El precio original sigue visible bajo el subtotal.
- **Recepción en POS [V, 11]:** "Recibir todo" o artículo por artículo con escaneo o cantidad, más "Rechazar" y "Recibir restantes" (recepción parcial). Desde 2026 la OC genera una transferencia al recibirse [S, 12].
- **Calzado [U, 13]:** un comerciante dice que no hay reporte nativo por talla × color × ancho y que hacen falta apps de terceros para la tabla dinámica.
- **Escáner y variante [T dentro de 1 hilo y 5 hilos relacionados, 15]:** el código de barras o SKU no selecciona la variante exacta y obliga a elegirla en una lista: "ralentiza todo el cobro". El problema se reporta de 2021 a 2023.
- **Lista de faltantes [14]:** estabilidad, roles de gerente, carrito y descuentos lentos, texto pequeño, cuadrícula de solo 10 tiles, alertas de stock bajo, transferencias, no poder editar una orden guardada, y un botón de vaciar carrito fácil de tocar por error.

### Square for Retail
- **Variaciones [V, 16]:** los option sets (talla, color) generan todas las combinaciones (3×3 = 9), cada una con su costo, precio y SKU. **No permite variación anidada** (color → talla) según un champion de la comunidad [S, 17]; la solución propuesta es crear un artículo por color.
- **Stock por ubicación [V, 17]:** cada ubicación lleva su inventario y una variación puede marcarse agotada en una sola sucursal. La edición masiva solo está en el dashboard web.
- **Compras [18]:** la OC **no se autollena desde stock bajo**, hay que agregar cada artículo. Admite recepción parcial desde la app y costos o impuestos al recibir.
- **Usabilidad [18, 19 S]:** limpio e intuitivo, y capacitar personal es fácil. Se queja de poca personalización, de que la interfaz "necesita rediseño" y de que **cuesta leerla con luz intensa**.

### ERPNext
- **Modelo [V, 28]:** una plantilla que no se transacciona más variantes por combinación de atributos, cada una con su stock, precio y código. Se crean con "Create → Multiple Variants" y la plantilla debe bloquearse una vez en uso.
- **POS [U, 26; S, 27]:** interfaz "más amigable y simple que Odoo" [U]. El POS estándar requiere conexión. Hay bugs de variantes duplicadas en la cuadrícula. El stock y la contabilidad se asientan al cerrar el turno, así que la existencia no está al día.

### Zoho Inventory
- **Item groups [V, 29]:** atributos y opciones generan nombres de variante automáticos y editables. El SKU se arma con un patrón: atributos más el número de letras de cada uno. Tiene "Copiar a todos" para precio, stock inicial por variante y una vista colapsada de variantes en la lista. No se documenta vista de matriz con stock.

### Alegra POS (México)
- **[V, 30]:** POS con facturación rápida, modo **sin internet**, códigos de barras, apertura y cierre de turno, cajón, varios almacenes con transferencias y reportes de productos estrella o de baja demanda y por vendedor. La fuente promocional leída no confirma el manejo de talla y color.
- **Reseñas [S, 31]:** 0 reseñas en Capterra ES y SoftwareAdvice, así que no hay evidencia de usuarios.

### Bind ERP (México)
- **[S, 32]:** 4.3/5 con 59 opiniones (Capterra ES). Lo más bajo es el soporte (3.9). Se valora lo fácil que es dar de alta productos, manejar inventario y obtener reportes. Se critica que **no permite corregir una venta sin perder folios** y que hubo tickets sin resolver.
- **[33]:** no tiene app móvil y "puede ser abrumador todo lo que ofrece". Hay transferencias entre sucursales.

---

## 3. Tendencias de usuarios

El número indica fuentes independientes que respaldan el patrón; las afirmaciones de proveedor no cuentan como respaldo de usuarios.

### Lo que valoran
| Tendencia | Fuentes (n) |
|---|---|
| Arranque y capacitación rápidos; interfaz simple frente a un ERP "completo" | 18, 19, 26, 32 (n=4) |
| Recepción de mercancía sencilla, idealmente con escaneo y parciales | 2 [S]; 11 [V] (n=1 de usuarios, más el proveedor) |
| Reportes fáciles de obtener sin configurar | 19 [S], 32 [S] (n=2) |
| Perfil del cliente con historial y tallas preferidas en el POS | 9 [V] (solo proveedor) |
| Funcionar sin conexión en el POS | 26 [U], 30 [V] (n=1 más proveedor) |

### Lo que frustra
| Tendencia | Fuentes (n) |
|---|---|
| Complejidad y curva de aprendizaje: "abrumador" para tareas básicas | 22, 25, 26, 33 (n=4) |
| Variantes de talla/color mal resueltas: selección extra, sin anidación, sin matriz de reporte | 13, 15, 17, 24 (n=4) |
| Lentitud con catálogos grandes o en carrito y descuentos | 2, 14, 20 [V] (n=3) |
| Compras débiles: OC sin autollenado desde mínimos, precios de OC que no se propagan, backorders | 2, 18 (n=2) |
| No poder corregir o editar ventas y órdenes ya guardadas | 14, 32 (n=2) |
| Legibilidad: texto pequeño o poco contraste con luz intensa | 14, 18 (n=2) |
| Cambios o configuraciones que rompen otras partes; inestabilidad | 14, 26 (n=2) |
| Faltan alertas de stock bajo y transferencias entre tiendas trazables | 14 (n=1) |
| Roles y permisos de gerente insuficientes | 14 (n=1) |
| Acciones destructivas fáciles de tocar por error (vaciar carrito) | 14 (n=1) |
| Soporte lento o de pago (no es de UI, pero eleva la necesidad de autoservicio) | 2, 25, 26, 32 (n=4) |

---

## 4. Implicaciones de diseño para JAFORA

Nota: las decisiones son de UI y flujo. Las marcadas con (⚠ modelo) requieren revisar el modelo de datos o variantes/SKU y **necesitan autorización** según AGENTS.md antes de implementarse.

**D-01 — Navegación: menú por tarea del día, no por módulo técnico.**
Grupos de primer nivel: *Vender*, *Mercancía* (catálogo, inventario, traspasos), *Compras*, *Clientes y proveedores*, *Dinero* (entradas y salidas), *Reportes*, *Configuración*. La configuración avanzada queda escondida para roles que no son administradores.
Fundamento: complejidad y "abrumador" (22, 25, 26, 33). Módulo: Navegación.

**D-02 — Dashboard: tarjetas "qué requiere atención hoy".**
Tarjetas de tallas agotadas en modelos activos, bajo mínimo por sucursal, OC por recibir o parciales, traspasos en tránsito y caja abierta o sin cerrar. Cada tarjeta lleva un enlace directo a la acción.
Fundamento: faltan alertas de stock y transferencias (14); valor de arranque rápido (18, 26). Módulo: Dashboard.

**D-03 — POS: una sola caja de búsqueda que entiende nombre, modelo, SKU y código de barras.**
Si el código coincide con una sola variante (talla y color), se agrega directo al carrito sin pasos extra. Solo se muestra un selector cuando hay ambigüedad.
Fundamento: el escáner no resuelve la variante en Shopify, "ralentiza el cobro" (15). Módulo: POS.

**D-04 — POS: el modelo se elige primero y luego una cuadrícula de tallas en botones grandes con stock por talla visible antes de agregar.**
Selector de color en chips arriba. Las tallas sin stock en la sucursal aparecen deshabilitadas, con un indicador de "hay en otra sucursal".
Fundamento: popup por atributo de Odoo y mercado de módulos de cuadrícula (24); sin anidación en Square (17). Módulo: POS.

**D-05 — POS: stock por sucursal en el mismo panel de tallas.**
Un toque en una talla agotada muestra las existencias en las otras sucursales, sin salir de la venta.
Fundamento: Shopify solo muestra la ubicación del dispositivo (10); Square permite agotado por sucursal (17). Módulo: POS, Calzado/Inventario.

**D-06 — POS: carrito con edición inline de cantidad, precio y descuento por línea, y descuento global en un máximo de 2 toques.**
El precio original queda visible tachado.
Fundamento: el modelo Qty/%Desc/Precio de Odoo (20); descuentos de Shopify de 3 a 4 toques con precio original visible (10); carrito y descuentos lentos (14). Módulo: POS.

**D-07 — POS: acciones destructivas protegidas.**
"Vaciar carrito" queda lejos de "Cobrar", pide confirmación y se puede deshacer durante unos segundos. Las devoluciones son un flujo propio, no cantidades negativas sueltas.
Fundamento: vaciado accidental (14); la devolución con cantidad negativa de Odoo es poco descubrible (20). Módulo: POS.

**D-08 — POS: turno de caja explícito.**
Apertura con fondo, entradas y salidas de efectivo con motivo, y cierre con el esperado por método frente al contado y la diferencia resaltada. Esto alimenta el módulo *Dinero* (flujo, no utilidad contable).
Fundamento: cierre de Odoo (20); turnos de Alegra (30). Módulo: POS, Dashboard.

**D-09 — POS: corrección de ventas trazable.**
Cancelación o nota de devolución vinculada a la venta original con motivo, usuario y fecha, sin borrar ni reutilizar folios.
Fundamento: Bind no permite corregir sin perder folios (32); Shopify no permite editar órdenes (14). Módulo: POS, Reportes.

**D-10 — Calzado/Inventario: matriz talla × color por modelo como vista principal del producto.**
Celdas con existencia de la sucursal seleccionada y un selector de "todas las sucursales" que suma o desglosa. Las celdas se colorean por umbral: rojo en 0, ámbar bajo el mínimo, neutro en lo normal.
Fundamento: falta un reporte de matriz nativo (13); Lightspeed no documenta la vista de celdas (7); Zoho solo tiene vista colapsada (29). Módulo: Calzado/Inventario.

**D-11 — Calzado/Inventario: alta de modelo con generación de variantes a partir de una curva de tallas predefinida** (p. ej. dama 22–27, caballero 25–30, medias tallas opcionales) **y colores, con valores heredados** (precio, costo, proveedor) **y "copiar a todos".** (⚠ modelo, si cambia cómo se generan SKU o variantes.)
Fundamento: valores por defecto de Lightspeed (7), "Copy to All" y patrón de SKU de Zoho (29), Multiple Variants de ERPNext (28). Módulo: Calzado/Inventario.

**D-12 — Calzado/Inventario: edición masiva en la propia matriz.**
Capturar códigos de barras, precio o mínimo por celda, o por fila y columna completa, sin abrir cada variante.
Fundamento: "Group Items" para UPC de Lightspeed (7); petición de forma rápida de capturar SKU y precio en Zoho [S, 29]; edición masiva de Square solo en web (17). Módulo: Calzado/Inventario.

**D-13 — Calzado/Inventario: traspasos entre sucursales con estado** (borrador → enviado → recibido o parcial), cantidades capturadas en la misma matriz talla × color y diferencias visibles.
Fundamento: piden transferencias trazables (14); en Square son de pago (18); Alegra y Bind las ofrecen (30, 33). Módulo: Calzado/Inventario.

**D-14 — Compras: OC capturada en matriz talla × color con cantidades por celda y total por fila y columna.**
Incluye el botón "sugerir desde mínimos" que rellena las celdas bajo umbral.
Fundamento: Order Grid Entry de Odoo (21); OC de Square sin autollenado (18). Módulo: Compras.

**D-15 — Compras: recepción con "Recibir todo" o por escaneo, recepción parcial, rechazo con motivo y pendiente visible.**
El costo y el precio capturados en la recepción se muestran como cambio propuesto al catálogo, con confirmación explícita.
Fundamento: flujo de Stocky (11); en Lightspeed el precio de la OC no se propaga y hay backorders (2). Módulo: Compras.

**D-16 — Tablas y filtros: estándar común.**
Filtros persistentes en chips (sucursal, periodo, marca, categoría, proveedor), búsqueda incremental, paginación del lado del servidor y columnas numéricas alineadas a la derecha. Se usa un estado vacío que explica qué hacer, en lugar de una tabla en blanco.
Fundamento: lentitud con catálogos grandes (2, 14, 20). Módulo: Navegación, todas las tablas.

**D-17 — Reportes: plantillas fijas listas para usar, con exportación a PDF, antes que un constructor libre.**
Incluir "ventas por talla × color" (pivote), productos estrella y de baja rotación, ventas por vendedor y flujo de dinero por periodo y sucursal.
Fundamento: el reporte de talla × color requiere apps de terceros en Shopify (13); reportes fáciles valorados (19, 32); reportes estrella y vendedor de Alegra (30). Módulo: Reportes.

**D-18 — Densidad y legibilidad: dos densidades.**
- *POS y Android:* cómoda, con objetivos táctiles de 44px o más, texto base de 16px o más y alto contraste.
- *Back-office:* compacta para tablas.
- Sin información crítica transmitida solo por color: el umbral de la matriz también lleva número e ícono.

Fundamento: texto pequeño (14); ilegible con luz intensa (18). Módulo: POS, Android, Calzado/Inventario.

**D-19 — Android: la app hace tareas de piso, no un ERP completo.**
Consultar existencia por modelo en la matriz de la sucursal y de otras, escanear código para ver talla y stock, recibir mercancía y traspasos por escaneo, y conteo rápido. Funciona sin conexión para la consulta y deja las escrituras en una cola visible de pendientes. (⚠ la cola offline toca transacciones e inventario; requiere diseño y autorización.)
Fundamento: Bind sin app móvil (33); recepción en la app de Square y Shopify (11, 18); offline de Alegra y quejas sobre ERPNext (26, 30). Módulo: Android.

**D-20 — Configuración segura y permisos por rol visibles.**
Cada ajuste explica su efecto. Los cambios con impacto (impuestos, métodos de pago, curvas de talla) muestran una vista previa y quedan en la bitácora. Los roles cajero, encargado de sucursal y administrador ven solo sus menús; los descuentos sobre un límite piden autorización de encargado.
Fundamento: configuraciones que rompen otros módulos (26); roles de gerente insuficientes (14). Módulo: Navegación, POS.

---

## 5. Limitaciones de la investigación

- **Las 6 URLs iniciales devolvieron 403** (G2, Capterra ×2, TrustRadius, FitSmallBusiness, TechnologyAdvice). No se leyeron y su contenido no se usó. Lo marcado [S] proviene de fragmentos que devolvió el buscador, no de una lectura completa: hay riesgo de sesgo de selección y de que esté fuera de contexto.
- **Reddit no se pudo consultar** (dominio bloqueado para el agente). Los foros oficiales (Shopify, Odoo, Frappe) lo sustituyen en parte, pero tienen sesgo hacia usuarios ya comprometidos con cada producto.
- **Mercado mexicano poco cubierto:** Alegra no tiene reseñas independientes y Bind solo tiene fragmentos de 59 opiniones. No se encontró evidencia de usuarios mexicanos de calzado en particular.
- **La documentación oficial describe capacidades, no satisfacción.** Varios artículos no documentan precisamente lo más relevante: la vista de stock por celda (Lightspeed), el selector de variantes nativo del POS de Odoo y la matriz de Zoho.
- **Los conteos de "n" son pequeños** (1 a 4 fuentes). Deben leerse como señales direccionales, no como estadística. Algunas reseñas son antiguas (2017–2023) y los productos pueden haber cambiado.
- **No hubo pruebas de uso ni capturas propias** de ningún sistema. Ninguna afirmación sobre la interfaz de terceros fue verificada de primera mano (estado: NO VERIFICADO).
- **Validación pendiente con usuarios reales de JAFORA** (cajeros y encargados de zapatería) antes de dar las decisiones por buenas. Las marcadas ⚠ requieren autorización por tocar el modelo de datos, el inventario o las transacciones.
