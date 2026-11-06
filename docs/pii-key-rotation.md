# Rotación de `PII_KEY` — Autiva

`PII_KEY` es la clave AES-256-GCM (64 hex) que cifra cédulas, RNC, certificados e-CF y credenciales de integración. El ciphertext mantiene el formato `iv:tag:data` (sin id de versión), pero el código soporta `PII_KEY_PREVIOUS`: al descifrar intenta la clave activa y, si falla, la anterior. Las escrituras nuevas siempre usan `PII_KEY`.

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

## 2. Rotación sin ventana (recomendada)

1. **Backup verificado** de la base y de los objetos (`docs/backup-retention.md`). Guardar también la clave vieja: sin ella, ese backup no se puede descifrar.
2. **Generar la clave nueva**:
   ```bash
   node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
   ```
3. **Configurar ambas claves** en el entorno (Vercel del ERP y cualquier app que cifre/descifre):
   - `PII_KEY` = clave nueva
   - `PII_KEY_PREVIOUS` = clave vieja
4. **Desplegar.** La app sigue leyendo datos viejos con el fallback y escribe con la clave nueva.
5. **Dry-run** del re-cifrado:
   ```bash
   pnpm --filter @autiva/erp db:reencrypt-pii
   ```
   Debe reportar `0 fallidas`. Si hay fallidas, `PII_KEY_PREVIOUS` no es la clave correcta: **no aplicar**.
6. **Aplicar**:
   ```bash
   RE_ENCRYPT_CONFIRM=YES pnpm --filter @autiva/erp db:reencrypt-pii -- --apply
   ```
   El script recorre `customers`, `dealers`, `supplier_tax_documents`, `mseller_tenant_configs` e `invoices.customer_snapshot.document_enc`. No imprime valores descifrados ni ciphertexts.
7. **Verificar**: repetir el dry-run (0 fallidas) y hacer smoke de cliente, factura, PDF, e-CF y 606/609.
8. **Retirar `PII_KEY_PREVIOUS`** del entorno. Conservar la clave vieja en el gestor de secretos junto a los backups que la usan.

Notas:

- Solo hay soporte para **una** clave anterior a la vez. Si se rota dos veces seguidas, terminar el re-cifrado de la primera rotación antes de iniciar la segunda.
- El script requiere `NEXT_PUBLIC_SUPABASE_URL`/`SUPABASE_URL` y `SUPABASE_SERVICE_ROLE_KEY` server-side. No se commitean claves.
- `invoices.customer_snapshot` se actualiza preservando el resto del JSON.

## 3. Contingencia con ventana (si no se puede usar el fallback)

1. Anunciar la ventana y detener escrituras de la app.
2. Re-cifrar todas las columnas y el snapshot con un script temporal server-side (service role), leyendo con la clave vieja y escribiendo con la nueva.
3. Verificar que las filas se descifran con la clave nueva y que los conteos no cambiaron.
4. Desplegar `PII_KEY` nueva y reiniciar.
5. Reactivar la app y hacer smoke.
6. Retirar la clave vieja, conservándola en el gestor de secretos.

## 4. Backups y claves

- Cada backup contiene datos cifrados con la `PII_KEY` vigente al momento del backup.
- Guardar un historial `fecha → versión/clave` en el gestor de secretos (nunca en el bucket de backups).
- Si se pierde la clave de un backup, ese backup es irrecuperable aunque el dump esté íntegro.

## 5. Evidencia de implementación (2026-10-26)

- `PII_KEY_PREVIOUS` implementado en `packages/database/src/pii.ts` con tests en `apps/erp/tests/pii.test.ts`.
- Script `apps/erp/scripts/reencrypt-pii.mjs` (`pnpm --filter @autiva/erp db:reencrypt-pii`), dry-run por defecto y `--apply` con confirmación.
- La nota de 2026-10-26 registró pendiente una rotación real en producción. Confirma el estado actual antes de planificarla; requiere backup verificado y ventana de observación.
