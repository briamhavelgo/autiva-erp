# Alta rápida: crear el dato que falta sin salir de la pantalla

Patrón del ERP (inspirado en Citrus D.10/L): si un formulario pide un dato que todavía no existe (un proveedor, una cuenta contable, un concepto, un motivo), el campo trae un acceso «＋ Nuevo» que abre un diálogo de alta. Al guardar, el dato queda en el selector y seleccionado, y el formulario de origen conserva lo que ya se había escrito.

## Dónde está hoy

| Dato | Se pide desde | Diálogo |
| --- | --- | --- |
| Proveedor | Nueva cuenta por pagar y factura de gasto (606) | `components/new-supplier-dialog.tsx` |
| Concepto de banco, caja o gasto | Nuevo movimiento | `finance/new-transaction-concept-dialog.tsx` |
| Financiera | Nueva venta | `sales/new/new-financing-institution-dialog.tsx` |
| Cuenta contable | Contrapartida del movimiento, cuenta del banco y de la caja, cuenta del concepto | `components/new-accounting-account-dialog.tsx` |
| Motivo de asiento | Asiento manual (nuevo o en edición) | `components/new-journal-reason-dialog.tsx` |

## Piezas

- `components/quick-create-dialog.tsx` — `QuickCreateDialog`: el diálogo. Se encarga del envío, del aviso (toast), del mensaje de error, del cierre y de limpiar el formulario. Los campos van como `children`.
- `components/quick-create-label.tsx` — `QuickCreateLabel`: la etiqueta del campo con el botón «＋ Nuevo» (o «＋ Nueva»).
- `lib/use-quick-create.ts` — `useQuickCreate(opciones)`: estado de apertura, opciones del selector (las de la página más las creadas) y `add`.
- `lib/quick-create.ts` — funciones puras (`mergeCreatedOptions`, `addCreatedOption`, `mergeCreatedNames`), con pruebas en `tests/quick-create.test.tsx`.

## Cómo agregar un punto nuevo

1. **La acción de servidor devuelve el dato creado** además del mensaje, por ejemplo `{ success: "Cuenta contable creada", account: { id, code, name } }`. Sin eso el selector no puede mostrar la opción nueva hasta recargar la página.
2. **Un diálogo delgado** sobre `QuickCreateDialog`. `withPermission` tipa la acción como `ActionResult`, así que se indica la forma real de la respuesta con los genéricos: `QuickCreateDialog<Dato, ActionResult & { account?: Dato }>`. `getCreated(resultado, enviado)` devuelve el dato nuevo, o `undefined` para dejar el diálogo abierto; el segundo argumento es el `FormData` enviado, útil cuando la acción no devuelve todo (el ámbito y el sentido de un concepto, por ejemplo).
3. **En el formulario de origen**: `QuickCreateLabel` en lugar de la etiqueta, `useQuickCreate` para las opciones, y el selector pasa a ser controlado para poder dejar seleccionado el dato nuevo (`onCreated={(dato) => { quick.add(dato); setValue(dato.id); }}`). Si el selector era no controlado (`defaultValue`), hay que cambiarlo a `value`/`onValueChange`.
4. **Revalida** las pantallas que listan el dato (`revalidatePath`) en la acción.

## Trampas

- **El envío del diálogo no debe llegar al formulario del padre.** El diálogo se dibuja en un portal, pero sus eventos de React suben por el árbol: sin `event.stopPropagation()` en el `onSubmit` del diálogo, guardar la cuenta nueva también enviaba la cuenta por pagar o el movimiento. `QuickCreateDialog` ya lo hace; no lo quites ni lo reemplaces por otro `<form>` propio. Aun así, donde el padre sea una pantalla completa, monta el diálogo al final, fuera del `<form>`.
- **Permisos:** el alta rápida usa la misma acción de servidor, con `withPermission`, que la pantalla propia del catálogo. No pongas el acceso donde el usuario no puede crear el dato (por ejemplo, un diálogo de ventas que ofrezca crear cuentas contables).
- **Duplicados:** si el dato puede repetirse (el RNC de un proveedor), la acción devuelve el existente y el diálogo ofrece usarlo (`errorExtra`), en vez de crear otro.
- **Datos desactivados:** si el selector solo lista los activos y el nombre es único, un dato desactivado no se puede ni crear ni elegir. La acción lo devuelve aparte (`inactive`) y el diálogo ofrece «Reactivar» con un RPC acotado (la financiera de la venta: `reactivate_financing_entity`).
- **No es para configuración compleja.** Un proveedor del exterior, una cuenta con padre o un concepto con reglas se crean en su pantalla de catálogo; el alta rápida pide solo lo mínimo para poder seguir.
