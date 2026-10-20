"use server";

const BASE = "https://www.bancentral.gov.do";

export interface ExchangeRateResult {
  rate: number;
  requestedDate: string;
  effectiveDate: string;
}

interface BancoCentralItem {
  date: string;
  dateFormatted?: string;
  purchaseValue?: number;
  purchaseValueFormatted?: string;
  sellingValue?: number;
  sellingValueFormatted?: string;
}

interface BancoCentralApiResponse {
  result?: {
    items?: BancoCentralItem[];
    total?: number;
  };
}

/**
 * Consulta la tasa de cambio de venta histórica del Banco Central de la República Dominicana.
 * Si la fecha cae en fin de semana o feriado, retrocede hasta 7 días hábiles para encontrar
 * la última tasa oficial vigente.
 */
export async function fetchBancoCentralExchangeRate(targetDateStr: string): Promise<ExchangeRateResult | null> {
  // Asegurar formato YYYY-MM-DD
  const cleanDateStr = targetDateStr.slice(0, 10);
  const targetDate = new Date(`${cleanDateStr}T12:00:00Z`);
  if (isNaN(targetDate.getTime())) {
    throw new Error("Fecha inválida.");
  }

  // Regla aduanal/fiscal: se toma la tasa oficial del día hábil anterior a la fecha de adquisición
  const toDate = new Date(targetDate);
  toDate.setDate(toDate.getDate() - 1);

  // Rango de búsqueda de hasta 7 días previos al día anterior para cubrir fines de semana y feriados
  const fromDate = new Date(toDate);
  fromDate.setDate(fromDate.getDate() - 7);

  // 1. Obtener cookies de sesión de la página del Banco Central
  let cookieStr = "";
  try {
    const pageRes = await fetch(`${BASE}/SectorExterno/HistoricoTasas`, {
      headers: {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
        "Accept": "text/html,*/*",
      },
      next: { revalidate: 3600 } // cache por 1 hora para evitar golpear la landing continuamente
    });

    const setCookies = pageRes.headers.getSetCookie?.() ?? [];
    const cookies: Record<string, string> = {};
    for (const c of setCookies) {
      if (!c) continue;
      const parts = c.split(";");
      const pair = parts[0];
      if (!pair) continue;
      const [name, ...rest] = pair.split("=");
      const value = rest.join("=");
      if (name && value) cookies[name.trim()] = value.trim();
    }
    cookieStr = Object.entries(cookies).map(([k, v]) => `${k}=${v}`).join("; ");
  } catch (err) {
    console.error("[banco-central] Error obteniendo cookies de sesión:", err);
  }

  // 2. Consultar el endpoint de tasas históricas
  const params = new URLSearchParams({
    fromDate: fromDate.toISOString(),
    toDate: toDate.toISOString(),
    purchaseColumnOrder: "",
    sellingColumnOrder: "",
    dateColumnOrder: "desc",
    isForReporting: "false",
  });

  try {
    const res = await fetch(`${BASE}/Home/GetHistoricalExchangeRates`, {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
        ...(cookieStr ? { "Cookie": cookieStr } : {}),
        "Referer": `${BASE}/SectorExterno/HistoricoTasas`,
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
        "X-Requested-With": "XMLHttpRequest",
      },
      body: params.toString(),
      cache: "no-store"
    });

    if (!res.ok) throw new Error(`HTTP ${res.status}: ${await res.text().catch(() => "")}`);

    const data = (await res.json()) as BancoCentralApiResponse;
    const items = data.result?.items ?? [];

    if (items.length === 0) {
      return null;
    }

    // Tomamos el item más reciente dentro del rango (dateColumnOrder: "desc")
    for (const item of items) {
      let selling = item.sellingValue;
      if (!selling && item.sellingValueFormatted) {
        selling = parseFloat(item.sellingValueFormatted.replace(/,/g, ""));
      }

      if (selling && selling > 0) {
        const itemDate = item.date ? item.date.slice(0, 10) : cleanDateStr;
        return {
          rate: Math.round(selling * 10000) / 10000,
          requestedDate: cleanDateStr,
          effectiveDate: itemDate
        };
      }
    }

    return null;
  } catch (error) {
    console.error("[banco-central] Error consultando histórico de tasas:", error);
    throw new Error("No se pudo consultar el Banco Central. Intenta de nuevo.");
  }
}

/**
 * Server Action para ser invocada desde componentes cliente al seleccionar la fecha de adquisición.
 */
export async function getBancoCentralRateAction(
  dateStr: string
): Promise<{ rate?: number; effectiveDate?: string; error?: string }> {
  if (!dateStr) return { error: "Fecha requerida." };
  try {
    const result = await fetchBancoCentralExchangeRate(dateStr);
    if (!result || !result.rate) {
      return { error: "No se encontró cotización en el Banco Central para esta fecha." };
    }
    return { rate: result.rate, effectiveDate: result.effectiveDate };
  } catch (e: any) {
    return { error: e.message || "Error al consultar la tasa del Banco Central." };
  }
}
