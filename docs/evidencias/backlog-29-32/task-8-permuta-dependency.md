# Dependencia bloqueante — permuta y posting

**Fecha:** 2026-11-11  
**Estado:** vínculo operativo implementado y probado en local; la contabilización de la permuta sigue bloqueada por reglas C pendientes y por la política de cancelación/devolución.

## Hallazgo

La búsqueda en el código y el esquema encontró:

- `vehicles.source = 'trade_in'` y el formulario de inventario permiten registrar una unidad recibida como canje.
- `dgii-607` reconoce “permuta” como medio de pago.
- El panel documental puede marcar “Incluye permuta”.
- **Existe** `sale_trade_ins` con vínculo same-dealer a venta, unidad recibida, titular y documento del expediente, valor/moneda y recepción.
- Existe el RPC autorizado `register_sale_trade_in`, auditoría y guardas para impedir que el vehículo vendido sea su propia permuta o que se registre en una venta cancelada.
- Existe panel/formulario en el detalle de venta y la cancelación se oculta cuando hay permuta.
- La facturación también se bloquea mientras el valor de la permuta no se aplique, tanto en la UI como en la base.
- **Sigue faltando** la reventa de la unidad recibida, la aplicación del valor a la operación y la liquidación/cancelación con efectos en inicial y saldos.

## Por qué no se contabiliza

El vínculo operativo ya reúne los datos 1–5 en el caso QA. Aun así no se contabiliza porque falta la política contable aprobada (6), la aplicación del valor y el tratamiento de la reventa. Un asiento de permuta requiere, como mínimo:

1. orden de venta que la origine;
2. vehículo recibido (`vehicle_id`) y propietario/proveedor;
3. valor pactado y moneda;
4. comprobante de compra o acto traslativo;
5. recepción/entrega del vehículo recibido;
6. costo por VIN y política de capitalización.

Sin esos datos, cualquier asiento usaría cuentas comodín o inventaría un vehículo que el flujo no ha recibido. Eso viola el plan (“no simular adquisición solo con un asiento manual ni duplicar compra/606”).

## Dependencia

Coordinar con:

- **#9**: diseño de valoración, vínculo de operaciones, diferencias y cancelación: https://trello.com/c/pVjPVDpr.
- **#13**: aplicación del valor a la venta, sin registrarlo como efectivo: https://trello.com/c/U8nnc01j.
- **#15**: recepción de la unidad y vínculo con su adquisición y venta original: https://trello.com/c/hVmpDcvR.
- La futura factura de reventa debe mantener trazabilidad con la unidad recibida; no se atribuye este requisito exclusivamente a una de esas tarjetas.

## Criterio para desbloquear

Cuando exista el vínculo persistido, extender el motor con un evento `trade_in_purchase` o `trade_in_received` que:

- use el valor pactado y la moneda del acto;
- enlace el comprobante de compra y la recepción;
- registre inventario/costo por VIN sin duplicar la compra/606;
- conserve el origen, actor, fecha y versión de regla.

Mientras tanto, el evento de permuta permanece **bloqueado** y no se marca Task 8 completo.
