import { PageHeader } from "@/components/page-header";
import { CustomerForm } from "./customer-form";

export default function NewCustomerPage() {
  return (
    <div className="w-full">
      <PageHeader title="Nuevo cliente" description="Expediente único de compradores (PII cifrada)" />
      <CustomerForm />
    </div>
  );
}
