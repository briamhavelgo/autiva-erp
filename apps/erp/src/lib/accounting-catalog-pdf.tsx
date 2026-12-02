import { Document, Page, StyleSheet, Text, View } from "@react-pdf/renderer";
import { catalogGroupLabel, type CatalogRow } from "@/lib/accounting-catalog-export";

const styles = StyleSheet.create({
  page: { padding: 34, paddingBottom: 46, fontFamily: "Helvetica", fontSize: 8, color: "#17212b" },
  header: { marginBottom: 16, paddingBottom: 8, borderBottomWidth: 1, borderBottomColor: "#475569" },
  eyebrow: { color: "#64748b", fontSize: 7, marginBottom: 4 },
  title: { fontSize: 17, fontWeight: 700 },
  table: { width: "100%" },
  row: { minHeight: 18, flexDirection: "row", alignItems: "center", borderBottomWidth: 0.5, borderBottomColor: "#cbd5e1" },
  alternateRow: { backgroundColor: "#f8fafc" },
  headerRow: { backgroundColor: "#e8eef3", fontWeight: 700 },
  level: { width: "8%", padding: 4 },
  code: { width: "16%", padding: 4 },
  name: { width: "38%", padding: 4 },
  group: { width: "16%", padding: 4 },
  postable: { width: "12%", padding: 4 },
  status: { width: "10%", padding: 4 },
  empty: { marginTop: 16, color: "#64748b" },
  footer: { position: "absolute", right: 34, bottom: 20, color: "#64748b", fontSize: 7 }
});

export function AccountingCatalogPdf({ rows, statusLabel }: { rows: CatalogRow[]; statusLabel: string }) {
  const generatedAt = new Date().toLocaleString("es-DO");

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
              <Text style={styles.level}>Nivel</Text>
              <Text style={styles.code}>Código</Text>
              <Text style={styles.name}>Nombre</Text>
              <Text style={styles.group}>Tipo</Text>
              <Text style={styles.postable}>Imputable</Text>
              <Text style={styles.status}>Estado</Text>
            </View>
            {rows.map((row, index) => (
              <View key={row.id} style={[styles.row, index % 2 === 1 ? styles.alternateRow : {}]}>
                <Text style={styles.level}>{row.level}</Text>
                <Text style={styles.code}>{row.code}</Text>
                <Text style={styles.name}>{`${"  ".repeat(row.depth)}${row.name}`}</Text>
                <Text style={styles.group}>{catalogGroupLabel(row.group_key)}</Text>
                <Text style={styles.postable}>{row.is_postable ? "Detalle" : "General"}</Text>
                <Text style={styles.status}>{row.is_active ? "Activa" : "Inactiva"}</Text>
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
