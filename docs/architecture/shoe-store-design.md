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
