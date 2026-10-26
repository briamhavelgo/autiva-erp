# Rotación de `PII_KEY` — Autiva

`PII_KEY` es la clave AES-256-GCM (64 hex) que cifra cédulas, RNC, certificados e-CF y credenciales de integración. **Hoy no hay versionado de clave**: todos los textos cifrados usan la clave activa y no guardan un identificador de versión. Rotar la clave requiere una ventana de mantenimiento y un re-cifrado completo.

## 1. Inventario de datos cifrados

Columnas `*_enc`:

| Tabla | Columnas |
|---|---|
| `public.customers` | `cedula_enc`, `rnc_enc` |
| `public.dealers` | `ecf_cert_enc`, `ecf_cert_pass_enc` |
| `public.supplier_tax_documents` | `supplier_document_enc` |
| `public.mseller_tenant_configs` | `account_email_enc`, `account_password_enc`, `api_key_enc` |

Además, el snapshot JSON de la factura:

- `public.invoices.customer_snapshot->>'document_enc'`.

Los hashes `cedula_hash`/`rnc_hash`/`supplier_document_hash` son SHA-256 y **no dependen de `PII_KEY`**; no se recalculan al rotar.

## 2. Procedimiento (ventana de mantenimiento)

1. **Backup verificado** de la base y de los objetos (`docs/backup-retention.md`). Guardar también la clave vieja: sin ella, ese backup no se puede descifrar.
2. **Anunciar la ventana** y detener escrituras de la app (modo mantenimiento o pausa de los deployments). No rotar con la app escribiendo.
3. **Generar la clave nueva**:
   ```bash
   node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
   ```
4. **Re-cifrar** todas las columnas y el snapshot con un script temporal server-side (service role). El script debe:
   - leer cada fila con la clave vieja,
   - descifrar con el formato actual `iv:tag:data`,
   - cifrar con la clave nueva,
   - actualizar la fila,
   - contar filas y verificar una muestra al final.
   El script y las claves **no se commitean**. No imprimir valores descifrados en logs.
5. **Verificar** que las filas cifradas se descifran con la clave nueva y que los conteos no cambiaron.
6. **Desplegar `PII_KEY` nueva** en Vercel (ERP y cualquier app que cifre/descifre) y reiniciar.
7. **Reactivar** la app y hacer smoke: cliente con cédula, factura, PDF, e-CF, 606/609.
8. **Retirar la clave vieja** de los entornos, pero conservarla en el gestor de secretos junto a los backups que la usan.

## 3. Backups y claves

- Cada backup contiene datos cifrados con la `PII_KEY` vigente al momento del backup.
- Guardar un historial `fecha → versión/clave` en el gestor de secretos (nunca en el bucket de backups).
- Si se pierde la clave de un backup, ese backup es irrecuperable aunque el dump esté íntegro.

## 4. Mejora recomendada (pendiente)

Implementar versionado en el ciphertext (`v1:iv:tag:data`) y una variable `PII_KEY_PREVIOUS` para permitir rotación sin ventana de mantenimiento:

- descifrar con la clave actual y, si falla, con la anterior;
- re-cifrar en background;
- retirar la clave anterior cuando el conteo de filas migradas sea completo.

Mientras no exista ese versionado, la rotación es un procedimiento planificado y con la app detenida.
