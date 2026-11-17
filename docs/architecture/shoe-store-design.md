# Diseño de catálogo e inventario de zapatería

## Decisión de compatibilidad

No se transformarán ni eliminarán documentos reales automáticamente. Product seguirá identificando el registro comercial existente. Se añadirá un modo explícito de modelo de calzado y una colección ProductVariant para SKU vendibles por talla y color. Los registros antiguos conservarán su camino operativo.

## Modelo previsto

- Product: empresa, código de modelo, nombre, marca, categoría, descripción, fotos y estado. En modo variante no se venderá directamente.
- ProductVariant: empresa, producto, SKU, código de barras opcional, talla y sistema (MX/EU/US/UK/CM), color, costo, precio y mínimo. SKU único por empresa, combinación única producto/talla/sistema/color, código de barras único cuando existe.
- VariantStock: empresa, sucursal, variante y cantidad entera no negativa. Colección separada del inventario heredado para preservar su índice único sucursal/producto sin ejecutar una migración destructiva.
- InventoryMovement: actor, empresa, sucursal, SKU/variante o producto heredado, motivo, antes, delta, después y documento origen.
- Venta/compra: varias líneas con referencias y snapshot de talla, color, SKU y precio/costo. Precios del servidor. Cálculos en centavos; se conserva el formato monetario decimal del contrato existente.
- Transferencia: dos movimientos enlazados dentro de una transacción, misma empresa, sucursales diferentes activas.
- Idempotencia: clave por operación y empresa; se rechazará reutilización con payload distinto. Auditoría y efectos de stock/finanzas deben confirmarse juntos.

## Reglas

No permitir cantidades fraccionarias, inventario negativo, referencias de otra empresa, variantes/modelos inactivos ni ventas del producto padre de variantes. No reutilizar SKU histórico de forma que altere comprobantes.
Cancelaciones y devoluciones generarán movimientos compensatorios trazables; no borrarán ventas.
El primer comprobante es un ticket administrativo, no un CFDI ni un documento fiscal. No se inventarán impuestos ni información real.
La implementación de estas entidades comenzará después de aprobar los controles críticos de la Fase 1.

## Validación requerida

Casos positivos y negativos por rol y empresa, concurrencia, rollback, duplicados normalizados, compatibilidad con registros heredados y flujo compra→stock→venta→devolución. UI y Android se validarán por separado.

## Implementación de catálogo (Fase 2)
Product.kind distingue legacy y style de forma inmutable. ProductVariant y SkuReservation son aditivos. Se conserva la unicidad histórica de SKU vendibles por empresa entre ambas colecciones. Los índices se esperan antes de aceptar tráfico en el arranque de API.
GET /catalog/models, GET /catalog/variants y sus POST/PATCH están disponibles. Los contratos de lectura viven en packages/types. El catálogo persiste metadatos; VariantStock y el ledger de movimientos pertenecen a la fase siguiente.

## Inventario y comercio (Fase 3A)
Las colecciones VariantStock, InventoryMovement, StockTransfer y OperationReceipt son aditivas. Los servicios stockService/tradeService confirman saldos, documentos, finanzas, ledger y auditoría en la misma transacción. Las claves de idempotencia incluyen actor; no se expiran para evitar duplicar reintentos antiguos. Los registros heredados sin clave siguen admitidos para compatibilidad. Los conteos físicos nuevos exigen expectedQuantity. Devoluciones parciales distribuyen el neto con aritmética BigInt en centavos, sin modificar precios históricos.
