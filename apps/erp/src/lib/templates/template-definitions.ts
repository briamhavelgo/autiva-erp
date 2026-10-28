import type { TemplateColumnDefinition, VehicleImportData, CustomerImportData } from "./types";

export const INVENTORY_COLUMNS: TemplateColumnDefinition[] = [
  {
    key: "stock_no",
    header: "No. Stock",
    aliases: ["stock", "stock_no", "no. stock", "numero de stock", "codigo stock", "num stock"],
    description: "Identificador único de stock en el concesionario. Si se deja vacío, se generará automáticamente.",
    required: false,
    type: "string",
    example: "STK-2026-001"
  },
  {
    key: "vin",
    header: "VIN / Chasis",
    aliases: ["vin", "chasis", "chassis", "no chasis", "numero chasis", "no. chasis", "serial"],
    description: "Número de identificación del vehículo (17 caracteres). Obligatorio y único.",
    required: true,
    type: "string",
    example: "4T1B11HK5MU123456"
  },
  {
    key: "make",
    header: "Marca",
    aliases: ["make", "marca", "fabricante"],
    description: "Marca del fabricante (ej. Toyota, Honda, Hyundai, Kia, Ford).",
    required: true,
    type: "string",
    example: "Toyota"
  },
  {
    key: "model",
    header: "Modelo",
    aliases: ["model", "modelo", "linea"],
    description: "Modelo y versión del vehículo (ej. RAV4 XLE, CR-V EX-L, Tucson).",
    required: true,
    type: "string",
    example: "RAV4 XLE"
  },
  {
    key: "year",
    header: "Año",
    aliases: ["year", "año", "ano", "modelo año"],
    description: "Año de fabricación (ej. 2022).",
    required: false,
    type: "number",
    example: 2022
  },
  {
    key: "color",
    header: "Color",
    aliases: ["color", "color exterior", "pintura"],
    description: "Color exterior del vehículo.",
    required: false,
    type: "string",
    example: "Gris Plata"
  },
  {
    key: "mileage",
    header: "Kilometraje / Millas",
    aliases: ["mileage", "millaje", "kilometraje", "km", "millas", "recorrido"],
    description: "Kilometraje o millaje registrado (número entero).",
    required: false,
    type: "number",
    example: 42500
  },
  {
    key: "engine",
    header: "Motor",
    aliases: ["engine", "motor", "cilindrada", "cilindros"],
    description: "Especificación del motor (ej. 2.5L 4 Cil, 2.0L Turbo, Híbrido).",
    required: false,
    type: "string",
    example: "2.5L 4 Cil"
  },
  {
    key: "transmission",
    header: "Transmisión",
    aliases: ["transmission", "transmision", "caja", "tipo transmision"],
    description: "Tipo de transmisión (ej. Automática, Secuencial, Mecánica, CVT).",
    required: false,
    type: "string",
    example: "Automática"
  },
  {
    key: "status",
    header: "Estado",
    aliases: ["status", "estado", "estatus", "condicion"],
    description: "Estado operativo: available, in_transit, in_stock, reserved, sold, in_repair, consigned, returned.",
    required: false,
    type: "enum",
    allowedValues: ["available", "in_transit", "in_stock", "reserved", "sold", "in_repair", "consigned", "returned"],
    example: "available"
  },
  {
    key: "source",
    header: "Origen",
    aliases: ["source", "origen", "fuente", "tipo ingreso"],
    description: "Origen del vehículo (ej. purchase, auction, consignment, tradein).",
    required: false,
    type: "string",
    example: "purchase"
  },
  {
    key: "acquired_at",
    header: "Fecha Adquisición",
    aliases: ["acquired_at", "fecha adquisicion", "fecha compra", "fecha de compra"],
    description: "Fecha en que se adquirió el vehículo (AAAA-MM-DD o DD/MM/AAAA).",
    required: false,
    type: "date",
    example: "2026-09-15"
  },
  {
    key: "cif_issued_at",
    header: "Fecha Emisión CIF",
    aliases: ["cif_issued_at", "fecha cif", "emision cif", "fecha aduana"],
    description: "Fecha de emisión del CIF; de aquí se toma la tasa del Banco Central para las tasas DGII.",
    required: false,
    type: "date",
    example: "2026-10-01"
  },
  {
    key: "arrived_at",
    header: "Fecha Llegada",
    aliases: ["arrived_at", "fecha llegada", "llegada dealer", "fecha arribo"],
    description: "Fecha en que el vehículo llegó físicamente al dealer.",
    required: false,
    type: "date",
    example: "2026-10-10"
  },
  {
    key: "lot_number",
    header: "No. Lote Subasta",
    aliases: ["lot_number", "lote", "no lote", "lot", "subasta lote"],
    description: "Número de lote si fue adquirido en subasta (Copart, Manheim, IAAI).",
    required: false,
    type: "string",
    example: "58923012"
  },
  {
    key: "purchase_price",
    header: "Precio Compra",
    aliases: ["purchase_price", "precio compra", "costo compra", "costo adquisicion", "compra"],
    description: "Monto de compra o adjudicación en subasta.",
    required: false,
    type: "number",
    example: 18500.00
  },
  {
    key: "purchase_currency",
    header: "Moneda Compra",
    aliases: ["purchase_currency", "moneda compra", "moneda costo", "currency compra"],
    description: "Moneda de compra: USD o DOP (por defecto USD).",
    required: false,
    type: "enum",
    allowedValues: ["USD", "DOP"],
    example: "USD"
  },
  {
    key: "supplier_name",
    header: "Proveedor / Dealer",
    aliases: ["supplier_name", "proveedor", "supplier", "dealer", "nombre proveedor", "dealer vendedor"],
    description: "Nombre del proveedor o dealer vendedor. Si no existe, se creará automáticamente.",
    required: false,
    type: "string",
    example: "Auto Import Dominicana"
  },
  {
    key: "supplier_rnc",
    header: "RNC Proveedor",
    aliases: ["supplier_rnc", "rnc proveedor", "rnc dealer", "rnc"],
    description: "RNC o Cédula fiscal del proveedor para compras a dealers.",
    required: false,
    type: "string",
    example: "131888999"
  },
  {
    key: "dealer_invoice_no",
    header: "Factura / NCF Compra",
    aliases: ["dealer_invoice_no", "factura", "ncf", "no factura", "numero factura", "factura dealer", "ncf compra"],
    description: "Número de factura fiscal (NCF) del dealer vendedor cuando aplica.",
    required: false,
    type: "string",
    example: "B0100000543"
  },
  {
    key: "cif_usd",
    header: "Valor CIF (USD)",
    aliases: ["cif_usd", "cif", "valor cif", "cif usd", "aduanas cif"],
    description: "Valor CIF en USD para cálculo automático de Primera Placa DGII (17%).",
    required: false,
    type: "number",
    example: 19200.00
  },
  {
    key: "co2_g_km",
    header: "Emisión CO2 (g/km)",
    aliases: ["co2_g_km", "co2", "emision co2", "gramos co2", "co2 g/km"],
    description: "Emisión de CO2 en g/km para escala impositiva DGII.",
    required: false,
    type: "number",
    example: 165
  },
  {
    key: "list_price",
    header: "Precio Venta (Lista)",
    aliases: ["list_price", "precio venta", "precio lista", "precio publico", "pvp"],
    description: "Precio de venta al público sugerido (incluye ITBIS).",
    required: false,
    type: "number",
    example: 1650000.00
  },
  {
    key: "list_currency",
    header: "Moneda Venta",
    aliases: ["list_currency", "moneda venta", "moneda lista", "currency venta"],
    description: "Moneda de precio de venta: DOP o USD (por defecto DOP).",
    required: false,
    type: "enum",
    allowedValues: ["DOP", "USD"],
    example: "DOP"
  },
  {
    key: "location",
    header: "Ubicación en Patio",
    aliases: ["location", "ubicacion", "patio", "showroom", "localizacion"],
    description: "Espacio físico o ubicación dentro del dealer.",
    required: false,
    type: "string",
    example: "Showroom Principal - Bahía 2"
  },
  {
    key: "description",
    header: "Descripción / Notas",
    aliases: ["description", "descripcion", "notas", "observaciones", "detalles"],
    description: "Equipamiento, detalles o notas comerciales del vehículo.",
    required: false,
    type: "string",
    example: "Sunroof, asientos de piel, llave inteligente, único dueño importado de USA."
  }
];

export const CUSTOMER_COLUMNS: TemplateColumnDefinition[] = [
  {
    key: "full_name",
    header: "Nombre Completo / Razón Social",
    aliases: ["full_name", "nombre", "nombre completo", "cliente", "razon social", "empresa", "nombre cliente"],
    description: "Nombre y apellido del cliente persona física o razón social de la empresa.",
    required: true,
    type: "string",
    example: "Juan Carlos Pérez Rodríguez"
  },
  {
    key: "is_company",
    header: "Tipo (Persona / Empresa)",
    aliases: ["is_company", "tipo", "tipo cliente", "es empresa", "persona/empresa"],
    description: "Escriba 'Empresa' o 'SI' si es persona jurídica con RNC; 'Persona' o 'NO' para persona física.",
    required: false,
    type: "boolean",
    example: "Persona"
  },
  {
    key: "cedula",
    header: "Cédula (11 dígitos)",
    aliases: ["cedula", "cedula identidad", "doc identidad", "cedula_enc", "no cedula"],
    description: "Cédula dominicana de 11 dígitos numéricos sin guiones (ej. 40223456789). Se almacena cifrada AES-256.",
    required: false,
    type: "string",
    example: "40200000000"
  },
  {
    key: "rnc",
    header: "RNC (9 dígitos)",
    aliases: ["rnc", "rnc empresa", "rnc fiscal", "rnc_enc", "no rnc"],
    description: "Registro Nacional del Contribuyente de 9 dígitos numéricos sin guiones (ej. 131234567). Se almacena cifrado AES-256.",
    required: false,
    type: "string",
    example: "131000000"
  },
  {
    key: "email",
    header: "Correo Electrónico",
    aliases: ["email", "correo", "correo electronico", "e-mail"],
    description: "Dirección de correo electrónico válida del cliente.",
    required: false,
    type: "string",
    example: "jperez@ejemplo.do"
  },
  {
    key: "phone",
    header: "Teléfono / Celular",
    aliases: ["phone", "telefono", "celular", "whatsapp", "contacto"],
    description: "Número telefónico de contacto (ej. 8095551234).",
    required: false,
    type: "string",
    example: "8095550199"
  },
  {
    key: "address",
    header: "Dirección",
    aliases: ["address", "direccion", "ubicacion", "domicilio", "ciudad"],
    description: "Dirección física, sector o ciudad del cliente.",
    required: false,
    type: "string",
    example: "Av. Winston Churchill #45, Piantini, Santo Domingo"
  },
  {
    key: "notes",
    header: "Notas / Perfil Comercial",
    aliases: ["notes", "notas", "observaciones", "comentarios"],
    description: "Preferencias de compra, notas de negociación o historial relevante.",
    required: false,
    type: "string",
    example: "Cliente interesado en SUVs japonesas para entrega inmediata."
  }
];

export const INVENTORY_SAMPLE_ROWS: Partial<VehicleImportData>[] = [
  {
    stock_no: "STK-2026-001",
    vin: "4T1B11HK5MU123456",
    make: "Toyota",
    model: "RAV4 XLE",
    year: 2022,
    color: "Gris Plata",
    mileage: 38500,
    engine: "2.5L 4 Cil",
    transmission: "Automática",
    status: "available",
    source: "purchase",
    acquired_at: "2026-09-15",
    cif_issued_at: "2026-10-01",
    arrived_at: "2026-10-10",
    lot_number: "58923012",
    purchase_price: 18500,
    purchase_currency: "USD",
    cif_usd: 19200,
    co2_g_km: 165,
    list_price: 1650000,
    list_currency: "DOP",
    location: "Showroom Principal - Bahía 1",
    description: "Cámara de reversa, sunroof, asientos eléctricos, llave inteligente."
  },
  {
    stock_no: "STK-2026-002",
    vin: "2HKRW2H87MH654321",
    make: "Honda",
    model: "CR-V EX-L AWD",
    year: 2021,
    color: "Blanco Perla",
    mileage: 45200,
    engine: "1.5L Turbo",
    transmission: "Automática CVT",
    status: "available",
    source: "purchase",
    acquired_at: "2026-09-15",
    cif_issued_at: "2026-10-01",
    arrived_at: "2026-10-10",
    lot_number: "47819203",
    purchase_price: 17800,
    purchase_currency: "USD",
    cif_usd: 18400,
    co2_g_km: 155,
    list_price: 1580000,
    list_currency: "DOP",
    location: "Showroom Principal - Bahía 2",
    description: "AWD, asientos en piel, compuerta eléctrica, sistema Honda Sensing."
  },
  {
    stock_no: "STK-2026-003",
    vin: "KM8J33A45NU987654",
    make: "Hyundai",
    model: "Tucson Limited",
    year: 2023,
    color: "Negro Obsidiana",
    mileage: 22000,
    engine: "2.5L GDI",
    transmission: "Automática 8 Vel",
    status: "available",
    source: "purchase",
    acquired_at: "2026-09-15",
    cif_issued_at: "2026-10-01",
    arrived_at: "2026-10-10",
    lot_number: "63201948",
    purchase_price: 21500,
    purchase_currency: "USD",
    cif_usd: 22300,
    co2_g_km: 160,
    list_price: 1890000,
    list_currency: "DOP",
    location: "Showroom Principal - Bahía 3",
    description: "Pantalla digital de 10.25'', techo panorámico, aros de 19 pulgadas."
  }
];

export const CUSTOMER_SAMPLE_ROWS: Partial<CustomerImportData>[] = [
  {
    full_name: "Juan Carlos Pérez Rodríguez",
    is_company: false,
    cedula: "00100000017",
    rnc: "",
    email: "juan.perez@ejemplo.do",
    phone: "8095550199",
    address: "Av. Winston Churchill #45, Piantini, Santo Domingo",
    notes: "Comprador particular, busca financiamiento a 36 meses."
  },
  {
    full_name: "Inversiones Caribeñas SRL",
    is_company: true,
    cedula: "",
    rnc: "101000007",
    email: "facturacion@inversionescaribe.do",
    phone: "8095550250",
    address: "Calle Roberto Pastoriza #202, Naco, Santo Domingo",
    notes: "Empresa con crédito fiscal B01. Requiere flota de 2 SUVs."
  },
  {
    full_name: "Dra. María Elena Gómez",
    is_company: false,
    cedula: "00100000025",
    rnc: "",
    email: "maria.gomez@medicos.do",
    phone: "8295550388",
    address: "Av. 27 de Febrero #500, Santiago de los Caballeros",
    notes: "Compra al contado con transferencia bancaria directa."
  }
];
