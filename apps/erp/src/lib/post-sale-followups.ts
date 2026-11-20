import { z } from "zod";

// Seguimiento post-entrega (respuestas del negocio, 2026-11-18, sección E): contacto a los 30 días, encuesta de cuatro
// preguntas y 2 reintentos si el cliente no contesta (3 intentos en total). Lo hace servicio al cliente.
export const FOLLOWUP_DELAY_DAYS = 30;
export const FOLLOWUP_MAX_ATTEMPTS = 3;

export const FOLLOWUP_STATUS_LABELS: Record<string, string> = {
  pending: "Pendiente",
  completed: "Completado",
  unreachable: "Sin contacto"
};

export const FOLLOWUP_SURVEY_QUESTIONS = {
  experience: "¿Cómo ha sido su experiencia de compra con nosotros?",
  failure: "¿El vehículo ha presentado alguna falla mecánica?",
  failureDetails: "Detalle y especifique las fallas",
  failureReported: "¿Se reportó la falla al departamento correspondiente?",
  responseTime: "¿El tiempo de respuesta fue satisfactorio?",
  suggestions: "¿Cuáles serían sus sugerencias y recomendaciones para ayudarnos a mejorar nuestros procesos y la calidad del servicio?"
} as const;

const yesNo = (message: string) =>
  z.string().transform((value, ctx) => {
    if (value === "yes") return true;
    if (value === "no") return false;
    ctx.addIssue({ code: "custom", message });
    return z.NEVER;
  });
const text = (max: number, label: string) =>
  z.string().transform((value) => value.replace(/\r\n?/g, "\n")).pipe(z.string().trim().max(max, `${label} no puede superar ${max.toLocaleString("en-US")} caracteres`));

export const followupAttemptSchema = z
  .object({
    followup_id: z.string().uuid("Seguimiento inválido"),
    outcome: z.enum(["answered", "no_answer"], { message: "Indica si el cliente contestó" }),
    notes: text(1000, "Las notas"),
    experience_comment: text(2000, "La experiencia de compra"),
    had_mechanical_failure: z.string(),
    failure_details: text(2000, "El detalle de la falla"),
    failure_reported: z.string(),
    response_time_ok: z.string(),
    suggestions: text(2000, "Las sugerencias")
  })
  .transform((value, ctx) => {
    if (value.outcome === "no_answer") {
      return { followup_id: value.followup_id, outcome: value.outcome, notes: value.notes || null, survey: null };
    }
    const failure = yesNo("Indica si el vehículo ha presentado alguna falla mecánica").safeParse(value.had_mechanical_failure);
    const timeOk = yesNo("Indica si el tiempo de respuesta fue satisfactorio").safeParse(value.response_time_ok);
    const reported = value.failure_reported ? yesNo("Indica si se reportó la falla").safeParse(value.failure_reported) : null;
    const fail = (message: string) => {
      ctx.addIssue({ code: "custom", message });
      return z.NEVER;
    };
    if (!value.experience_comment) return fail("Indica cómo ha sido su experiencia de compra");
    if (!failure.success) return fail(failure.error.issues[0]?.message ?? "Respuesta inválida");
    if (failure.data && !value.failure_details) return fail("Si hubo una falla, detalla cuál fue");
    if (failure.data && !(reported && reported.success)) return fail("Indica si la falla se reportó al departamento correspondiente");
    if (!timeOk.success) return fail(timeOk.error.issues[0]?.message ?? "Respuesta inválida");
    return {
      followup_id: value.followup_id,
      outcome: value.outcome,
      notes: value.notes || null,
      survey: {
        experience_comment: value.experience_comment,
        had_mechanical_failure: failure.data,
        failure_details: failure.data ? value.failure_details : null,
        failure_reported: failure.data && reported && reported.success ? reported.data : null,
        response_time_ok: timeOk.data,
        suggestions: value.suggestions || null
      }
    };
  });

export type FollowupTiming = { kind: "upcoming"; days: number } | { kind: "due" } | { kind: "overdue"; days: number };

function dayNumber(date: string): number {
  return Math.floor(new Date(`${date}T00:00:00Z`).getTime() / 86_400_000);
}

/** Cuándo toca contactar: "upcoming" faltan días, "due" es hoy, "overdue" lleva días de retraso. */
export function followupTiming(dueDate: string, today: string): FollowupTiming {
  const diff = dayNumber(dueDate) - dayNumber(today);
  if (diff > 0) return { kind: "upcoming", days: diff };
  if (diff === 0) return { kind: "due" };
  return { kind: "overdue", days: -diff };
}

export function attemptsLeft(attemptsCount: number): number {
  return Math.max(0, FOLLOWUP_MAX_ATTEMPTS - attemptsCount);
}
