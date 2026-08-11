export function documentFileName(customerName: string, documentCode: string, suffix: string): string {
  const customer = customerName
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLocaleUpperCase("es-DO")
    .replace(/[^A-Z0-9-]+/g, "_")
    .replace(/^_+|_+$/g, "");
  const code = documentCode.toLocaleUpperCase("es-DO").replace(/[^A-Z0-9-]+/g, "_");
  return `${customer || "CLIENTE"}_${code}_${suffix}.pdf`;
}
