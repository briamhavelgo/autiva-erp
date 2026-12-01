"use client";

import { Button } from "@autiva/ui/components";

export function AccountingReportExportButtons({ formId }: { formId: string }) {
  function exportReport(format: "csv" | "pdf" | "xlsx") {
    const form = document.getElementById(formId);
    if (!(form instanceof HTMLFormElement)) return;

    const params = new URLSearchParams();
    new FormData(form).forEach((value, key) => {
      if (typeof value === "string" && value) params.set(key, value);
    });
    params.set("format", format);
    window.location.assign(`/api/accounting/reports/export?${params.toString()}`);
  }

  return (
    <>
      <Button type="button" variant="outline" size="sm" onClick={() => exportReport("csv")}>Exportar CSV</Button>
      <Button type="button" variant="outline" size="sm" onClick={() => exportReport("pdf")}>Exportar PDF</Button>
      <Button type="button" variant="outline" size="sm" onClick={() => exportReport("xlsx")}>Exportar Excel</Button>
    </>
  );
}
