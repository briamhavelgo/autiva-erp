# Dependencia bloqueante — permuta y posting

**Fecha:** 2026-11-11  
**Estado:** bloqueado por flujo operativo incompleto. No se implementó un asiento simulado.

## Hallazgo

La búsqueda en el código y el esquema encontró:

- `vehicles.source = 'trade_in'` y el formulario de inventario permiten registrar una unidad recibida como canje.
- `dgii-607` reconoce “permuta” como medio de pago.
- El panel documental puede marcar “Incluye permuta”.
- **No existe** un campo operativo que vincule una `sale_order` con la unidad recibida, su comprobante de compra, su valor pactado o su recepción.
- **No existe** una tabla de liquidación del vehículo recibido ni un vínculo entre la compra de esa unidad y su futura factura de reventa.

## Por qué no se contabiliza

Un asiento de permuta requiere, como mínimo:

1. orden de venta que la origine;
2. vehículo recibido (`vehicle_id`) y propietario/proveedor;
3. valor pactado y moneda;
4. comprobante de compra o acto traslativo;
5. recepción/entrega del vehículo recibido;
6. costo por VIN y política de capitalización.

Sin esos datos, cualquier asiento usaría cuentas comodín o inventaría un vehículo que el flujo no ha recibido. Eso viola el plan (“no simular adquisición solo con un asiento manual ni duplicar compra/606”).

## Dependencia

Coordinar con:

- **#9**: recepción/permuta operativa.
- **#13**: compra al propietario de la unidad recibida.
- **#15**: vínculo con la futura factura de reventa.

## Criterio para desbloquear

Cuando exista el vínculo persistido, extender el motor con un evento `trade_in_purchase` o `trade_in_received` que:

- use el valor pactado y la moneda del acto;
- enlace el comprobante de compra y la recepción;
- registre inventario/costo por VIN sin duplicar la compra/606;
- conserve el origen, actor, fecha y versión de regla.

Mientras tanto, el evento de permuta permanece **bloqueado** y no se marca Task 8 completo.
