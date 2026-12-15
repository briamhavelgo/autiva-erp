# Plantillas reutilizables para ventas

Paquete de 26 modelos Markdown con variables `{{campo}}`, compatible con la carga de versiones del editor en `/settings/documents`. El catálogo JSON identifica campos, procedencia, condición y fase. Todos los archivos del paquete son borradores; no se crean ni aprueban registros en la base de datos al generar el paquete.

## Selección y aplicación

| Grupo | Plantillas seleccionadas | Aplicación |
|---|---|---|
| Base de venta | Contrato de venta, cuadre, cierre, declaración de depósitos, reconocimiento de operación | Contado, banco y financiamiento interno según expediente |
| Entrega | Conduce de entrega, declaración de responsabilidad y recepción, garantía del vehículo | Entrega al comprador |
| Crédito interno | Garantía mobiliaria, pagaré con vehículo, pagaré sin vehículo, declaración jurada de adquisición, instrucciones de depósitos, autorización de transferencia | Financiamiento interno total o completivo; seleccionar pagarés según el expediente |
| Aprobación | Carta de aprobación de préstamo | Emisión por el acreedor autorizado; una carta recibida de un banco o tercero se adjunta |
| Permuta | Autorización de venta del recibido, contrato del recibido, conduce de recepción | Ventas con vehículo recibido, incluso contado con permuta |
| Trámites | Poder de retiro de matrícula, carta DGII | Cuando el trámite lo requiera |
| Desembolso y comisión | Autorización de entrega de cheque, solicitud de comisión, autorización de información del préstamo y autorización para saldar préstamo | Cuando exista banco, cheque, comisión o deuda previa |
| Condicionales | Reconocimiento de descuento, compromiso de anular pagaré | Descuento concedido o pagaré sujeto a entrega de matrícula |
| Cumplimiento | Ficha «Conozca su Cliente» (`conozca_cliente`) | Antes de confirmar la venta; se imprime con los datos del cliente, se llena a mano y se firma |

La procedencia (importado, comprado a tercero, consignado o recibido) es independiente de las fuentes de pago. El vehículo vendido y el recibido conservan variables distintas. La consignación para aplicar su producto futuro al inicial debe conservar esa condición; no equivale a un pago ya cobrado.

Las modalidades combinadas reúnen los documentos base y sus complementos sin duplicarlos. `sale-document-requirements.ts` sigue siendo la regla operativa actual del ERP. El catálogo de este paquete documenta una selección de formatos y no modifica esa regla. Las condiciones de cada contrato y los importes de cada operación deben completarse antes de emisión.

## Uso en el ERP

1. Crear o seleccionar la plantilla por su código de `catalogo.json`.
2. Cargar el archivo `.md` como una versión en borrador.
3. Asignar fase, modalidad y campos requeridos. Revisar la aplicabilidad con la tabla anterior: la modalidad heredada del catálogo base no representa todas las combinaciones posibles.
4. Completar los campos que no provienen automáticamente de la orden. El catálogo del editor aún no contiene todas las variables de estos formatos; aparecen como campos pendientes en la vista previa.
5. Revisar contenido, firmantes y condiciones antes de aprobar una versión. Conservar por separado el documento generado y su copia firmada.

La garantía existente contiene una cobertura fija; no debe aplicarse automáticamente a operaciones con cobertura distinta. Hay ejemplos originales con plazos diferentes. La carta de aprobación y el cierre nuevos son formatos resumidos que deben contrastarse con los formatos internos antes de su aprobación. El cierre usa los resultados del cuadre validado; no replica fórmulas de Excel.

El contrato de venta cubre contado y financiamiento mediante el desglose de inicial y monto financiado; en contado, el monto financiado debe ser cero. Para una financiera externa, el dealer define al configurar su financiera de confianza los marcadores `external_financier_name`, `external_financing_rate`, `external_financing_currency`, `external_financing_amount` y `external_financing_gps_insurance_basis`. No hay financiera, tasa, moneda, monto ni regla fija de GPS/seguro preestablecidos. Completar los valores aplicables o indicar que no aplican antes de emitir.

El catálogo declara en `pending_variables` los datos legales que el ERP aún no captura para contrato y recepción. En el contrato quedan pendientes nacionalidad y estado civil de las partes, datos de matrícula, destinatario de matrícula, ciudad, apoderado y datos notariales; en recepción, ciudad y datos notariales. Negocio debe definir cómo completar y validar estos marcadores antes de considerar una plantilla para aprobación. No se infieren ni se sustituyen por datos inventados.

## Archivos excluidos y pendientes

- Placas provisionales, autorizaciones de pago DGII, comprobantes y aprobaciones bancarias recibidas: anexos originales del expediente.
- Archivos de búsquedas web (`https.docx`): excluidos del catálogo.
- Solicitud de crédito: falta el formato fuente; no se inventó un formulario aprobado.
- Ficha «Conozca su Cliente»: no existe un formulario oficial único de la DGII. `conozca_cliente.md` es un modelo propio basado en los datos mínimos del art. 23 de la Norma General DGII 02-2018 (persona física y jurídica, representante, beneficiarios finales, PEP, origen de fondos, documentos anexos, declaración y uso interno). Solo usa variables que toda venta resuelve (cliente, documento, dealer, fecha y orden); el resto son líneas en blanco para llenar a mano. Cada empresa lo ajusta copiando la plantilla en `/settings/documents`.
- Los marcadores legales listados en `pending_variables` requieren definición de Negocio porque no se capturan hoy en los datos de venta; no se consideran aprobados ni se autocompletan.
- Incautación y venta por entrega voluntaria ante atraso: se conservan en los originales como documentos del proceso de recuperación, fuera del paquete de venta. Su clasificación previa como faltantes queda corregida: existen fuentes locales en `docs/expedientes`.
- Contratos con comprador en blanco: se utiliza un contrato parametrizado con partes identificadas. No se crea una versión destinada a firma con partes sin completar.
- Copias con sufijos `(1)`, `(2)`, etc.: no crean plantillas distintas por sí solas. Las variantes de garantía, préstamo o banco deben revisarse antes de consolidarse.

## Regeneración

Desde la raíz: `node apps/erp/scripts/build-sales-template-pack.mjs`.

El script reutiliza los 22 modelos existentes de `docs/plantillas-limpias` sin modificarlos y añade cierre, conduce de recepción, contrato del recibido y carta de aprobación. Mantiene los cambios previos del proyecto y no ejecuta semillas ni migraciones.
