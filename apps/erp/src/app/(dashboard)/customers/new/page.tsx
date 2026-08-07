import { PageHeader } from "@/components/page-header";
import { CustomerForm } from "./customer-form";

export default function NewCustomerPage() {
  return (
    <div className="max-w-3xl">
      <PageHeader title="Nuevo cliente" description="Expediente único de compradores (PII cifrada)" />
      <CustomerForm />
    </div>
  );
}
