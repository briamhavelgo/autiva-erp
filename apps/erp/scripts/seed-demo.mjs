#!/usr/bin/env node
/**
 * Datos de demostración del concesionario `demo` en el Supabase LOCAL.
 *
 *   pnpm --filter @autiva/erp db:seed-demo -- --reset
 *
 * `--reset` borra la data operativa del dealer demo antes de sembrar (obligatorio
 * si ya hay datos). Nunca corre contra un Supabase remoto.
 *
 * El comando pasa `--conditions=react-server` para que `@autiva/database/pii`
 * (protegido por "server-only") se pueda importar fuera de Next.
 */
import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { createClient } from "@supabase/supabase-js";
import { encryptPii, piiHash } from "@autiva/database/pii";
import { calcularFacturaDgii } from "../src/lib/dgii-tax";
import { validateDocument } from "../src/lib/document-validation";
import { extractTemplateVariables } from "../src/lib/document-template-studio-shared";
import { GLOBAL_DOCUMENT_CATALOG } from "../src/lib/document-process-rules";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL ?? process.env.SUPABASE_URL ?? "";
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY ?? "";
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? "";

function assertEnvironment() {
  if (!url || !serviceKey || !anonKey) {
    throw new Error("Faltan NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY o NEXT_PUBLIC_SUPABASE_ANON_KEY (usa --env-file=.env.local).");
  }
  if (!/^https?:\/\/(127\.0\.0\.1|localhost)(:|\/)/.test(url)) {
    throw new Error(`Este seed solo corre contra el Supabase local; recibí ${url}.`);
  }
  if (!process.env.PII_KEY) {
    throw new Error("Falta PII_KEY (64 hex chars) en el entorno.");
  }
}

const SLUG = "demo";
const STAFF_PASSWORD = "Demo123!";
const SUPERADMIN = { email: "admin@autiva.io", password: "Admin123!" };
const FX = 60.5;
const wantsReset = process.argv.includes("--reset");
const CURRENT_YEAR = new Date().getFullYear();

const admin = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
const superClient = createClient(url, anonKey, { auth: { persistSession: false, autoRefreshToken: false } });

const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const daysAgo = (n) => {
  const d = new Date();
  d.setDate(d.getDate() - n);
  return iso(d);
};
const addDays = (dateStr, n) => {
  const d = new Date(`${dateStr}T00:00:00`);
  d.setDate(d.getDate() + n);
  return iso(d);
};
const round2 = (n) => Math.round(n * 100) / 100;
const uuid = () => crypto.randomUUID();

function step(label) {
  console.log(`\n→ ${label}`);
}

async function one(table, row) {
  const { data, error } = await admin.from(table).insert(row).select().single();
  if (error) throw new Error(`${table}: ${error.message}`);
  return data;
}

async function many(table, rows) {
  const { data, error } = await admin.from(table).insert(rows).select();
  if (error) throw new Error(`${table}: ${error.message}`);
  return data;
}

async function rpc(client, name, args) {
  const { data, error } = await client.rpc(name, args);
  if (error) throw new Error(`${name}: ${error.message}`);
  return data;
}

/** Cédula/RNC válidos según dgii-ts, para que la validación fiscal del ERP los acepte. */
function nextValidDocument(kind, start) {
  const width = kind === "cedula" ? 11 : 9;
  for (let n = start; n < start + 200000; n++) {
    const value = String(n).padStart(width, "0");
    if (validateDocument(value, kind).verified) return value;
  }
  throw new Error(`No se encontró ${kind} válido desde ${start}`);
}

function annuityPayment(principal, annualRatePct, months) {
  if (months <= 0) return 0;
  const r = annualRatePct / 100 / 12;
  if (r === 0) return principal / months;
  return (principal * r) / (1 - Math.pow(1 + r, -months));
}

function amortizationAmounts(total, payment, months) {
  if (months <= 0) return [];
  const regularPayment = round2(payment);
  const amounts = Array.from({ length: months - 1 }, () => regularPayment);
  const scheduledBeforeLastCents = amounts.reduce((sum, amount) => sum + Math.round(amount * 100), 0);
  const lastPaymentCents = Math.round(total * 100) - scheduledBeforeLastCents;
  return [...amounts, lastPaymentCents / 100];
}

/** PDF mínimo válido para adjuntos de demo. */
function demoPdf(title) {
  const text = `BT /F1 12 Tf 72 720 Td (${title.replace(/[()\\]/g, "")}) Tj ET`;
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R >>",
    `<< /Length ${text.length} >>\nstream\n${text}\nendstream`
  ];
  let pdf = "%PDF-1.4\n";
  const offsets = [];
  objects.forEach((obj, i) => {
    offsets.push(pdf.length);
    pdf += `${i + 1} 0 obj\n${obj}\nendobj\n`;
  });
  const xref = pdf.length;
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (const offset of offsets) pdf += `${String(offset).padStart(10, "0")} 00000 n \n`;
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
  return Buffer.from(pdf, "latin1");
}

// ---------------------------------------------------------------------------
// Reset: borra solo la data operativa del dealer demo (las facturas emitidas
// usan service_role, que sí puede atravesar los triggers de inmutabilidad).
// ---------------------------------------------------------------------------
const RESET_ORDER = [
  // Alianzas y almacén: referencian ventas, vehículos y clientes, así que van primero.
  "referrals",
  "vehicle_reservation_attachments",
  "vehicle_reservations",
  "allied_dealers",
  "warehouse_part_movements",
  "warehouse_parts",
  "warehouses",
  "foreign_service_payments",
  "supplier_tax_document_payments",
  "supplier_tax_documents",
  "payments",
  "amortizations",
  "receivables",
  "commissions",
  "ecf_adjustment_ledger",
  "ecf_adjustments",
  "ecf_transmissions",
  "ecf_rfce_transmissions",
  "fiscal_artifacts",
  "ecf_contingency_authorizations",
  "b17_sequences",
  "sale_profitability",
  "invoices",
  "sale_contracts",
  "sale_trade_ins",
  "leads",
  "documents",
  "sale_orders",
  "dealer_financial_entities",
  "repair_order_mechanics",
  "repair_order_items",
  "repair_orders",
  "purchase_order_items",
  "purchase_orders",
  "payables",
  "vehicle_exits",
  "vehicle_costs",
  "auctions",
  "consignments",
  "vehicles",
  "bank_statement_lines",
  "bank_statement_imports",
  "transactions",
  "cash_boxes",
  "bank_accounts",
  "cost_centers",
  "customers",
  "suppliers",
  "sops",
  "branches",
  "sales_tax_607_reports",
  "sales_tax_608_reports",
  "sales_tax_609_reports",
  "supplier_tax_606_reports",
  "tax_period_balances"
];

async function resetDealer(dealerId) {
  for (const table of RESET_ORDER) {
    const { error } = await admin.from(table).delete().eq("dealer_id", dealerId);
    if (error) throw new Error(`reset ${table}: ${error.message}`);
  }
  const { error } = await admin.from("ncf_sequences").update({ current: 0 }).eq("dealer_id", dealerId);
  if (error) throw new Error(`reset ncf_sequences: ${error.message}`);
}

async function countRows(table, dealerId) {
  const { count, error } = await admin.from(table).select("*", { count: "exact", head: true }).eq("dealer_id", dealerId);
  if (error) throw new Error(`${table}: ${error.message}`);
  return count ?? 0;
}

async function ensureStaff(dealerId, email, fullName, role) {
  const { data: list, error } = await admin.auth.admin.listUsers({ page: 1, perPage: 200 });
  if (error) throw new Error(`listUsers: ${error.message}`);
  const existing = list.users.find((u) => u.email?.toLowerCase() === email);
  if (existing) {
    await rpc(superClient, "admin_assign_user", { p_uid: existing.id, p_dealer_id: dealerId, p_role: role });
    await rpc(superClient, "admin_reset_password", { p_uid: existing.id, p_password: STAFF_PASSWORD });
    return existing.id;
  }
  return rpc(superClient, "admin_create_user", {
    p_email: email,
    p_password: STAFF_PASSWORD,
    p_full_name: fullName,
    p_role: role,
    p_dealer_id: dealerId,
    p_is_superadmin: false
  });
}

async function main() {
  assertEnvironment();
  const { data: dealer, error: dealerError } = await admin
    .from("dealers")
    .select("id, name, plan")
    .eq("slug", SLUG)
    .maybeSingle();
  if (dealerError) throw new Error(dealerError.message);
  if (!dealer) throw new Error(`No existe el dealer con slug "${SLUG}" (corre \`supabase db reset\`).`);
  const dealerId = dealer.id;

  const existing = await countRows("vehicles", dealerId);
  if (!wantsReset && existing > 0) {
    throw new Error("El dealer demo ya tiene data. Vuelve a correr con --reset para recrearla.");
  }
  if (wantsReset) {
    step("Borrando data previa del dealer demo");
    await resetDealer(dealerId);
  }

  step("Configurando emisor, sedes, bancos, cajas y centros de costo");
  const signIn = await superClient.auth.signInWithPassword(SUPERADMIN);
  if (signIn.error) throw new Error(`Login superadmin: ${signIn.error.message}`);
  const issuerRnc = nextValidDocument("rnc", 131500000);
  {
    const { error } = await admin
      .from("dealers")
      .update({
        legal_name: "Concesionario Demo SRL",
        rnc: issuerRnc,
        issuer_document_type: "rnc",
        issuer_document: issuerRnc,
        setup_completed_at: new Date().toISOString(),
        address: "Av. Winston Churchill #123, Santo Domingo",
        phone: "809-555-0100 / 809-555-0101",
        email: "facturacion@concesionariodemo.do"
      })
      .eq("id", dealerId);
    if (error) throw new Error(`dealers: ${error.message}`);
  }
  await rpc(superClient, "admin_update_dealer", {
    p_dealer_id: dealerId,
    p_plan: "pro",
    p_status: "active",
    p_name: "Concesionario Demo"
  });

  const branches = await many("branches", [
    { dealer_id: dealerId, name: "Sede Principal", address: "Av. Winston Churchill #123, Santo Domingo", is_main: true },
    { dealer_id: dealerId, name: "Sucursal Santiago", address: "Av. 27 de Febrero #45, Santiago", is_main: false },
    { dealer_id: dealerId, name: "Taller Central", address: "Calle Duarte #210, Santo Domingo", is_main: false }
  ]);
  const mainBranch = branches.find((b) => b.is_main);
  const workshopBranch = branches.find((b) => b.name === "Taller Central");

  // Cuentas contables del catálogo (supabase/seed.sql) para que los movimientos manuales
  // de bancos y cajas contabilicen en el mismo paso (asiento de un movimiento manual).
  const { data: catalogAccounts, error: catalogAccountsError } = await admin
    .from("accounting_accounts")
    .select("id, code")
    .eq("dealer_id", dealerId)
    .in("code", ["1101", "1102"]);
  if (catalogAccountsError) throw new Error(`accounting_accounts: ${catalogAccountsError.message}`);
  const accountByCode = new Map((catalogAccounts ?? []).map((account) => [account.code, account.id]));

  const [bankDop, bankUsd] = await many("bank_accounts", [
    // Solo la cuenta en DOP lleva cuenta contable: el catálogo no tiene cuenta bancaria en USD.
    { dealer_id: dealerId, name: "Banco Popular · Operaciones", account_type: "checking", currency: "DOP", account_no: "712345678", balance: 2450000, accounting_account_id: accountByCode.get("1102") ?? null },
    { dealer_id: dealerId, name: "Banreservas · Dólares", account_type: "savings", currency: "USD", account_no: "9600112233", balance: 38000, accounting_account_id: null }
  ]);
  const [mainBox, workshopBox] = await many("cash_boxes", [
    { dealer_id: dealerId, branch_id: mainBranch.id, name: "Caja Principal", currency: "DOP", balance: 185000, opening_balance: 185000, open_at: `${daysAgo(180)}T08:00:00.000Z`, accounting_account_id: accountByCode.get("1101") ?? null },
    { dealer_id: dealerId, branch_id: workshopBranch.id, name: "Caja Taller", currency: "DOP", balance: 22000, opening_balance: 22000, open_at: `${daysAgo(180)}T08:00:00.000Z`, accounting_account_id: accountByCode.get("1101") ?? null }
  ]);
  const [salesCenter, workshopCenter, adminCenter] = await many("cost_centers", [
    { dealer_id: dealerId, name: "Ventas", budget: 500000, currency: "DOP" },
    { dealer_id: dealerId, name: "Taller", budget: 250000, currency: "DOP" },
    { dealer_id: dealerId, name: "Administración", budget: 180000, currency: "DOP" }
  ]);
  await many("dealer_financial_entities", [
    { dealer_id: dealerId, kind: "financing", name: "Banco Popular" },
    { dealer_id: dealerId, kind: "financing", name: "Banreservas" },
    { dealer_id: dealerId, kind: "financing", name: "BHD" },
    { dealer_id: dealerId, kind: "bank", name: "Banco Popular" },
    { dealer_id: dealerId, kind: "bank", name: "Banreservas" },
    { dealer_id: dealerId, kind: "bank", name: "Scotiabank" }
  ]);

  step("Creando usuarios de staff");
  const staff = {
    manager: await ensureStaff(dealerId, "gerente@demo.do", "Gabriel Gerente", "manager"),
    sales: await ensureStaff(dealerId, "ventas@demo.do", "Violeta Ventas", "sales"),
    finance: await ensureStaff(dealerId, "finanzas@demo.do", "Franco Finanzas", "finance"),
    service: await ensureStaff(dealerId, "taller@demo.do", "Sofía Servicio", "service"),
    mechanic: await ensureStaff(dealerId, "mecanico@demo.do", "Miguel Mecánico", "mechanic"),
    viewer: await ensureStaff(dealerId, "viewer@demo.do", "Víctor Viewer", "viewer")
  };
  const owner = await admin.from("profiles").select("id").eq("dealer_id", dealerId).eq("role", "owner").maybeSingle();
  if (owner.error) throw new Error(owner.error.message);
  const ownerId = owner.data?.id ?? await rpc(superClient, "admin_create_user", {
    p_email: "owner@autiva.io",
    p_password: STAFF_PASSWORD,
    p_full_name: "Olga Owner",
    p_role: "owner",
    p_dealer_id: dealerId,
    p_is_superadmin: false
  });

  step("Proveedores y clientes");
  const dealerSupplierRnc = nextValidDocument("rnc", 132000000);
  const partsRnc = nextValidDocument("rnc", 133000000);
  const paintRnc = nextValidDocument("rnc", 134000000);
  const [dealerSupplier, partsSupplier, paintSupplier, copart, foreignSupplier] = await many("suppliers", [
    { dealer_id: dealerId, name: "Autos del Este SRL", rnc: dealerSupplierRnc, phone: "809-555-0201", email: "ventas@autosdeleste.do", address: "Autopista Duarte km 12, Santo Domingo", is_dealer: true, is_auction: false, is_foreign: false },
    { dealer_id: dealerId, name: "Repuestos del Caribe SRL", rnc: partsRnc, phone: "809-555-0202", email: "compras@repuestosdelcaribe.do", address: "Av. Duarte #88, Santo Domingo", is_dealer: false, is_auction: false, is_foreign: false },
    { dealer_id: dealerId, name: "Taller y Pintura Oriental SRL", rnc: paintRnc, phone: "829-555-0203", email: "contacto@tallerosoriental.do", address: "Calle Respaldo 4 #12, Santo Domingo", is_dealer: false, is_auction: false, is_foreign: false },
    { dealer_id: dealerId, name: "Copart USA", phone: "+1 972-391-5400", email: "support@copart.com", address: "Dallas, TX", is_auction: true, is_dealer: false, is_foreign: true, country_code: "840" },
    { dealer_id: dealerId, name: "Auto Import USA LLC", phone: "+1 305-555-0199", email: "billing@autoimportusa.com", address: "Miami, FL", is_auction: false, is_dealer: false, is_foreign: true, country_code: "840" }
  ]);

  const customerSeeds = [
    { full_name: "Cliente de Prueba", phone: "809-555-0101", email: "cliente@example.com", address: "Calle 1 #2, Santo Domingo", kind: "cedula", start: 40210000000, rating: 5, warranty: "active" },
    { full_name: "José Alberto Rodríguez", phone: "809-555-0110", email: "jose.rodriguez@example.com", address: "Av. Independencia #45", kind: "cedula", start: 40211000000 },
    { full_name: "María Fernanda Gómez", phone: "829-555-0111", email: "maria.gomez@example.com", address: "Calle El Sol #22", kind: "cedula", start: 40212000000, rating: 4, warranty: "active" },
    { full_name: "Carlos Manuel Pérez", phone: "849-555-0112", email: "carlos.perez@example.com", address: "Av. Venezuela #90", kind: "cedula", start: 40213000000 },
    { full_name: "Ana Lucía Martínez", phone: "809-555-0113", email: "ana.martinez@example.com", address: "Calle Las Palmeras #7", kind: "cedula", start: 40214000000 },
    { full_name: "Luis Emilio Santos", phone: "829-555-0114", email: "luis.santos@example.com", address: "Av. Núñez de Cáceres #130", kind: "cedula", start: 40215000000 },
    { full_name: "Rosa Altagracia Núñez", phone: "809-555-0115", email: "rosa.nunez@example.com", address: "Calle 8 #19, Santo Domingo Este", kind: "cedula", start: 40216000000, rating: 3, warranty: "expired" },
    { full_name: "Pedro Antonio Jiménez", phone: "849-555-0116", email: "pedro.jimenez@example.com", address: "Av. 27 de Febrero #310", kind: "cedula", start: 40217000000 },
    { full_name: "Transportes del Este SRL", phone: "809-555-0120", email: "flota@transportesdeleste.do", address: "Zona Industrial de Herrera, Santo Domingo", kind: "rnc", start: 135000000, isCompany: true },
    { full_name: "Inversiones ABC SRL", phone: "829-555-0121", email: "compras@inversionesabc.do", address: "Av. Sarasota #55, Santo Domingo", kind: "rnc", start: 136000000, isCompany: true },
    { full_name: "Constructora Horizonte SRL", phone: "809-555-0122", email: "admin@constructorahorizonte.do", address: "Av. Ecológica #14, Santo Domingo", kind: "rnc", start: 137000000, isCompany: true }
  ];

  const customers = [];
  for (const seed of customerSeeds) {
    const document = nextValidDocument(seed.kind, seed.start);
    const pii = encryptPii(document);
    const isCompany = seed.isCompany === true;
    const row = await one("customers", {
      dealer_id: dealerId,
      branch_id: mainBranch.id,
      full_name: seed.full_name,
      is_company: isCompany,
      cedula_enc: isCompany ? null : pii.ciphertext,
      cedula_hash: isCompany ? null : pii.hash,
      cedula_verified: !isCompany,
      rnc_enc: isCompany ? pii.ciphertext : null,
      rnc_hash: isCompany ? pii.hash : null,
      rnc_verified: isCompany,
      phone: seed.phone,
      email: seed.email,
      address: seed.address,
      satisfaction_rating: seed.rating ?? null,
      satisfaction_comment: seed.rating ? "Atención excelente durante la entrega." : null,
      satisfaction_updated_at: seed.rating ? daysAgo(10) : null,
      warranty_status: seed.warranty ?? "none",
      warranty_notes: seed.warranty === "active" ? "Garantía de motor vigente por 12 meses." : null
    });
    customers.push({ ...seed, id: row.id, document });
  }

  step("Inventario, consignación y subasta");
  const vehicleSeeds = [
    { stock_no: "A-0001", vin: "1HGCG1651WA029311", make: "Honda", model: "Civic", year: 2021, color: "Blanco", mileage: 18500, status: "available", source: "auction_copart", purchase: 8500, list: 1190000, cif: 7800, co2: 145 },
    { stock_no: "A-0002", vin: "KMHDN45D14U047852", make: "Hyundai", model: "Tucson", year: 2020, color: "Gris", mileage: 32000, status: "available", source: "purchase", purchase: 12500, list: 1650000, cif: 11000, co2: 178 },
    { stock_no: "A-0003", vin: "3VWFE21C04M000011", make: "Volkswagen", model: "Golf", year: 2019, color: "Negro", mileage: 41000, status: "in_repair", source: "purchase", purchase: 9800, list: 1320000, cif: 8600, co2: 155 },
    { stock_no: "A-0004", vin: "2HKRW2H83MH601234", make: "Honda", model: "CR-V", year: 2021, color: "Azul", mileage: 21000, status: "available", source: "import", purchase: 15200, list: 1895000, cif: 13500, co2: 162 },
    { stock_no: "A-0005", vin: "JTDB4MEE1PJ012345", make: "Toyota", model: "Corolla", year: 2023, color: "Plata", mileage: 9500, status: "available", source: "import", purchase: 11800, list: 1450000, cif: 10500, co2: 132 },
    { stock_no: "A-0006", vin: "3N1AB7AP4KY234567", make: "Nissan", model: "Sentra", year: 2019, color: "Rojo", mileage: 52000, status: "available", source: "trade_in", purchase: 6200, list: 985000, cif: 5400, co2: 168 },
    { stock_no: "A-0007", vin: "KMHD84LF2JU345678", make: "Hyundai", model: "Elantra", year: 2020, color: "Blanco", mileage: 38000, status: "available", source: "purchase", purchase: 8800, list: 1250000, cif: 7700, co2: 149 },
    { stock_no: "A-0008", vin: "JTMRJREV0JD456789", make: "Toyota", model: "RAV4", year: 2020, color: "Gris", mileage: 44000, status: "available", source: "import", purchase: 16400, list: 2150000, cif: 14600, co2: 158 },
    { stock_no: "A-0009", vin: "KNDPM3AC1J7567890", make: "Kia", model: "Sportage", year: 2018, color: "Azul", mileage: 61000, status: "in_stock", source: "dealer_purchase", purchase: 810000, list: 1750000, cif: 8000, co2: 171 },
    { stock_no: "A-0010", vin: "JM3KFBCM0J0678901", make: "Mazda", model: "CX-5", year: 2018, color: "Perla", mileage: 58000, status: "in_stock", source: "dealer_purchase", purchase: 800169, list: 1820000, cif: 8900, co2: 166 },
    { stock_no: "A-0011", vin: "1FTFW1E5XJKE78901", make: "Ford", model: "Ranger", year: 2019, color: "Negro", mileage: 72000, status: "in_transit", source: "auction_copart", purchase: 18800, list: 2450000, cif: 16700, co2: 224 },
    { stock_no: "A-0012", vin: "JTEBU5JR2J5890123", make: "Toyota", model: "Prado", year: 2018, color: "Blanco", mileage: 81000, status: "reserved", source: "import", purchase: 24800, list: 3200000, cif: 22100, co2: 238 },
    { stock_no: "A-0013", vin: "5NPE24AF0FH901234", make: "Hyundai", model: "Sonata", year: 2018, color: "Gris", mileage: 67000, status: "in_repair", source: "trade_in", purchase: 7300, list: 1380000, cif: 6400, co2: 158 },
    { stock_no: "A-0014", vin: "1C4RJFBG0JC012345", make: "Jeep", model: "Grand Cherokee", year: 2018, color: "Negro", mileage: 74000, status: "consigned", source: "consignment", purchase: 0, list: 2650000, cif: 0, co2: 245 },
    { stock_no: "A-0015", vin: "WAUENAF48JA123456", make: "Audi", model: "A4", year: 2018, color: "Azul", mileage: 56000, status: "in_auction", source: "auction_copart", purchase: 13800, list: 2180000, cif: 12200, co2: 152 },
    { stock_no: "A-0016", vin: "2C4RC1BG6JR234567", make: "Chrysler", model: "Pacifica", year: 2018, color: "Plata", mileage: 63000, status: "available", source: "purchase", purchase: 11900, list: 1920000, cif: 10400, co2: 197 }
  ];

  const vehicles = [];
  for (const seed of vehicleSeeds) {
    const isDealerPurchase = seed.source === "dealer_purchase";
    const hasArrived = !["in_transit", "in_auction", "consigned"].includes(seed.status);
    const acquiredOffset = 120 - vehicles.length * 3;
    const row = await one("vehicles", {
      dealer_id: dealerId,
      branch_id: mainBranch.id,
      stock_no: seed.stock_no,
      vin: seed.vin,
      make: seed.make,
      model: seed.model,
      year: seed.year,
      color: seed.color,
      mileage: seed.mileage,
      status: seed.status,
      source: seed.source,
      purchase_price: seed.purchase,
      purchase_currency: isDealerPurchase ? "DOP" : "USD",
      list_price: seed.list,
      list_currency: "DOP",
      cif_usd: seed.cif,
      co2_g_km: seed.co2,
      placa_amount: isDealerPurchase ? 100000 : 0,
      marbete_amount: isDealerPurchase ? 3000 : 0,
      co2_amount: isDealerPurchase ? 20000 : 0,
      supplier_id: isDealerPurchase ? dealerSupplier.id : null,
      dealer_invoice_no: isDealerPurchase ? "B0100000789" : null,
      acquired_at: daysAgo(acquiredOffset),
      cif_issued_at: isDealerPurchase ? null : daysAgo(acquiredOffset - 5),
      arrived_at: hasArrived ? daysAgo(acquiredOffset - 12) : null,
      location: "Patio principal",
      description: `${seed.make} ${seed.model} ${seed.year} en excelente estado.`,
      photos: []
    });
    if (seed.purchase > 0 && seed.source !== "consignment") {
      const costDop = isDealerPurchase ? seed.purchase : round2(seed.purchase * FX);
      await one("vehicle_cost_components", {
        dealer_id: dealerId,
        vehicle_id: row.id,
        concept: "purchase",
        amount: costDop,
        currency: "DOP",
        base_amount: costDop,
        capitalization: "capitalize",
        validation_status: "validated"
      });
    }
    vehicles.push(row);
  }
  const byStock = Object.fromEntries(vehicles.map((v) => [v.stock_no, v]));

  // Etapas coherentes con el estado de cada vehículo demo.
  const stagesByStatus = {
    in_auction: ["acquisition"],
    consigned: ["acquisition"],
    in_transit: ["acquisition", "shipping", "customs"],
    in_stock: ["acquisition", "customs", "taxes_paid", "arrival"],
    in_repair: ["acquisition", "arrival", "inspection"],
    reserved: ["acquisition", "shipping", "customs", "taxes_paid", "arrival", "inspection", "ready_for_sale"],
    available: ["acquisition", "shipping", "customs", "taxes_paid", "arrival", "inspection", "ready_for_sale"]
  };
  const trackingEvents = [];
  vehicleSeeds.forEach((seed, index) => {
    const vehicle = byStock[seed.stock_no];
    const importedStages = new Set(["shipping", "customs", "taxes_paid"]);
    const stages = (stagesByStatus[seed.status] ?? ["acquisition"])
      .filter((stage) => seed.source !== "dealer_purchase" || !importedStages.has(stage));
    stages.forEach((stage, stageIndex) => {
      trackingEvents.push({
        dealer_id: dealerId,
        vehicle_id: vehicle.id,
        stage,
        occurred_at: daysAgo(115 - index * 3 - stageIndex * 4),
        reference: stage === "shipping" ? `BL-DEMO-${seed.stock_no}` : stage === "customs" ? `CIF-DEMO-${seed.stock_no}` : null
      });
    });
  });
  await many("vehicle_tracking_events", trackingEvents);

  await many("vehicle_costs", [
    { dealer_id: dealerId, vehicle_id: byStock["A-0001"].id, type: "auction_fee", amount: 450, currency: "USD", note: "Fee Copart", date: daysAgo(115) },
    { dealer_id: dealerId, vehicle_id: byStock["A-0001"].id, type: "transport", amount: 35000, currency: "DOP", note: "Flete a patio", date: daysAgo(110) },
    { dealer_id: dealerId, vehicle_id: byStock["A-0002"].id, type: "purchase", amount: 12500, currency: "USD", note: "Compra a subasta", date: daysAgo(100) },
    { dealer_id: dealerId, vehicle_id: byStock["A-0005"].id, type: "import", amount: 1800, currency: "USD", note: "Flete internacional", date: daysAgo(80) }
  ]);

  await one("consignments", {
    dealer_id: dealerId,
    vehicle_id: byStock["A-0014"].id,
    owner_name: "Familia Ramírez",
    owner_phone: "809-555-0301",
    status: "in",
    commission_rate: 5,
    sell_by: addDays(daysAgo(1), 60),
    notes: "Consignación con contrato firmado."
  });
  await one("auctions", {
    dealer_id: dealerId,
    venue: "Copart",
    external_id: "LOT-88213",
    vehicle_id: byStock["A-0015"].id,
    lot_number: "88213",
    status: "bid",
    bid_amount: 12800,
    currency: "USD",
    auction_date: addDays(daysAgo(1), 2),
    notes: "Puja activa, cierre en 48 horas."
  });
  // Conduces de salida: uno devuelto, uno atrasado, uno a tiempo y uno anulado.
  // El número CD-AAAA-NNNN lo asigna el trigger al insertar.
  const hoursFromNow = (hours) => new Date(Date.now() + hours * 3600000).toISOString();
  await many("vehicle_exits", [
    {
      dealer_id: dealerId,
      vehicle_id: byStock["A-0004"].id,
      reason: "test_drive",
      customer_name: "José Alberto Rodríguez",
      customer_phone: "809-555-0110",
      driver_name: "José Alberto Rodríguez",
      driver_license: "DEMO-LIC-0001",
      out_at: new Date(Date.now() - 4 * 86400000).toISOString(),
      expected_return_at: new Date(Date.now() - 4 * 86400000 + 60 * 60000).toISOString(),
      returned_at: new Date(Date.now() - 4 * 86400000 + 45 * 60000).toISOString(),
      odometer_out: 21000,
      odometer_in: 21018,
      fuel_out: "half",
      fuel_in: "half",
      return_notes: "Sin novedades al regreso.",
      notes: "Prueba de manejo de 45 minutos."
    },
    {
      dealer_id: dealerId,
      vehicle_id: byStock["A-0008"].id,
      reason: "test_drive",
      customer_name: "María Fernanda Gómez",
      customer_phone: "829-555-0111",
      driver_name: "María Fernanda Gómez",
      driver_license: "DEMO-LIC-0002",
      out_at: new Date(Date.now() - 2 * 86400000).toISOString(),
      expected_return_at: new Date(Date.now() - 2 * 86400000 + 2 * 3600000).toISOString(),
      odometer_out: 44000,
      fuel_out: "three_quarters",
      notes: "Atrasado: pasó la hora esperada de regreso."
    },
    {
      dealer_id: dealerId,
      vehicle_id: byStock["A-0005"].id,
      reason: "test_drive",
      customer_name: "Carlos Manuel Peña",
      customer_phone: "809-555-0112",
      driver_name: "Carlos Manuel Peña",
      driver_license: "DEMO-LIC-0003",
      out_at: hoursFromNow(-1),
      expected_return_at: hoursFromNow(2),
      odometer_out: 9500,
      fuel_out: "full",
      notes: "Prueba de manejo en curso, dentro del plazo."
    },
    {
      dealer_id: dealerId,
      vehicle_id: byStock["A-0006"].id,
      reason: "test_drive",
      customer_name: "Ana Lucía Familia",
      customer_phone: "829-555-0113",
      driver_name: "Ana Lucía Familia",
      out_at: new Date(Date.now() - 6 * 86400000).toISOString(),
      voided_at: new Date(Date.now() - 6 * 86400000 + 30 * 60000).toISOString(),
      void_reason: "El cliente no se presentó a la cita.",
      notes: "Conduce anulado de ejemplo."
    }
  ]);

  step("Compras, cuentas por pagar y comprobantes 606");
  const poVehicle = await one("purchase_orders", {
    dealer_id: dealerId,
    po_no: "PO-00001",
    supplier_id: dealerSupplier.id,
    status: "received",
    subtotal: 1610169.49,
    itbis: 289830.51,
    total: 1900000,
    currency: "DOP",
    placed_at: daysAgo(100),
    received_at: daysAgo(90),
    dealer_invoice_no: "B0100000789",
    notes: "Lote de dos vehículos comprados a dealer."
  });
  const poParts = await one("purchase_orders", {
    dealer_id: dealerId,
    po_no: "PO-00002",
    supplier_id: partsSupplier.id,
    status: "received",
    subtotal: 85000,
    itbis: 15300,
    total: 100300,
    currency: "DOP",
    placed_at: daysAgo(55),
    received_at: daysAgo(50),
    notes: "Repuestos para taller."
  });
  const poPaint = await one("purchase_orders", {
    dealer_id: dealerId,
    po_no: "PO-00003",
    supplier_id: paintSupplier.id,
    status: "placed",
    subtotal: 38000,
    itbis: 6840,
    total: 44840,
    currency: "DOP",
    placed_at: daysAgo(12),
    notes: "Servicio de pintura pendiente de recibir."
  });
  const poAuction = await one("purchase_orders", {
    dealer_id: dealerId,
    po_no: "PO-00004",
    supplier_id: copart.id,
    status: "received",
    subtotal: 12000,
    itbis: 0,
    total: 12000,
    currency: "USD",
    placed_at: daysAgo(40),
    received_at: daysAgo(35),
    notes: "Fees de subasta Copart."
  });

  await many("purchase_order_items", [
    { dealer_id: dealerId, purchase_order_id: poVehicle.id, vehicle_id: byStock["A-0009"].id, description: "Kia Sportage 2018", amount: 810000, currency: "DOP", itbis: 145800 },
    { dealer_id: dealerId, purchase_order_id: poVehicle.id, vehicle_id: byStock["A-0010"].id, description: "Mazda CX-5 2018", amount: 800169.49, currency: "DOP", itbis: 144030.51 },
    { dealer_id: dealerId, purchase_order_id: poParts.id, description: "Kit de frenos delanteros", amount: 45000, currency: "DOP", itbis: 8100 },
    { dealer_id: dealerId, purchase_order_id: poParts.id, description: "Filtros y aceite sintético", amount: 40000, currency: "DOP", itbis: 7200 },
    { dealer_id: dealerId, purchase_order_id: poPaint.id, description: "Pintura completa y pulido", amount: 38000, currency: "DOP", itbis: 6840 },
    { dealer_id: dealerId, purchase_order_id: poAuction.id, description: "Fees de subasta y almacenaje", amount: 12000, currency: "USD", itbis: 0 }
  ]);

  const payables = await many("payables", [
    { dealer_id: dealerId, supplier_id: partsSupplier.id, description: "Repuestos PO-00002", amount: 100300, currency: "DOP", status: "open", due_date: addDays(daysAgo(1), 15), is_609_reportable: false },
    { dealer_id: dealerId, supplier_id: paintSupplier.id, description: "Pintura PO-00003", amount: 44840, currency: "DOP", status: "open", due_date: addDays(daysAgo(1), 20), is_609_reportable: false },
    { dealer_id: dealerId, supplier_id: dealerSupplier.id, description: "Compra de vehículos PO-00001", amount: 1900000, currency: "DOP", status: "open", due_date: addDays(daysAgo(1), 10), is_609_reportable: false },
    { dealer_id: dealerId, supplier_id: copart.id, description: "Fees Copart PO-00004", amount: 12000, currency: "USD", status: "open", due_date: addDays(daysAgo(1), -5), is_609_reportable: false },
    { dealer_id: dealerId, supplier_id: foreignSupplier.id, description: "Servicios de importación y logística", amount: 3000, currency: "USD", status: "open", due_date: addDays(daysAgo(1), 25), is_609_reportable: true }
  ]);

  const uploadDoc = async (bucket, path, title) => {
    const { error } = await admin.storage.from(bucket).upload(path, demoPdf(title), { contentType: "application/pdf", upsert: true });
    if (error) throw new Error(`storage ${bucket}/${path}: ${error.message}`);
    return path;
  };

  const doc1Path = await uploadDoc("tax-documents", `${dealerId}/606-source/demo-606-repuestos.pdf`, "Repuestos del Caribe - B0100000123");
  const doc2Path = await uploadDoc("tax-documents", `${dealerId}/606-source/demo-606-pintura.pdf`, "Taller Oriental - B0200000456");
  const doc3Path = await uploadDoc("tax-documents", `${dealerId}/606-source/demo-606-vehiculos.pdf`, "Autos del Este - B0100000789");

  const taxDocumentBase = {
    dealer_id: dealerId,
    currency: "DOP",
    exchange_rate: 1,
    source_mime: "application/pdf",
    created_by: staff.finance
  };
  const [taxDoc1] = await many("supplier_tax_documents", [
    {
      ...taxDocumentBase,
      supplier_id: partsSupplier.id,
      purchase_order_id: poParts.id,
      supplier_name: partsSupplier.name,
      supplier_document_type: 1,
      supplier_document_enc: encryptPii(partsRnc).ciphertext,
      supplier_document_hash: piiHash(partsRnc),
      ncf: "B0100000123",
      source_file_path: doc1Path,
      issue_date: daysAgo(50),
      expense_type: 2,
      amount_services: 0,
      amount_goods: 85000,
      itbis_facturado: 15300,
      itbis_to_cost: 15300,
      default_payment_form: 2
    },
    {
      ...taxDocumentBase,
      supplier_id: paintSupplier.id,
      supplier_name: paintSupplier.name,
      supplier_document_type: 1,
      supplier_document_enc: encryptPii(paintRnc).ciphertext,
      supplier_document_hash: piiHash(paintRnc),
      ncf: "B0200000456",
      source_file_path: doc2Path,
      issue_date: daysAgo(12),
      expense_type: 2,
      amount_services: 38000,
      amount_goods: 0,
      itbis_facturado: 6840,
      itbis_to_cost: 6840,
      default_payment_form: 2
    },
    {
      ...taxDocumentBase,
      supplier_id: dealerSupplier.id,
      purchase_order_id: poVehicle.id,
      supplier_name: dealerSupplier.name,
      supplier_document_type: 1,
      supplier_document_enc: encryptPii(dealerSupplierRnc).ciphertext,
      supplier_document_hash: piiHash(dealerSupplierRnc),
      ncf: "B0100000789",
      source_file_path: doc3Path,
      issue_date: daysAgo(90),
      expense_type: 9,
      amount_services: 0,
      amount_goods: 1610169.49,
      itbis_facturado: 289830.51,
      itbis_to_cost: 289830.51,
      default_payment_form: 2
    }
  ]);

  await rpc(admin, "record_supplier_payable_payment", {
    p_dealer_id: dealerId,
    p_actor_id: staff.finance,
    p_payment_id: uuid(),
    p_payable_id: payables[0].id,
    p_amount: 95710,
    p_payment_date: daysAgo(30),
    p_method: "transfer",
    p_note: "Pago de repuestos con retención de ITBIS.",
    p_document_id: taxDoc1.id,
    p_payment_form: 2,
    p_exchange_rate: 1,
    p_itbis_retained: 4590,
    p_isr_retention_type: null,
    p_isr_retained: 0
  });
  await rpc(admin, "record_supplier_payable_payment", {
    p_dealer_id: dealerId,
    p_actor_id: staff.finance,
    p_payment_id: uuid(),
    p_payable_id: payables[3].id,
    p_amount: 12000,
    p_payment_date: daysAgo(20),
    p_method: "transfer",
    p_note: "Fees Copart pagados completos.",
    p_document_id: null,
    p_payment_form: null,
    // Los pagos en dólares sin factura 606 llevan su tasa: el asiento la usa.
    p_exchange_rate: 58.5,
    p_itbis_retained: 0,
    p_isr_retention_type: null,
    p_isr_retained: 0
  });
  await rpc(admin, "record_supplier_payable_payment", {
    p_dealer_id: dealerId,
    p_actor_id: staff.finance,
    p_payment_id: uuid(),
    p_payable_id: payables[4].id,
    p_amount: 1500,
    p_payment_date: daysAgo(8),
    p_method: "transfer",
    p_note: "Anticipo a proveedor extranjero (pendiente de registro 609).",
    p_document_id: null,
    p_payment_form: null,
    // Los pagos en dólares sin factura 606 llevan su tasa: el asiento la usa.
    p_exchange_rate: 58.5,
    p_itbis_retained: 0,
    p_isr_retention_type: null,
    p_isr_retained: 0
  });

  const foreignPaymentId = uuid();
  await rpc(admin, "record_supplier_payable_payment", {
    p_dealer_id: dealerId,
    p_actor_id: staff.finance,
    p_payment_id: foreignPaymentId,
    p_payable_id: payables[4].id,
    p_amount: 750,
    p_payment_date: daysAgo(3),
    p_method: "transfer",
    p_note: "Servicio de logística con retención de ISR (registrado en el 609).",
    p_document_id: null,
    p_payment_form: null,
    // Los pagos en dólares sin factura 606 llevan su tasa: el asiento la usa.
    p_exchange_rate: 58.5,
    p_itbis_retained: 0,
    p_isr_retention_type: null,
    p_isr_retained: 0
  });
  await one("foreign_service_payments", {
    dealer_id: dealerId,
    beneficiary_name: foreignSupplier.name,
    beneficiary_type: 2,
    beneficiary_id: "US-841234567",
    country_code: "840",
    service_type: 2,
    service_detail: 24,
    related_party: false,
    document_number: "INV-USA-2026-0045",
    document_date: daysAgo(10),
    currency: "USD",
    exchange_rate: FX,
    amount: 750,
    renta_presunta: 0,
    isr_retention_type: 3,
    isr_retained: 37.5,
    isr_retained_at: daysAgo(3),
    notes: "Transporte internacional documentado para el 609.",
    created_by: staff.finance,
    payment_id: foreignPaymentId
  });

  step("Políticas documentales de venta");
  const defaultPolicyRequirements = {
    bank_cash: [
      { stage: "before_confirm", document_code: "conozca_cliente" },
      { stage: "before_invoice", document_code: "contrato_venta_vehiculo" },
      { stage: "before_invoice", document_code: "cuadre_operacion" },
      { stage: "before_delivery", document_code: "conduce_vehiculo" }
    ],
    bank: [
      { stage: "before_confirm", document_code: "conozca_cliente" },
      { stage: "before_invoice", document_code: "contrato_venta_vehiculo" },
      { stage: "before_invoice", document_code: "cuadre_operacion" },
      { stage: "before_delivery", document_code: "conduce_vehiculo" }
    ],
    financing: [
      { stage: "before_confirm", document_code: "conozca_cliente" },
      { stage: "before_invoice", document_code: "contrato_venta_vehiculo" },
      { stage: "before_invoice", document_code: "contrato_garantia_mobiliaria" },
      { stage: "before_delivery", document_code: "conduce_vehiculo" }
    ],
    bank_additional: [
      { stage: "before_confirm", document_code: "conozca_cliente" },
      { stage: "before_invoice", document_code: "pagare_notarial_con_descripcion" },
      { stage: "before_delivery", document_code: "declaracion_responsabilidad_recepcion" }
    ]
  };
  const policyRequirementsByModality = {};
  for (const [modality, reqs] of Object.entries(defaultPolicyRequirements)) {
    const { data: activePolicy } = await admin
      .from("sale_document_policies")
      .select("id")
      .eq("dealer_id", dealerId)
      .eq("modality", modality)
      .eq("status", "active")
      .maybeSingle();

    let policyId = activePolicy?.id;
    if (!policyId) {
      const { data: existingVersions } = await admin
        .from("sale_document_policies")
        .select("version")
        .eq("dealer_id", dealerId)
        .eq("modality", modality)
        .order("version", { ascending: false })
        .limit(1);
      const nextVersion = (existingVersions?.[0]?.version ?? 0) + 1;
      const draftPolicy = await one("sale_document_policies", {
        dealer_id: dealerId,
        modality,
        version: nextVersion,
        status: "draft"
      });
      await many(
        "sale_document_policy_requirements",
        reqs.map((r) => ({ dealer_id: dealerId, policy_id: draftPolicy.id, stage: r.stage, document_code: r.document_code }))
      );
      await rpc(admin, "approve_sale_document_policy", {
        p_policy_id: draftPolicy.id,
        p_approver_profile_id: staff.manager,
        p_approver_function: "Gerente General (Seed Demo)",
        p_evidence_reference: `Seed demo ${modality} v${nextVersion}`
      });
      await rpc(admin, "activate_sale_document_policy", {
        p_policy_id: draftPolicy.id,
        p_actor_profile_id: staff.manager
      });
      policyId = draftPolicy.id;
    }

    const { data: activeReqs, error: reqErr } = await admin
      .from("sale_document_policy_requirements")
      .select("stage, document_code")
      .eq("dealer_id", dealerId)
      .eq("policy_id", policyId);
    if (reqErr) throw new Error(`sale_document_policy_requirements: ${reqErr.message}`);
    policyRequirementsByModality[modality] = activeReqs ?? [];
  }
  const orderPolicyPlaceholderPath = await uploadDoc("documents", `${dealerId}/seed/expediente-demo.pdf`, "Documento de expediente demo");

  async function attachOrderPolicyDocs(order) {
    const baseModality = order.sale_type === "cash" ? "bank_cash" : "bank";
    const modalities = [baseModality];
    if (Number(order.dealer_financed_amount ?? 0) > 0) modalities.push("bank_additional");
    const codes = new Set();
    for (const mod of modalities) {
      for (const req of policyRequirementsByModality[mod] ?? []) {
        codes.add(req.document_code);
      }
    }
    for (const evidenceCode of [
      "evidencia_aprobacion_bancaria",
      "evidencia_comprobante_deposito",
      "evidencia_placa_provisional",
      "evidencia_autorizacion_pago_dgii"
    ]) {
      codes.add(evidenceCode);
    }
    if (codes.size === 0) return;
    const insertedDocs = await many(
      "documents",
      [...codes].map((code) => ({
        dealer_id: dealerId,
        sale_order_id: order.id,
        sale_document_code: code,
        name: `${order.order_no}-${code}.pdf`,
        category: "Expediente venta",
        file_path: orderPolicyPlaceholderPath,
        mime: "application/pdf",
        size: 900,
        review_status: "accepted",
        uploaded_by: staff.sales
      }))
    );
    await many(
      "sale_document_compliance",
      insertedDocs.map((doc) => ({
        dealer_id: dealerId,
        sale_order_id: order.id,
        document_code: doc.sale_document_code,
        status: "accepted",
        review_status: "accepted",
        signed_document_id: doc.id,
        is_stale: false
      }))
    );
  }

  step("Ventas, facturas, cobros y comisiones");
  const salespersonId = staff.sales;
  const buildQuote = (vehicle, price) =>
    calcularFacturaDgii({
      cifUsd: vehicle.cif_usd,
      tasaCambio: FX,
      co2GPerKm: vehicle.co2_g_km,
      anioFabricacion: vehicle.year,
      anioActual: CURRENT_YEAR,
      precioVenta: price,
      moneda: "DOP"
    });

  async function createOrder({ orderNo, customer, vehicle, price, saleDate, saleType, ncfType, down = 0, months = 0, rate = 0, dealerFinanced = 0, dealerMonths = 0, dealerRate = 0, status, paymentMethod, bank, notes, leadId = null }) {
    const tax = buildQuote(vehicle, price);
    const total = tax.totalRedondo;
    const financed = saleType === "financed" ? round2(total - down) : 0;
    const order = await one("sale_orders", {
      dealer_id: dealerId,
      branch_id: mainBranch.id,
      order_no: orderNo,
      lead_id: leadId,
      customer_id: customer.id,
      vehicle_id: vehicle.id,
      status,
      sale_price: price,
      sale_currency: "DOP",
      down_payment: down,
      financed_amount: financed,
      dealer_financed_amount: saleType === "financed" ? dealerFinanced : 0,
      dealer_term_months: saleType === "financed" ? dealerMonths : 0,
      dealer_interest_rate: saleType === "financed" ? dealerRate : 0,
      term_months: months,
      interest_rate: rate,
      salesperson_id: salespersonId,
      sale_date: saleDate,
      due_date: saleType === "financed" ? addDays(saleDate, 30) : saleDate,
      placa_amount: tax.placa,
      marbete_amount: tax.marbete,
      co2_amount: tax.co2,
      financing_institution: saleType === "financed" ? "Banco Popular" : null,
      exchange_rate: FX,
      sale_type: saleType,
      ncf_type: ncfType,
      payment_method: paymentMethod,
      bank_origin_destination: bank ?? null,
      subtotal: round2(tax.vehicleSubtotal + tax.placa + tax.marbete + tax.co2),
      itbis: tax.vehicleItbis,
      total,
      notes: notes ?? null
    });
    return { order, tax, total, down, financed, dealerFinanced };
  }

  async function emit({ order, customer, vehicle, tax, saleType, months, rate }) {
    await attachOrderPolicyDocs(order);
    const lines = [
      {
        description: `Vehículo ${vehicle.make} ${vehicle.model} ${vehicle.year} · VIN ${vehicle.vin}`,
        qty: 1,
        unit_price: tax.vehicleSubtotal,
        amount: tax.vehicleSubtotal,
        itbis: tax.vehicleItbis,
        itbis_rate: 18,
        is_exempt: false
      }
    ];
    for (const [label, amount] of [["Primera Placa", tax.placa], ["Marbete", tax.marbete], ["Emisiones CO2", tax.co2]]) {
      if (amount > 0) lines.push({ description: label, qty: 1, unit_price: amount, amount, itbis: 0, itbis_rate: 0, is_exempt: true });
    }
    const payload = {
      customer_name: customer.full_name,
      customer_id_hash: customer.isCompany ? piiHash(customer.document) : null,
      ncf_type: order.ncf_type,
      lines,
      has_financing: false,
      has_commission: Boolean(salespersonId),
      commission: { rate: 2, amount: round2((order.sale_price * 2) / 100) }
    };
    if (saleType === "financed") {
      const dealerAmount = Number(order.dealer_financed_amount ?? 0);
      const bankPrincipal = round2(Number(order.financed_amount) - dealerAmount);
      if (bankPrincipal > 0) {
        const payment = annuityPayment(bankPrincipal, rate, months);
        const totalFinanced = round2(payment * months);
        payload.has_financing = true;
        payload.financing = {
          description: `Financiamiento bancario ${order.order_no} — ${order.financing_institution ?? "Banco"}`,
          principal: bankPrincipal,
          interest: round2(totalFinanced - bankPrincipal),
          total: totalFinanced,
          months,
          start_date: order.sale_date,
          next_due_date: addDays(order.sale_date, 30)
        };
        payload.amortizations = amortizationAmounts(totalFinanced, payment, months).map((amount, i) => ({
          due_date: addDays(order.sale_date, 30 * (i + 1)),
          amount
        }));
      }

      if (dealerAmount > 0) {
        const dealerMonths = Number(order.dealer_term_months);
        const dealerPayment = annuityPayment(dealerAmount, Number(order.dealer_interest_rate), dealerMonths);
        const dealerTotal = round2(dealerPayment * dealerMonths);
        payload.has_dealer_financing = true;
        payload.dealer_financing = {
          description: `Financiamiento directo ${order.order_no}`,
          principal: dealerAmount,
          interest: round2(dealerTotal - dealerAmount),
          total: dealerTotal,
          months: dealerMonths,
          start_date: order.sale_date,
          next_due_date: addDays(order.sale_date, 30)
        };
        payload.dealer_amortizations = amortizationAmounts(dealerTotal, dealerPayment, dealerMonths).map((amount, i) => ({
          due_date: addDays(order.sale_date, 30 * (i + 1)),
          amount
        }));
      }
    }
    const result = await rpc(admin, "emit_invoice_transaction", { p_order_id: order.id, p_dealer_id: dealerId, p_payload: payload });
    return result;
  }

  const customerByDoc = (name) => {
    const found = customers.find((c) => c.full_name === name);
    if (!found) throw new Error(`Cliente no encontrado: ${name}`);
    return found;
  };

  await createOrder({
    orderNo: "OV-00001",
    customer: customerByDoc("Cliente de Prueba"),
    vehicle: byStock["A-0016"],
    price: byStock["A-0016"].list_price,
    saleDate: daysAgo(1),
    saleType: "cash",
    ncfType: null,
    status: "draft",
    paymentMethod: "efectivo",
    notes: "Cotización en borrador para seguimiento."
  });
  await createOrder({
    orderNo: "OV-00002",
    customer: customerByDoc("Pedro Antonio Jiménez"),
    vehicle: byStock["A-0007"],
    price: byStock["A-0007"].list_price,
    saleDate: daysAgo(3),
    saleType: "cash",
    ncfType: "B02",
    status: "confirmed",
    paymentMethod: "efectivo",
    notes: "Lista para facturar desde /sales."
  });

  const sale3 = await createOrder({
    orderNo: "OV-00003",
    customer: customerByDoc("Constructora Horizonte SRL"),
    vehicle: byStock["A-0001"],
    price: byStock["A-0001"].list_price,
    saleDate: daysAgo(12),
    saleType: "cash",
    ncfType: "B01",
    status: "confirmed",
    paymentMethod: "transferencia",
    bank: "Banco Popular",
    notes: "Flota corporativa."
  });
  const sale4 = await createOrder({
    orderNo: "OV-00004",
    customer: customerByDoc("María Fernanda Gómez"),
    vehicle: byStock["A-0002"],
    price: byStock["A-0002"].list_price,
    saleDate: daysAgo(45),
    saleType: "cash",
    ncfType: "B02",
    status: "confirmed",
    paymentMethod: "tarjeta",
    bank: "Banreservas"
  });
  const sale5 = await createOrder({
    orderNo: "OV-00005",
    customer: customerByDoc("José Alberto Rodríguez"),
    vehicle: byStock["A-0004"],
    price: byStock["A-0004"].list_price,
    saleDate: daysAgo(100),
    saleType: "financed",
    ncfType: "B02",
    down: 400000,
    months: 24,
    rate: 18,
    dealerFinanced: 250000,
    dealerMonths: 12,
    dealerRate: 0,
    status: "confirmed",
    paymentMethod: "financiamiento",
    bank: "Banco Popular",
    notes: "Financiamiento a 24 meses con inicial de RD$400,000."
  });
  const sale6 = await createOrder({
    orderNo: "OV-00006",
    customer: customerByDoc("Ana Lucía Martínez"),
    vehicle: byStock["A-0005"],
    price: byStock["A-0005"].list_price,
    saleDate: daysAgo(70),
    saleType: "financed",
    ncfType: "B02",
    down: 300000,
    months: 3,
    rate: 12,
    status: "confirmed",
    paymentMethod: "financiamiento",
    bank: "Banco Popular",
    notes: "Financiamiento corto ya saldado."
  });
  const sale7 = await createOrder({
    orderNo: "OV-00007",
    customer: customerByDoc("Luis Emilio Santos"),
    vehicle: byStock["A-0006"],
    price: byStock["A-0006"].list_price,
    saleDate: daysAgo(20),
    saleType: "cash",
    ncfType: "B02",
    status: "confirmed",
    paymentMethod: "efectivo"
  });

  const invoice3 = await emit({ ...sale3, customer: customerByDoc("Constructora Horizonte SRL"), vehicle: byStock["A-0001"] });
  const invoice4 = await emit({ ...sale4, customer: customerByDoc("María Fernanda Gómez"), vehicle: byStock["A-0002"] });
  const invoice5 = await emit({ ...sale5, customer: customerByDoc("José Alberto Rodríguez"), vehicle: byStock["A-0004"], saleType: "financed", months: 24, rate: 18 });
  const invoice6 = await emit({ ...sale6, customer: customerByDoc("Ana Lucía Martínez"), vehicle: byStock["A-0005"], saleType: "financed", months: 3, rate: 12 });
  const invoice7 = await emit({ ...sale7, customer: customerByDoc("Luis Emilio Santos"), vehicle: byStock["A-0006"] });

  const deliver = async (orderId) => {
    const { error } = await admin.from("sale_orders").update({ status: "delivered", delivery_date: daysAgo(5) }).eq("id", orderId);
    if (error) throw new Error(`deliver ${orderId}: ${error.message}`);
  };
  await deliver(sale3.order.id);
  await deliver(sale4.order.id);
  await deliver(sale5.order.id);

  const receiveFor = async (orderId, count, retainedOnFirst) => {
    const { data: receivable, error } = await admin
      .from("receivables")
      .select("*")
      .eq("sale_order_id", orderId)
      .like("description", "Financiamiento bancario%")
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!receivable) return;
    const { data: installments, error: amortError } = await admin
      .from("amortizations")
      .select("*")
      .eq("receivable_id", receivable.id)
      .order("due_date", { ascending: true });
    if (amortError) throw new Error(amortError.message);
    const pending = (installments ?? []).filter((a) => a.status !== "paid").slice(0, count);
    for (const [index, installment] of pending.entries()) {
      const retained = index === 0 ? retainedOnFirst : 0;
      await rpc(admin, "record_receivable_payment", {
        p_dealer_id: dealerId,
        p_actor_id: staff.finance,
        p_payment_id: uuid(),
        p_receivable_id: receivable.id,
        p_amortization_id: installment.id,
        p_amount: round2(Number(installment.amount) - retained),
        p_itbis_retained: retained,
        p_method: retained > 0 ? "transfer" : "cash",
        p_payment_date: addDays(installment.due_date, -2),
        p_note: retained > 0 ? "Cuota cobrada con ITBIS retenido por el cliente." : "Cuota cobrada completa."
      });
    }
  };
  await receiveFor(sale5.order.id, 2, 500);
  await receiveFor(sale6.order.id, 3, 0);

  const { error: commissionError } = await admin
    .from("commissions")
    .update({ status: "paid", paid_at: new Date().toISOString() })
    .eq("sale_order_id", sale3.order.id);
  if (commissionError) throw new Error(`commissions: ${commissionError.message}`);

  const { error: cancelInvError } = await admin
    .from("invoices")
    .update({
      status: "cancelled",
      cancelled_at: new Date().toISOString(),
      cancelled_by: ownerId,
      cancellation_type: 2,
      cancellation_notes: "Error de facturación: cliente solicitó otra unidad."
    })
    .eq("id", invoice7.invoice_id);
  if (cancelInvError) throw new Error(`cancel invoice7: ${cancelInvError.message}`);

  step("Taller");
  const repairSeeds = [
    { ro_no: "RO-00001", vehicle: byStock["A-0003"], status: "in_progress", diagnosis: "Cambio de clutch y revisión de transmisión.", labor: 18000, parts: 42000 },
    { ro_no: "RO-00002", vehicle: byStock["A-0013"], status: "ready", diagnosis: "Reparación de suspensión delantera.", labor: 12500, parts: 28500 },
    { ro_no: "RO-00003", vehicle: byStock["A-0009"], status: "delivered", diagnosis: "Mantenimiento de 60,000 km.", labor: 6500, parts: 14000 },
    { ro_no: "RO-00004", vehicle: byStock["A-0010"], status: "received", diagnosis: "Ruido en dirección asistida.", labor: 0, parts: 0 },
    { ro_no: "RO-00005", vehicle: byStock["A-0012"], status: "in_progress", diagnosis: "Detailing y cambio de aceite para entrega.", labor: 4500, parts: 6800 }
  ];
  for (const seed of repairSeeds) {
    const total = seed.labor + seed.parts;
    const repair = await one("repair_orders", {
      dealer_id: dealerId,
      branch_id: workshopBranch.id,
      vehicle_id: seed.vehicle.id,
      ro_no: seed.ro_no,
      status: seed.status,
      diagnosis: seed.diagnosis,
      labor_cost: seed.labor,
      parts_cost: seed.parts,
      total,
      currency: "DOP",
      entered_at: daysAgo(30),
      promise_date: addDays(daysAgo(1), 5),
      delivered_at: seed.status === "delivered" ? daysAgo(10) : null
    });
    await one("repair_order_mechanics", { dealer_id: dealerId, repair_order_id: repair.id, mechanic_id: staff.mechanic });
    const items = [];
    if (seed.labor > 0) items.push({ dealer_id: dealerId, repair_order_id: repair.id, item_type: "labor", description: "Mano de obra", qty: 1, unit_price: seed.labor, amount: seed.labor, currency: "DOP" });
    if (seed.parts > 0) items.push({ dealer_id: dealerId, repair_order_id: repair.id, item_type: "part", description: "Repuestos y consumibles", qty: 1, unit_price: seed.parts, amount: seed.parts, currency: "DOP" });
    if (items.length > 0) await many("repair_order_items", items);
  }

  step("Finanzas: movimientos de banco y caja");
  const transactionSeeds = [
    { type: "income", amount: 1500000, counterparty: "Ventas del mes", category: "Ventas", note: "Cobro de facturas", date: daysAgo(150), bank: bankDop },
    { type: "expense", amount: 95000, counterparty: "Nómina", category: "Personal", note: "Pago de nómina quincenal", date: daysAgo(140), bank: bankDop },
    { type: "expense", amount: 42000, counterparty: "EDEESTE", category: "Servicios", note: "Energía eléctrica", date: daysAgo(120), bank: bankDop },
    { type: "income", amount: 850000, counterparty: "Constructora Horizonte SRL", category: "Ventas", note: "Abono factura B01", date: daysAgo(95), bank: bankDop },
    { type: "expense", amount: 38000, counterparty: "Claro Dominicana", category: "Servicios", note: "Telefonía e internet", date: daysAgo(90), bank: bankDop },
    { type: "expense", amount: 65000, counterparty: "Publicidad RD", category: "Marketing", note: "Campaña digital", date: daysAgo(75), bank: bankDop },
    { type: "income", amount: 400000, counterparty: "José Alberto Rodríguez", category: "Ventas", note: "Inicial financiamiento", date: daysAgo(60), bank: bankDop },
    { type: "expense", amount: 12000, counterparty: "Caja Taller", category: "Operación", note: "Consumibles de taller", date: daysAgo(45), cash: workshopBox },
    { type: "expense", amount: 180000, counterparty: "Alquiler local", category: "Administración", note: "Renta mensual", date: daysAgo(30), bank: bankDop },
    { type: "income", amount: 985000, counterparty: "Venta Nissan Sentra", category: "Ventas", note: "Cobro en efectivo", date: daysAgo(20), cash: mainBox },
    { type: "expense", amount: 12000, currency: "USD", counterparty: "Copart USA", category: "Compras", note: "Pago de fees de subasta", date: daysAgo(20), bank: bankUsd },
    { type: "expense", amount: 25000, counterparty: "Inmobiliaria Caribe", category: "Administración", note: "Mantenimiento de instalaciones", date: daysAgo(12), bank: bankDop },
    { type: "income", amount: 350000, counterparty: "Ana Lucía Martínez", category: "Ventas", note: "Cobro de cuotas", date: daysAgo(5), bank: bankDop }
  ];
  const insertedTransactions = await many(
    "transactions",
    transactionSeeds.map((t) => ({
      dealer_id: dealerId,
      bank_account_id: t.bank?.id ?? null,
      cash_box_id: t.cash?.id ?? null,
      cost_center_id: t.category === "Ventas" ? salesCenter.id : t.category === "Operación" ? workshopCenter.id : adminCenter.id,
      type: t.type,
      amount: t.amount,
      currency: t.currency ?? "DOP",
      counterparty: t.counterparty,
      category: t.category,
      note: t.note,
      date: t.date,
      created_by: staff.finance
    }))
  );

  step("CRM: leads en todos los stages");
  const leadSeeds = [
    { name: "Ramón Estévez", phone: "809-555-0401", email: "ramon.estevez@example.com", source: "web", stage: "new", make: "Honda", model: "Civic", budget: 1200000 },
    { name: "Laura Peña", phone: "829-555-0402", email: "laura.pena@example.com", source: "facebook", stage: "contacted", make: "Hyundai", model: "Elantra", budget: 1300000 },
    { name: "Ingrid Castro", phone: "849-555-0403", email: "ingrid.castro@example.com", source: "walkin", stage: "qualified", make: "Toyota", model: "Corolla", budget: 1500000 },
    { name: "Miguel Ángel Ortiz", phone: "809-555-0404", email: "miguel.ortiz@example.com", source: "referral", stage: "proposal", make: "Mazda", model: "CX-5", budget: 1850000 },
    { name: "Patricia Lora", phone: "829-555-0405", email: "patricia.lora@example.com", source: "instagram", stage: "negotiation", make: "Ford", model: "Ranger", budget: 2400000 },
    { name: "Juan Pérez", phone: "809-555-0142", email: "juan@example.com", source: "web", stage: "negotiation", make: "Honda", model: "CR-V", budget: 1900000 },
    { name: "María Gómez", phone: "829-555-0188", email: "maria@example.com", source: "walkin", stage: "won", make: "Hyundai", model: "Tucson", budget: 1700000, wonAt: daysAgo(45), orderId: sale4.order.id },
    { name: "Héctor Batista", phone: "809-555-0408", email: "hector.batista@example.com", source: "google", stage: "lost", make: "Kia", model: "Sportage", budget: 1600000, lostReason: "Compró en otro concesionario" },
    { name: "Yadira Solano", phone: "829-555-0409", email: "yadira.solano@example.com", source: "whatsapp", stage: "new", make: "Toyota", model: "RAV4", budget: 2200000 },
    { name: "Andrés Familia", phone: "849-555-0410", email: "andres.familia@example.com", source: "web", stage: "contacted", make: "Jeep", model: "Grand Cherokee", budget: 2600000 }
  ];
  await many(
    "leads",
    leadSeeds.map((l) => ({
      dealer_id: dealerId,
      branch_id: mainBranch.id,
      name: l.name,
      phone: l.phone,
      email: l.email,
      source: l.source,
      stage: l.stage,
      interest_make: l.make,
      interest_model: l.model,
      budget: l.budget,
      budget_currency: "DOP",
      amount: l.budget,
      amount_currency: "DOP",
      assigned_to: salespersonId,
      won_at: l.wonAt ?? null,
      lost_reason: l.lostReason ?? null,
      sale_order_id: l.orderId ?? null
    }))
  );

  step("SOPs y documentos");
  await many("sops", [
    {
      dealer_id: dealerId,
      title: "Checklist de entrega de vehículos",
      category: "Ventas",
      body: "1. Verificar factura y NCF emitidos.\n2. Confirmar pago o financiamiento aprobado.\n3. Entregar llaves, marbete y manual.\n4. Registrar la entrega en el ERP y archivar el contrato firmado.",
      updated_by: staff.manager
    },
    {
      dealer_id: dealerId,
      title: "Recepción de vehículos en taller",
      category: "Taller",
      body: "Registrar kilometraje, fotos y diagnóstico inicial. No iniciar trabajos sin orden de reparación creada y aprobada.",
      updated_by: staff.service
    },
    {
      dealer_id: dealerId,
      title: "Cierre fiscal mensual (606, 607 y 608)",
      category: "Fiscal",
      body: "Generar y prevalidar los TXT desde /ncf antes del día 10. Guardar constancia de envío en el expediente y conciliar con el IT-1.",
      updated_by: staff.finance
    }
  ]);

  const contractPath = await uploadDoc("documents", `${dealerId}/seed/demo-contrato.pdf`, "Contrato de venta demo");
  const fiscalPath = await uploadDoc("documents", `${dealerId}/seed/demo-fiscal.pdf`, "Constancia fiscal demo");
  await many("documents", [
    { dealer_id: dealerId, name: "Contrato de venta OV-00003.pdf", category: "Contratos", file_path: contractPath, mime: "application/pdf", size: 900, uploaded_by: staff.sales },
    { dealer_id: dealerId, name: "Constancia DGII 606.pdf", category: "Fiscal", file_path: fiscalPath, mime: "application/pdf", size: 900, uploaded_by: staff.finance }
  ]);

  step("Conciliación bancaria demo (#48)");
  const demoCsv = [
    "fecha,descripcion,referencia,debito,credito,balance",
    `${daysAgo(150)},Cobro de facturas,DEP-001,0,1500000.00,2950000.00`,
    `${daysAgo(140)},Pago de nómina quincenal,ACH-002,95000.00,0,2855000.00`,
    `${daysAgo(60)},Inicial financiamiento José Alberto,DEP-003,0,400000.00,3255000.00`,
    `${daysAgo(5)},Cargo bancario mantenimiento cuenta,FEE-004,1250.00,0,3253750.00`
  ].join("\n");
  const csvSha256 = crypto.createHash("sha256").update(demoCsv).digest("hex");
  const bankImport = await one("bank_statement_imports", {
    dealer_id: dealerId,
    bank_account_id: bankDop.id,
    file_name: "extracto-popular-demo.csv",
    file_sha256: csvSha256,
    currency: "DOP",
    timezone: "America/Santo_Domingo",
    status: "imported",
    total_lines: 4,
    imported_by: staff.finance
  });
  const txIncome150 = insertedTransactions[0];
  const txPayroll = insertedTransactions[1];
  await many("bank_statement_lines", [
    {
      dealer_id: dealerId,
      import_id: bankImport.id,
      bank_account_id: bankDop.id,
      line_no: 1,
      posted_on: daysAgo(150),
      description: "Cobro de facturas",
      reference: "DEP-001",
      debit_cents: 0,
      credit_cents: 150000000,
      balance_cents: 295000000,
      currency: "DOP",
      line_fingerprint: crypto.createHash("sha256").update(`1|${daysAgo(150)}|DEP-001|150000000`).digest("hex"),
      status: "matched",
      matched_transaction_id: txIncome150.id,
      matched_by: staff.finance,
      matched_at: new Date().toISOString()
    },
    {
      dealer_id: dealerId,
      import_id: bankImport.id,
      bank_account_id: bankDop.id,
      line_no: 2,
      posted_on: daysAgo(140),
      description: "Pago de nómina quincenal",
      reference: "ACH-002",
      debit_cents: 9500000,
      credit_cents: 0,
      balance_cents: 285500000,
      currency: "DOP",
      line_fingerprint: crypto.createHash("sha256").update(`2|${daysAgo(140)}|ACH-002|9500000`).digest("hex"),
      status: "matched",
      matched_transaction_id: txPayroll.id,
      matched_by: staff.finance,
      matched_at: new Date().toISOString()
    },
    {
      dealer_id: dealerId,
      import_id: bankImport.id,
      bank_account_id: bankDop.id,
      line_no: 3,
      posted_on: daysAgo(60),
      description: "Inicial financiamiento José Alberto",
      reference: "DEP-003",
      debit_cents: 0,
      credit_cents: 40000000,
      balance_cents: 325500000,
      currency: "DOP",
      line_fingerprint: crypto.createHash("sha256").update(`3|${daysAgo(60)}|DEP-003|40000000`).digest("hex"),
      status: "unmatched"
    },
    {
      dealer_id: dealerId,
      import_id: bankImport.id,
      bank_account_id: bankDop.id,
      line_no: 4,
      posted_on: daysAgo(5),
      description: "Cargo bancario mantenimiento cuenta",
      reference: "FEE-004",
      debit_cents: 125000,
      credit_cents: 0,
      balance_cents: 325375000,
      currency: "DOP",
      line_fingerprint: crypto.createHash("sha256").update(`4|${daysAgo(5)}|FEE-004|125000`).digest("hex"),
      status: "unmatched"
    }
  ]);

  step("Catálogo global de plantillas documentales (10 familias)");
  const superAdminId = signIn.data.user?.id;
  if (!superAdminId) throw new Error("No se obtuvo el usuario SuperAdmin.");
  const templatesDir = path.resolve(import.meta.dirname, "../../../docs/plantillas-ventas");
  const todayIso = iso(new Date());

  for (const def of GLOBAL_DOCUMENT_CATALOG) {
    const { data: existingTpl } = await admin
      .from("document_templates")
      .select("id")
      .eq("scope", "global")
      .is("dealer_id", null)
      .eq("code", def.code)
      .maybeSingle();

    let templateId = existingTpl?.id;
    if (!templateId) {
      const inserted = await one("document_templates", {
        dealer_id: null,
        scope: "global",
        code: def.code,
        name: def.name,
        document_type: def.family,
        family: def.family,
        parent_code: def.parentCode,
        variant_code: def.variantCode,
        process_code: def.processCode,
        fulfillment_mode: def.fulfillmentMode,
        status: "draft",
        created_by: superAdminId
      });
      templateId = inserted.id;
    }

    if (def.fulfillmentMode === "pending_content" || !def.fileName) {
      continue;
    }

    const { data: approvedVer } = await admin
      .from("document_template_versions")
      .select("id")
      .is("dealer_id", null)
      .eq("template_id", templateId)
      .eq("status", "approved")
      .is("retired_at", null)
      .maybeSingle();
    if (approvedVer) continue;

    await admin
      .from("document_template_versions")
      .delete()
      .is("dealer_id", null)
      .eq("template_id", templateId)
      .eq("status", "draft");

    const content = await fs.readFile(path.join(templatesDir, def.fileName), "utf8");
    const buf = Buffer.from(content, "utf8");
    const sha256 = crypto.createHash("sha256").update(buf).digest("hex");
    const detectedVars = extractTemplateVariables(content);
    const storagePath = `global/templates/${def.code}/v1.md`;

    const { error: uploadErr } = await admin.storage.from("documents").upload(storagePath, buf, {
      contentType: "text/plain",
      upsert: true
    });
    if (uploadErr) throw new Error(`storage ${storagePath}: ${uploadErr.message}`);

    const version = await one("document_template_versions", {
      dealer_id: null,
      template_id: templateId,
      version_no: 1,
      status: "draft",
      file_path: storagePath,
      file_name: `${def.code}-v1.md`,
      mime: "text/plain",
      size: buf.length,
      sha256,
      variables: { required: detectedVars },
      change_note: "Versión maestra global sembrada desde docs/plantillas-ventas",
      custodian: "Catálogo Global Autiva",
      modality: def.defaultModality,
      required_phase: def.stage,
      signers: def.requiredSigners,
      annexes: [],
      approval_evidence: "Aprobación semilla del catálogo maestro global",
      created_by: superAdminId
    });

    await rpc(admin, "admin_approve_global_template_version", {
      p_version_id: version.id,
      p_actor_id: superAdminId,
      p_effective_from: todayIso
    });
  }

  step("Verificación");
  const expected = {
    vehicles: 16,
    customers: 11,
    suppliers: 5,
    sale_orders: 7,
    invoices: 5,
    receivables: 2,
    repair_orders: 5,
    purchase_orders: 4,
    supplier_tax_documents: 3,
    foreign_service_payments: 1,
    leads: 10,
    transactions: 13,
    commissions: 5,
    bank_statement_imports: 1,
    bank_statement_lines: 4
  };
  const summary = {};
  for (const [table, minimum] of Object.entries(expected)) {
    const total = await countRows(table, dealerId);
    summary[table] = total;
    if (total < minimum) throw new Error(`Verificación falló: ${table} tiene ${total}, se esperaban al menos ${minimum}.`);
  }

  const globalTemplatesCount = await admin
    .from("document_templates")
    .select("id", { count: "exact", head: true })
    .eq("scope", "global")
    .is("dealer_id", null);
  const globalApprovedCount = await admin
    .from("document_template_versions")
    .select("id", { count: "exact", head: true })
    .is("dealer_id", null)
    .eq("status", "approved")
    .is("retired_at", null);
  summary.global_document_templates = globalTemplatesCount.count ?? 0;
  summary.global_approved_versions = globalApprovedCount.count ?? 0;
  if (summary.global_document_templates < GLOBAL_DOCUMENT_CATALOG.length) {
    throw new Error(`Faltan plantillas globales: ${summary.global_document_templates}`);
  }
  const expectedGenerable = GLOBAL_DOCUMENT_CATALOG.filter((d) => d.fulfillmentMode === "generable").length;
  if (summary.global_approved_versions < expectedGenerable) {
    throw new Error(`Faltan versiones globales aprobadas: ${summary.global_approved_versions}`);
  }

  const activeInvoices = await admin.from("invoices").select("id", { count: "exact", head: true }).eq("dealer_id", dealerId).eq("status", "emitted");
  const cancelledInvoices = await admin.from("invoices").select("id", { count: "exact", head: true }).eq("dealer_id", dealerId).eq("status", "cancelled");
  if ((activeInvoices.count ?? 0) < 4) throw new Error("Verificación falló: faltan facturas activas.");
  if ((cancelledInvoices.count ?? 0) < 1) throw new Error("Verificación falló: falta la factura anulada.");

  console.log("\nConteos por tabla:");
  console.table(summary);
  console.log(`\nFacturas activas: ${activeInvoices.count} · anuladas: ${cancelledInvoices.count}`);
  console.log(`Comprobantes 606 sembrados: ${summary.supplier_tax_documents} | NCF emitidos: ${[invoice3, invoice4, invoice5, invoice6, invoice7].map((i) => i.ncf).join(", ")}`);
  console.log(`\nListo. Staff demo: gerente@demo.do / ventas@demo.do / finanzas@demo.do / taller@demo.do / mecanico@demo.do / viewer@demo.do — contraseña ${STAFF_PASSWORD}`);
}

main().catch((error) => {
  console.error(`\nERROR: ${error.message}`);
  process.exitCode = 1;
});
