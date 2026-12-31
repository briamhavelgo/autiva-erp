import { Document, Page, StyleSheet, Text, View } from "@react-pdf/renderer";
import {
  catalogGroupLabel,
  type CatalogRow
} from "@/lib/accounting-catalog-export";

const styles = StyleSheet.create({
  page: { padding: 34, paddingBottom: 46, fontFamily: "Helvetica", fontSize: 8, color: "#17212b" },
  header: { marginBottom: 16, paddingBottom: 8, borderBottomWidth: 1, borderBottomColor: "#475569" },
  eyebrow: { color: "#64748b", fontSize: 7, marginBottom: 4 },
  title: { fontSize: 17, fontWeight: 700 },
  table: { width: "100%" },
  row: { minHeight: 18, flexDirection: "row", alignItems: "center", borderBottomWidth: 0.5, borderBottomColor: "#cbd5e1" },
  alternateRow: { backgroundColor: "#f8fafc" },
  headerRow: { backgroundColor: "#e8eef3", fontWeight: 700 },
  level: { width: "6%", padding: 3 },
  code: { width: "14%", padding: 3 },
  name: { width: "39%", padding: 3 },
  group: { width: "11%", padding: 3 },
  postable: { width: "8%", padding: 3 },
  category: { width: "9%", padding: 3 },
  parent: { width: "13%", padding: 3 },
  empty: { marginTop: 16, color: "#64748b" },
  footer: { position: "absolute", right: 34, bottom: 20, color: "#64748b", fontSize: 7 }
});

export function AccountingCatalogPdf({ rows, statusLabel, accountCodes }: {
  rows: CatalogRow[];
  statusLabel: string;
  accountCodes?: ReadonlyMap<string, string>;
}) {
  const generatedAt = new Date().toLocaleString("es-DO");
  const codes = accountCodes ?? new Map(rows.map((row) => [row.id, row.code]));

  return (
    <Document title="Catálogo de cuentas">
      <Page size="A4" wrap style={styles.page}>
        <View style={styles.header} fixed>
          <Text style={styles.eyebrow}>AUTIVA ERP · CONTABILIDAD</Text>
          <Text style={styles.title}>Catálogo de cuentas</Text>
          <Text style={styles.eyebrow}>Filtro: {statusLabel}</Text>
        </View>
        {rows.length > 0 ? (
          <View style={styles.table}>
            <View style={[styles.row, styles.headerRow]} fixed>
              <Text style={styles.code}>Identificador</Text>
              <Text style={styles.name}>Nombre</Text>
              <Text style={styles.group}>Grupo</Text>
              <Text style={styles.level}>Nivel</Text>
              <Text style={styles.postable}>Tipo</Text>
              <Text style={styles.category}>Categoría</Text>
              <Text style={styles.parent}>Cuenta Padre</Text>
            </View>
            {rows.map((row, index) => (
              <View key={row.id} wrap={false} style={[styles.row, index % 2 === 1 ? styles.alternateRow : {}]}>
                <Text style={styles.code}>{row.code}</Text>
                <Text style={styles.name}>{row.name}</Text>
                <Text style={styles.group}>{catalogGroupLabel(row.group_key)}</Text>
                <Text style={styles.level}>{row.level}</Text>
                <Text style={styles.postable}>{row.is_postable ? "Detalle" : "General"}</Text>
                <Text style={styles.category}>{row.category === "auxiliar" ? "Auxiliar" : "Control"}</Text>
                <Text style={styles.parent}>{row.parent_id ? codes.get(row.parent_id) : ""}</Text>
              </View>
            ))}
          </View>
        ) : (
          <Text style={styles.empty}>No hay cuentas para este filtro.</Text>
        )}
        <Text
          fixed
          style={styles.footer}
          render={({ pageNumber, totalPages }) => `Generado ${generatedAt} · Página ${pageNumber} de ${totalPages}`}
        />
      </Page>
    </Document>
  );
}
