import { PageHeader } from "@/components/page-header";
import { requireModuleEdit } from "@/lib/module-access";
import { CustomerForm } from "./customer-form";

export default async function NewCustomerPage() {
  await requireModuleEdit("customers");
  return (
    <div className="w-full">
      <PageHeader
        title="Nuevo cliente"
        description="Expediente único de compradores (PII cifrada)"
        backHref="/customers"
        backLabel="Volver a clientes"
      />
      <CustomerForm />
    </div>
  );
}
