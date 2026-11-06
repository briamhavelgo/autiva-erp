# Informe de Auditoría Técnica y Seguridad: ERP @apps/erp/

> **Actualización 2026-10-19:** este documento es una línea base histórica. Varios hallazgos ya están mitigados en el código actual: `withPermission` cubre las Server Actions (SEC-01), la emisión usa el RPC atómico `emit_invoice_transaction` (SEC-02), las listas principales usan paginación server-side (SEC-03) y cédula/RNC tienen validación de formato (SEC-04). Además se añadieron RBAC en base de datos, inmutabilidad de facturas, storage privado y bloqueo de secuencias fiscales. La fuente de verdad es `AGENTS.md` + el código, no este informe.
>
> **Riesgo de dependencias (actualización 2026-10-26):** `next` quedó en `15.5.28` y `postcss`/`@supabase/auth-js` tienen overrides parchados. Queda **1 advisory alto**: `node-forge@1.4.0` vía `dgii-ecf` (el advisory pide >=1.4.1, que aún no está publicado). `xlsx` se resolvió con el alias `@e965/xlsx@0.20.3`. Ver §6.2.
>
> **Actualización 2026-10-28 (revisión OWASP):** SEC-01 y las brechas de RLS quedaron cerradas en la migración `20261028133839_security_hardening_rbac.sql`: `authenticated` ya no puede INSERT/DELETE `profiles`, las escrituras siguen la matriz de módulos y `current_dealer_id()`/`has_role()` fallan cerrado para perfiles inactivos o dealers suspendidos. Evidencia: `supabase/tests/security_hardening_rls.test.sql`. Los PDF de factura/contrato exigen `canViewModule` y la acción de OpenCode en CI está fijada por SHA.
>
> Los hallazgos, puntuaciones, fragmentos vulnerables y advisory de dependencias de este informe son una fotografía histórica. No uses sus fragmentos de código como implementación; verifica el código y `pnpm audit --prod` antes de tomar decisiones actuales.

## 1. Resumen Ejecutivo
- **Score General:** 6.5/10
- **Nivel de Riesgo Global:** Crítico
- **Resumen de Hallazgos:** 
  
| Severidad | Cantidad | Impacto Principal |
| :--- | :---: | :--- |
| **Crítica** | 1 | Riesgo legal/fiscal con DGII por salto de NCF e integridad de datos. |
| **Alta** | 1 | Escalada de privilegios horizontales en mutaciones (Bypass ABAC). |
| **Media** | 1 | Truncamiento de datos silencioso en listas mayores a 200 registros. |
| **Baja** | 1 | Calidad de datos afectada por validaciones de backend muy permisivas. |

---

## 2. Análisis Detallado de Vulnerabilidades de Seguridad

- **[SEC-01] Bypass de Autorización (RBAC) en Server Actions**
  - **Severidad:** Alta
  - **Ubicación:** Todos los manejadores en `apps/erp/src/app/(dashboard)/*/actions.ts` (Ej. `inventory/actions.ts`, `sales/actions.ts`).
  - **Descripción del Riesgo:** Las Server Actions validan que el usuario posea una sesión válida y pertenezca al `dealer_id`, pero no validan explícitamente los roles operativos frente a los módulos (`canEditModule`). Dado que la base de datos (Migración `09_rbac_rls.sql`) únicamente bloquea las escrituras al rol `viewer`, cualquier empleado con un rol superior (ej. un `mechanic`) puede eludir el componente visual `RoleGate` y enviar una petición HTTP POST directa para crear órdenes de venta, facturar o editar vehículos sin tener autorización para dichos módulos.
  - **Código Vulnerable:**
    ```typescript
    // apps/erp/src/app/(dashboard)/inventory/actions.ts
    export async function createVehicleAction(_prev: ActionResult, formData: FormData): Promise<ActionResult> {
      const dealerId = await currentDealerId();
      if (!dealerId) return { error: "Sin concesionario" };
      // [!] Falla: No se verifica si el rol tiene acceso a 'inventory'
      
      const parsed = vehicleSchema.safeParse(Object.fromEntries(formData));
      // ... Supabase insert ...
    }
    ```
  - **Solución / Código Corregido:**
    ```typescript
    // apps/erp/src/app/(dashboard)/inventory/actions.ts
    import { canEditModule } from "@/lib/permissions";

    export async function createVehicleAction(_prev: ActionResult, formData: FormData): Promise<ActionResult> {
      const dealerId = await currentDealerId();
      if (!dealerId) return { error: "Sin concesionario" };

      const supabase = await createSupabaseServerClient();
      const { data: user } = await supabase.auth.getUser();
      const { data: profile } = await supabase.from("profiles").select("role").eq("id", user.user?.id).maybeSingle();
      
      if (!canEditModule(profile?.role, "inventory")) {
        return { error: "Acceso denegado. No tienes permisos en este módulo." };
      }

      const parsed = vehicleSchema.safeParse(Object.fromEntries(formData));
      // ... Supabase insert ...
    }
    ```
    *(Recomendación Arquitectónica: Abstraer esta lógica en una Higher-Order Function `withPermission("inventory", action)`).*

- **[SEC-02] Riesgo de Cumplimiento DGII e Integridad de Datos (Falta de Transacciones ACID)**
  - **Severidad:** Crítica
  - **Ubicación:** `apps/erp/src/app/(dashboard)/sales/actions.ts` (`emitInvoiceAction`)
  - **Descripción del Riesgo:** La función ejecuta múltiples llamadas REST asíncronas de manera secuencial (Obtener `next_ncf`, Insertar Factura, Insertar Líneas, Financiamiento, Actualizar Orden). Si la inserción de la factura o sus líneas falla (por caída de red, validación o timeout), el RPC `next_ncf` **ya habrá incrementado y comprometido el NCF en la base de datos**. Esto provoca un salto o hueco irreparable en la secuencia de comprobantes, lo cual es penalizable por la DGII. Adicionalmente, registros financieros podrían quedar huérfanos.
  - **Código Vulnerable:**
    ```typescript
    // Se consume el NCF definitivamente en BD:
    const { data: ncf, error: ncfError } = await supabase.rpc("next_ncf", { p_dealer: dealerId, p_type: "B01" });
    
    // Si la siguiente línea falla, el NCF se pierde para siempre:
    const { data: invoice, error: invError } = await supabase.from("invoices").insert({ ... });
    if (invError) return { error: `Factura: ${invError.message}` }; // Aborto silencioso sin Rollback
    ```
  - **Solución / Código Corregido:**
    Toda la lógica de facturación debe encapsularse en un único RPC (Función de PostgreSQL) para garantizar la atomicidad (Transacción). Si algo falla, el `next_ncf` hará Rollback automáticamente.
    ```sql
    -- Nueva migración SQL:
    CREATE OR REPLACE FUNCTION public.emit_invoice_transaction(p_order_id uuid, p_dealer_id uuid)
    RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER AS $$
    DECLARE
      v_ncf text;
      v_invoice_id uuid;
    BEGIN
      -- 1. Consume NCF (Bloquea fila con FOR UPDATE internamente)
      SELECT code INTO v_ncf FROM public.next_ncf_internal(p_dealer_id, 'B01');
      
      -- 2. Inserta la factura
      INSERT INTO public.invoices (dealer_id, order_id, ncf, ...)
      VALUES (p_dealer_id, p_order_id, v_ncf, ...) RETURNING id INTO v_invoice_id;
      
      -- 3. Si ocurre una excepción aquí, Postgres hace ROLLBACK del NCF automáticamente.
      -- Insertar lineas, amortizaciones, etc...
      
      RETURN jsonb_build_object('invoice_id', v_invoice_id, 'ncf', v_ncf);
    END;
    $$;
    ```
    ```typescript
    // En Next.js Server Action:
    export async function emitInvoiceAction(_prev: ActionResult, formData: FormData): Promise<ActionResult> {
      // ... Validaciones ...
      const { data, error } = await supabase.rpc("emit_invoice_transaction", { p_order_id: orderId, p_dealer_id: dealerId });
      if (error) return { error: error.message };
      return { success: `Factura emitida con NCF ${data.ncf}` };
    }
    ```

- **[SEC-03] Truncamiento de Datos por Límites de Consulta Rígidos**
  - **Severidad:** Media
  - **Ubicación:** `inventory/page.tsx`, `sales/page.tsx`
  - **Descripción del Riesgo:** Las vistas de datos utilizan `.limit(200)` y envían el arreglo completo al `DataTable` (Client Component). Cuando un dealer supera los 200 registros, el sistema silencia la existencia del registro 201 en adelante. No hay forma de llegar a ellos.
  - **Código Vulnerable:**
    ```typescript
    const { data: vehicles } = await supabase.from("vehicles").select("...").limit(200);
    ```
  - **Solución / Código Corregido:**
    Implementar Server-Side Pagination leyendo `searchParams`.
    ```typescript
    const page = Number(searchParams?.page) || 1;
    const pageSize = 50;
    const { data: vehicles, count } = await supabase
      .from("vehicles")
      .select("...", { count: 'exact' })
      .range((page - 1) * pageSize, page * pageSize - 1);
    ```

- **[SEC-04] Exposición a Formatos Inválidos por Validación Zod Superficial**
  - **Severidad:** Baja
  - **Ubicación:** `customers/actions.ts`
  - **Descripción del Riesgo:** El esquema acepta cualquier string en cédula y rnc. Un usuario puede introducir "123" y el sistema lo cifrará, impactando la calidad de los datos del ERP y fallando en posibles reportes a la DGII.
  - **Solución / Código Corregido:**
    ```typescript
    const customerSchema = z.object({
      // ...
      cedula: z.string().regex(/^\d{11}$/, "La cédula debe tener exactamente 11 dígitos numéricos").optional(),
      rnc: z.string().regex(/^\d{9}$/, "El RNC debe tener exactamente 9 dígitos numéricos").optional(),
    });
    ```

---

## 3. Calidad de Código y Arquitectura

- **Fortalezas del módulo:**
  - **Protección de Datos (PII):** Excelente implementación de cifrado en reposo (AES-256-GCM) para datos sensibles (`cedula_enc`, `rnc_enc`) y uso de Hashes (`cedula_hash`) para permitir búsquedas deterministas sin comprometer los datos en texto claro.
  - **Multi-Tenant (RLS):** Sólida configuración de RLS (`dealer_id = current_dealer_id()`), que aísla correctamente los datos entre clientes SaaS previniendo Cross-Tenant Data Leaks.
  - **Ausencia de Estado Global innecesario:** La decisión de no usar `react-hook-form` o `zustand`, delegando en Server Actions puras con `useActionState`, simplifica el árbol de componentes.

- **Oportunidades de mejora y refractores necesarios:**
  - **Abstracción de Server Actions:** Hay muchísima duplicación de código (ej. traer `dealerId`, instanciar el cliente Supabase, manejar los catch de errores).
    *Ejemplo de mejora:*
    ```typescript
    export const createVehicleAction = withDealerAuth("inventory", async (formData, { dealerId, supabase, user }) => {
      // lógica limpia sin repetirse
    });
    ```
  - **Manipulación de Formularios:** El uso de `Object.fromEntries(formData)` es riesgoso en arrays y checkboxes. Se sugiere adoptar `zod-form-data` para evitar parseos de string a boolean `formData.get("is_company") === "on"` manuales y poco escalables.

---

## 4. Rendimiento y Escalabilidad

- **Puntos críticos de optimización:**
  - En la vista de detalle de inventario (`[id]/page.tsx`), las llamadas paralelas a costos y salidas (`Promise.all`) son eficientes. No obstante, en la vista principal (`sales/page.tsx`), cargar los `customers(full_name)` y `vehicles(make...)` para toda la tabla puede degradar el rendimiento a medida que los datos crezcan si no se implementan índices combinados en la base de datos o Server-Side Pagination.
- **Recomendaciones para alta carga:**
  - Migrar los Client Components masivos (DataTables completas) hacia arquitecturas Server-Driven, pasando los filtros por URL Search Params. Esto disminuirá enormemente el tamaño del JS Bundle y el TTI (Time to Interactive).
  - Añadir índices compuestos en PostgreSQL para búsquedas comunes en los Dashboards (e.g. `CREATE INDEX ON public.vehicles (dealer_id, status, make)`).

---

## 5. Plan de Acción y Priorización (Roadmap de Corrección)

- **Matriz de Prioridades:**

| Fase | Tarea | Esfuerzo | Impacto |
| :--- | :--- | :---: | :---: |
| **Quick Wins (HOY)** | Abstraer validador de Roles `canEditModule` y colocarlo en el tope de todos los `actions.ts`. | Bajo | Alto |
| **Quick Wins (HOY)** | Añadir Regex a los esquemas Zod (Cédula/RNC). | Bajo | Bajo |
| **Mediano Plazo (Sprint 1)** | Reescribir `emitInvoiceAction` como un **Postgres RPC transaccional** para amarrar la generación del NCF a la inserción de la factura. | Medio | Crítico |
| **Mediano Plazo (Sprint 2)** | Implementar Server-Side Pagination en `DataTable` y remover el `limit(200)`. Reemplazar `Object.fromEntries` con librerías robustas para SSR-Forms. | Alto | Medio |

- **Checklist de Verificación Final:**
  - [ ] Intento de ataque vía `curl` POST a `/inventory/actions` con credenciales de un "Mecánico": el sistema responde HTTP 403 o error de permisos.
  - [ ] Falla intencionada de inserción en `invoice_lines` dentro del ERP: el NCF no se incrementa, manteniendo la tabla `ncf_sequences` intacta.
  - [ ] Listado de ventas: Agregar 205 órdenes falsas en la BD, verificar que la paginación muestra la página 1 a la 5 correctamente.

## 6. Hardening 2026-10-26

### 6.1 Privilegios de funciones en Supabase

Los advisors de producción marcaban **36 funciones `SECURITY DEFINER` ejecutables por `anon`** (incluidos `admin_*`, `dealer_*`, `provision_demo` y triggers), 4 funciones con `search_path` mutable y `auth_leaked_password_protection` desactivado. Las funciones críticas ya validan `is_superadmin()`/`has_role()`/`auth.uid()`, por lo que no se encontró un bypass directo; el problema era superficie de ataque innecesaria y riesgo de regresión.

Mitigación:

- Migración `supabase/migrations/20261026120000_function_privileges_hardening.sql`:
  - revoca `EXECUTE` de todos los triggers a `public`, `anon` y `authenticated`;
  - deja `anon` solo en `get_invitation_details` y `accept_dealer_invitation`;
  - concede `authenticated`/`service_role` a los RPCs de la app;
  - fija `search_path` en `set_updated_at`, `pii_normalize`, `pii_hash` y `reset_customer_document_verification`.
- pgTAP `supabase/tests/function_privileges.test.sql` verifica que `anon` no ejecute RPCs/triggers fuera del flujo de invitación.
- `mseller_tenant_configs` sin policy es **intencional**: grants revocados, solo `service_role`, 0 filas.
- **Leaked password protection:** requiere **Supabase Pro o superior** (documentación de Supabase Auth). El proyecto está en Hobby, así que no se puede activar; el advisor seguirá mostrando el WARN. Riesgo aceptado hasta el upgrade, con estas compensaciones: signup público cerrado, cuentas creadas por admin/invitación, `passwordSchema` de 8+ caracteres con número y carácter especial, recuperación por OTP y rate limits de Supabase Auth. Revisar al pasar a Pro.
- Los 97 foreign keys sin índice son un tema de performance, no de seguridad; quedan para una tanda aparte.

### 6.2 Riesgo aceptado: `node-forge@1.4.0`

- `pnpm audit --prod` deja 1 advisory alto: `node-forge@1.4.0` vía `dgii-ecf`. No existe `1.4.1` publicado.
- La vulnerabilidad (GHSA-86w9-cpqp-85rv) afecta la **verificación** de firmas RSA PKCS#1 v1.5. En Autiva `dgii-ecf` se usa para **firmar** el XML saliente de e-CF; no se verifican firmas de terceros no confiables. El canal con DGII es TLS.
- Mitigaciones: uso exclusivamente server-side, sin input de usuario en la firma, certificados y passphrase cifrados, revisión en cada upgrade.
- Se acepta el riesgo hasta que exista una versión parcheada; si se agrega un gate de `pnpm audit` en CI, este advisory debe ir en una allowlist documentada.
