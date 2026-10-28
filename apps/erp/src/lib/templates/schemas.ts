import { z } from "zod";
import { validateDocument } from "../document-validation";

/** Fecha de celda: ISO, serial de Excel o DD/MM/AAAA. */
const dateCell = z
  .union([z.string(), z.number(), z.date()])
  .optional()
  .nullable()
  .transform((v) => {
    if (v === null || v === undefined || v === "") return null;
    if (v instanceof Date) return isNaN(v.getTime()) ? null : v.toISOString().slice(0, 10);
    if (typeof v === "number") {
      const d = new Date(Date.UTC(1899, 11, 30) + v * 86400000);
      return isNaN(d.getTime()) ? null : d.toISOString().slice(0, 10);
    }
    const s = String(v).trim();
    const iso = /^(\d{4})-(\d{2})-(\d{2})/.exec(s);
    if (iso) return `${iso[1]}-${iso[2]}-${iso[3]}`;
    const dmy = /^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/.exec(s);
    if (dmy) {
      const [, d = "", m = "", y = ""] = dmy;
      return `${y}-${m.padStart(2, "0")}-${d.padStart(2, "0")}`;
    }
    return null;
  });

export const vehicleRowSchema = z.object({
  stock_no: z.string().optional().nullable(),
  vin: z
    .string()
    .min(5, "El VIN debe tener al menos 5 caracteres")
    .max(17, "El VIN no puede exceder 17 caracteres")
    .transform((v) => v.trim().toUpperCase()),
  make: z
    .string()
    .min(1, "La marca es obligatoria")
    .transform((v) => v.trim()),
  model: z
    .string()
    .min(1, "El modelo es obligatorio")
    .transform((v) => v.trim()),
  year: z
    .union([z.number(), z.string()])
    .optional()
    .nullable()
    .transform((v) => {
      if (v === null || v === undefined || v === "") return null;
      const num = typeof v === "number" ? v : parseInt(String(v).replace(/\D/g, ""), 10);
      return isNaN(num) ? null : num;
    })
    .refine((v) => v === null || (v >= 1900 && v <= 2100), {
      message: "El año debe estar entre 1900 y 2100"
    }),
  color: z
    .string()
    .optional()
    .nullable()
    .transform((v) => (v && v.trim() ? v.trim() : null)),
  mileage: z
    .union([z.number(), z.string()])
    .optional()
    .nullable()
    .transform((v) => {
      if (v === null || v === undefined || v === "") return 0;
      if (typeof v === "number") return v < 0 ? 0 : Math.round(v);
      const str = String(v).trim().toLowerCase();
      const isMiles = str.includes("mi") || str.includes("milla");
      const num = parseInt(str.replace(/[^\d.-]/g, ""), 10);
      if (isNaN(num) || num < 0) return 0;
      return isMiles ? Math.round(num * 1.60934) : num;
    }),
  engine: z
    .string()
    .optional()
    .nullable()
    .transform((v) => (v && v.trim() ? v.trim() : null)),
  transmission: z
    .string()
    .optional()
    .nullable()
    .transform((v) => (v && v.trim() ? v.trim() : null)),
  status: z
    .string()
    .optional()
    .nullable()
    .transform((v) => {
      if (!v) return "available";
      const normalized = v.trim().toLowerCase().replace(/[\s-]/g, "_");
      const valid = ["in_transit", "in_stock", "available", "reserved", "sold", "in_repair", "consigned", "in_auction", "returned", "lost"];
      return valid.includes(normalized) ? (normalized as "available") : "available";
    }),
  source: z
    .string()
    .optional()
    .nullable()
    .transform((v) => (v && v.trim() ? v.trim().toLowerCase() : "purchase")),
  acquired_at: dateCell,
  cif_issued_at: dateCell,
  arrived_at: dateCell,
  lot_number: z
    .string()
    .optional()
    .nullable()
    .transform((v) => (v && v.trim() ? v.trim() : null)),
  purchase_price: z
    .union([z.number(), z.string()])
    .optional()
    .nullable()
    .transform((v) => {
      if (v === null || v === undefined || v === "") return null;
      const num = typeof v === "number" ? v : parseFloat(String(v).replace(/[^\d.-]/g, ""));
      return isNaN(num) || num < 0 ? null : num;
    }),
  purchase_currency: z
    .string()
    .optional()
    .nullable()
    .transform((v) => {
      const upper = (v || "").trim().toUpperCase();
      return upper === "DOP" ? "DOP" : "USD";
    }),
  supplier_name: z
    .string()
    .optional()
    .nullable()
    .transform((v) => (v && v.trim() ? v.trim() : null)),
  supplier_rnc: z
    .string()
    .optional()
    .nullable()
    .transform((v) => {
      if (!v) return null;
      const clean = String(v).replace(/\D/g, "");
      return clean.length >= 9 ? clean : null;
    }),
  dealer_invoice_no: z
    .string()
    .optional()
    .nullable()
    .transform((v) => (v && v.trim() ? v.trim().toUpperCase() : null)),
  cif_usd: z
    .union([z.number(), z.string()])
    .optional()
    .nullable()
    .transform((v) => {
      if (v === null || v === undefined || v === "") return null;
      const num = typeof v === "number" ? v : parseFloat(String(v).replace(/[^\d.-]/g, ""));
      return isNaN(num) || num < 0 ? null : num;
    }),
  cif_exchange_rate: z
    .union([z.number(), z.string()])
    .optional()
    .nullable()
    .transform((v) => {
      if (v === null || v === undefined || v === "") return null;
      const num = typeof v === "number" ? v : parseFloat(String(v).replace(/[^\d.-]/g, ""));
      return isNaN(num) || num < 0 ? null : num;
    }),
  co2_g_km: z
    .union([z.number(), z.string()])
    .optional()
    .nullable()
    .transform((v) => {
      if (v === null || v === undefined || v === "") return null;
      const num = typeof v === "number" ? v : parseInt(String(v).replace(/\D/g, ""), 10);
      return isNaN(num) || num < 0 ? null : num;
    }),
  placa_amount: z
    .union([z.number(), z.string()])
    .optional()
    .nullable()
    .transform((v) => {
      if (v === null || v === undefined || v === "") return null;
      const num = typeof v === "number" ? v : parseFloat(String(v).replace(/[^\d.-]/g, ""));
      return isNaN(num) || num < 0 ? null : num;
    }),
  marbete_amount: z
    .union([z.number(), z.string()])
    .optional()
    .nullable()
    .transform((v) => {
      if (v === null || v === undefined || v === "") return null;
      const num = typeof v === "number" ? v : parseFloat(String(v).replace(/[^\d.-]/g, ""));
      return isNaN(num) || num < 0 ? null : num;
    }),
  co2_amount: z
    .union([z.number(), z.string()])
    .optional()
    .nullable()
    .transform((v) => {
      if (v === null || v === undefined || v === "") return null;
      const num = typeof v === "number" ? v : parseFloat(String(v).replace(/[^\d.-]/g, ""));
      return isNaN(num) || num < 0 ? null : num;
    }),
  list_price: z
    .union([z.number(), z.string()])
    .optional()
    .nullable()
    .transform((v) => {
      if (v === null || v === undefined || v === "") return null;
      const num = typeof v === "number" ? v : parseFloat(String(v).replace(/[^\d.-]/g, ""));
      return isNaN(num) || num < 0 ? null : num;
    }),
  list_currency: z
    .string()
    .optional()
    .nullable()
    .transform((v) => {
      const upper = (v || "").trim().toUpperCase();
      return upper === "USD" ? "USD" : "DOP";
    }),
  location: z
    .string()
    .optional()
    .nullable()
    .transform((v) => (v && v.trim() ? v.trim() : null)),
  description: z
    .string()
    .optional()
    .nullable()
    .transform((v) => (v && v.trim() ? v.trim() : null))
});

export const customerRowSchema = z
  .object({
    full_name: z
      .string()
      .min(2, "El nombre o razón social debe tener al menos 2 caracteres")
      .transform((v) => v.trim()),
    is_company: z
      .union([z.boolean(), z.string(), z.number()])
      .optional()
      .nullable()
      .transform((v) => {
        if (typeof v === "boolean") return v;
        if (typeof v === "number") return v === 1;
        if (!v) return false;
        const normalized = String(v).trim().toLowerCase();
        return (
          normalized === "empresa" ||
          normalized === "si" ||
          normalized === "sí" ||
          normalized === "true" ||
          normalized === "1" ||
          normalized === "juridica" ||
          normalized === "jurídica"
        );
      }),
    cedula: z
      .union([z.string(), z.number()])
      .optional()
      .nullable()
      .transform((v) => {
        if (v === null || v === undefined || v === "") return null;
        const clean = String(v).replace(/\D/g, "");
        return clean.length > 0 ? clean : null;
      }),
    rnc: z
      .union([z.string(), z.number()])
      .optional()
      .nullable()
      .transform((v) => {
        if (v === null || v === undefined || v === "") return null;
        const clean = String(v).replace(/\D/g, "");
        return clean.length > 0 ? clean : null;
      }),
    email: z
      .string()
      .optional()
      .nullable()
      .transform((v) => (v && v.trim() ? v.trim().toLowerCase() : null))
      .refine(
        (v) => !v || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v),
        { message: "Formato de correo electrónico inválido" }
      ),
    phone: z
      .union([z.string(), z.number()])
      .optional()
      .nullable()
      .transform((v) => {
        if (v === null || v === undefined || v === "") return null;
        const clean = String(v).replace(/\D/g, "");
        return clean.length > 0 ? clean : null;
      }),
    address: z
      .string()
      .optional()
      .nullable()
      .transform((v) => (v && v.trim() ? v.trim() : null)),
    notes: z
      .string()
      .optional()
      .nullable()
      .transform((v) => (v && v.trim() ? v.trim() : null))
  })
  .superRefine((val, ctx) => {
    if (val.cedula) {
      if (val.cedula.length !== 11) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["cedula"],
          message: "La cédula debe contener exactamente 11 dígitos numéricos"
        });
      } else {
        const docRes = validateDocument(val.cedula, "cedula");
        if (!docRes.verified) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ["cedula"],
            message: docRes.reason || "Cédula inválida según algoritmo de validación DGII"
          });
        }
      }
    }

    if (val.rnc) {
      if (val.rnc.length !== 9 && val.rnc.length !== 11) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["rnc"],
          message: "El RNC debe contener 9 dígitos (o 11 si es persona física)"
        });
      } else if (val.rnc.length === 9) {
        const docRes = validateDocument(val.rnc, "rnc");
        if (!docRes.verified) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ["rnc"],
            message: docRes.reason || "RNC inválido según algoritmo de validación DGII"
          });
        }
      }
    }
  });
