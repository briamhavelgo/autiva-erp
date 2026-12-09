# Runbook operativo: conciliación de números de cheque duplicados

## Alcance y clave de unicidad

La migración `20261208170000_bank_check_transfer_documents.sql` comprueba los números antes de crear el índice único. La clave es **concesionario (`dealer_id`) + cuenta bancaria (`bank_account_id`) + número (`document_number`)** para cheques (`document_kind = 'check'`) con número no nulo. No hay filtro por estado: los cheques anulados también cuentan y no liberan su número.

El preflight proyecta los cheques ya clasificados y los pagos elegibles que se clasificarán como cheque. Conserva el `document_number` existente; cuando falta, toma la referencia del pago tras recortar espacios y convertir vacío en nulo. Agrupa por la clave anterior y bloquea la migración si más de un movimiento produciría la misma clave. No usa `row_number()` para escoger un registro. El backfill conserva el número existente mediante `coalesce`; solo usa la referencia normalizada cuando no hay número previo.

## Detección operativa autorizada

1. Antes del rollout, usa únicamente la UI financiera/exportación autorizada para el rol y concesionario correspondiente. No consultes bases remotas, ejecutes SQL, ni copies resultados con PII a tickets, chats o documentos compartidos.
2. Revisa los posibles repetidos agrupando por concesionario, cuenta bancaria y número de cheque. Incluye movimientos activos y anulados. Verifica en la UI el estado, el movimiento/pago vinculado y los soportes disponibles; conserva los detalles identificables solo en el sistema autorizado.
3. Para comunicaciones generales, registra conteos y referencias enmascaradas, no nombres, números completos, datos de cuenta ni documentos personales.

Ejemplo sintético: `Cuenta-A / CHQ-XXX` aparece en dos movimientos, uno activo y otro anulado. Es una coincidencia que requiere revisión, no una instrucción para cambiar el número.

## Bloqueo, preservación y decisión

- Detén el rollout si el preflight detecta conflictos; no reintentes la migración hasta completar la conciliación y registrar una decisión contable.
- No renumeres la consigna, ni borres, sobrescribas o elijas automáticamente qué registro conservar. Preserva los registros originales, sus soportes, vínculos al pago y trazabilidad.
- Documenta la decisión en el canal restringido aprobado: responsable/actor, fecha, soportes revisados y resolución autorizada. No presentes este runbook ni el resultado del preflight como aprobación contable.
- Tras la decisión registrada, aplica únicamente el procedimiento aprobado por Contabilidad y vuelve a verificar la clave completa, incluidos anulados, antes de autorizar el rollout.

## Límites conocidos

La migración define el preflight y la clave, pero no especifica la pantalla/export autorizado, el canal o formato de aprobación contable ni el procedimiento para resolver una colisión. Confirma esos pasos con los responsables; este documento no afirma que se hayan revisado datos ni que exista una decisión aprobada.
