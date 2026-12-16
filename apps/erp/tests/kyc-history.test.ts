import { describe, expect, it } from "vitest";
import {
  KYC_EVENT_LABELS,
  KYC_VERSION_EVENTS,
  buildKycHistory,
  diffKycSnapshots,
  isKycVersionEvent,
  parseKycSnapshot,
  type KycSnapshotData
} from "../src/lib/kyc-history";

const context = { factorLabels: { high_risk_country: "País o jurisdicción de alto riesgo", third_party: "Compra a nombre de un tercero" } };

function snapshot(profile: Record<string, unknown> = {}, extra: Partial<KycSnapshotData> = {}): KycSnapshotData {
  return { profile: { occupation: "Comerciante", risk_score: 0, risk_level: "low", risk_flags: [], is_pep: false, ...profile }, nationality: "Dominicana", persons: [], ...extra };
}

const owner = { id: "p1", role: "beneficial_owner", full_name: "Juan Dueño", id_type: "cedula", id_enc: "enc1", ownership_pct: 40, is_pep: false };

describe("parseKycSnapshot", () => {
  it("lee la copia guardada", () => {
    const parsed = parseKycSnapshot({ profile: { occupation: "Chef" }, nationality: "Española", persons: [owner] });
    expect(parsed?.nationality).toBe("Española");
    expect(parsed?.persons).toHaveLength(1);
  });

  it("rechaza lo que no tiene la forma esperada", () => {
    expect(parseKycSnapshot(null)).toBeNull();
    expect(parseKycSnapshot("x")).toBeNull();
    expect(parseKycSnapshot({ nationality: "DO" })).toBeNull();
    expect(parseKycSnapshot([])).toBeNull();
  });

  it("tolera personas mal formadas y nacionalidad ausente", () => {
    const parsed = parseKycSnapshot({ profile: {}, persons: [owner, "x", null] });
    expect(parsed?.persons).toHaveLength(1);
    expect(parsed?.nationality).toBeNull();
  });
});

describe("eventos", () => {
  it("todos los eventos tienen su texto", () => {
    for (const event of KYC_VERSION_EVENTS) expect(KYC_EVENT_LABELS[event]).toBeTruthy();
  });

  it("reconoce solo los eventos conocidos", () => {
    expect(isKycVersionEvent("reviewed")).toBe(true);
    expect(isKycVersionEvent("borrado")).toBe(false);
    expect(isKycVersionEvent(undefined)).toBe(false);
  });
});

describe("diffKycSnapshots", () => {
  it("no marca nada si no cambió nada", () => {
    expect(diffKycSnapshots(snapshot(), snapshot(), context)).toEqual([]);
  });

  it("muestra el dato anterior y el nuevo", () => {
    const changes = diffKycSnapshots(snapshot(), snapshot({ occupation: "Empresario" }), context);
    expect(changes).toEqual([{ kind: "changed", label: "Profesión u ocupación", from: "Comerciante", to: "Empresario" }]);
  });

  it("trata nulo, vacío y ausente como lo mismo", () => {
    const a = snapshot({ purpose: null });
    const b = snapshot({ purpose: "" });
    const c = snapshot();
    expect(diffKycSnapshots(a, b, context)).toEqual([]);
    expect(diffKycSnapshots(b, c, context)).toEqual([]);
  });

  it("muestra «vacío» cuando se borra un dato o se llena uno nuevo", () => {
    expect(diffKycSnapshots(snapshot(), snapshot({ occupation: null }), context)).toEqual([
      { kind: "changed", label: "Profesión u ocupación", from: "Comerciante", to: "vacío" }
    ]);
    expect(diffKycSnapshots(snapshot(), snapshot({ purpose: "Uso personal" }), context)).toEqual([
      { kind: "changed", label: "Propósito de la relación", from: "vacío", to: "Uso personal" }
    ]);
  });

  it("escribe las fechas como día/mes/año", () => {
    const changes = diffKycSnapshots(snapshot(), snapshot({ last_reviewed_on: "2026-12-16", next_review_on: "2027-12-16" }), context);
    expect(changes).toEqual([
      { kind: "changed", label: "Última revisión", from: "vacío", to: "16/12/2026" },
      { kind: "changed", label: "Próxima revisión", from: "vacío", to: "16/12/2027" }
    ]);
  });

  it("usa los nombres del nivel de riesgo y de los factores", () => {
    const changes = diffKycSnapshots(
      snapshot(),
      snapshot({ risk_level: "high", risk_score: 60, risk_flags: ["third_party", "high_risk_country"] }),
      context
    );
    expect(changes).toContainEqual({ kind: "changed", label: "Nivel de riesgo calculado", from: "Riesgo bajo", to: "Riesgo alto" });
    expect(changes).toContainEqual({ kind: "changed", label: "Puntaje de riesgo", from: "0", to: "60" });
    expect(changes).toContainEqual({
      kind: "changed",
      label: "Factores de riesgo marcados",
      from: "ninguno",
      to: "Compra a nombre de un tercero; País o jurisdicción de alto riesgo"
    });
  });

  it("no cuenta como cambio el orden de los factores", () => {
    const a = snapshot({ risk_flags: ["third_party", "high_risk_country"] });
    const b = snapshot({ risk_flags: ["high_risk_country", "third_party"] });
    expect(diffKycSnapshots(a, b, context)).toEqual([]);
  });

  it("deja la clave si el factor ya no existe en la configuración", () => {
    const changes = diffKycSnapshots(snapshot(), snapshot({ risk_flags: ["custom_9"] }), context);
    expect(changes[0]).toMatchObject({ to: "custom_9" });
  });

  it("avisa que cambió el documento de identidad sin mostrar el número", () => {
    const changes = diffKycSnapshots(snapshot({ id_doc_enc: "a" }), snapshot({ id_doc_enc: "b" }), context);
    expect(changes).toEqual([{ kind: "updated", label: "Número del documento de identidad" }]);
    expect(JSON.stringify(changes)).not.toContain('"a"');
  });

  it("describe la aprobación de la alta gerencia", () => {
    const changes = diffKycSnapshots(snapshot({ is_pep: true }), snapshot({ is_pep: true, pep_approved_at: "2026-12-16T10:00:00Z" }), context);
    expect(changes).toEqual([{ kind: "changed", label: "Aprobación de la alta gerencia", from: "sin aprobar", to: "aprobada" }]);
  });

  it("dos aprobaciones en fechas distintas no se marcan como cambio", () => {
    const a = snapshot({ pep_approved_at: "2026-12-16T10:00:00Z" });
    const b = snapshot({ pep_approved_at: "2026-12-17T10:00:00Z" });
    expect(diffKycSnapshots(a, b, context)).toEqual([]);
  });

  it("muestra Sí/No en los campos de verdadero o falso", () => {
    const changes = diffKycSnapshots(snapshot(), snapshot({ is_pep: true }), context);
    expect(changes).toEqual([{ kind: "changed", label: "Persona expuesta políticamente (PEP)", from: "No", to: "Sí" }]);
  });

  it("detecta el cambio de nacionalidad del cliente", () => {
    const changes = diffKycSnapshots(snapshot(), snapshot({}, { nationality: "Española" }), context);
    expect(changes).toEqual([{ kind: "changed", label: "Nacionalidad", from: "Dominicana", to: "Española" }]);
  });

  describe("representantes y beneficiarios finales", () => {
    it("avisa de la persona agregada con su participación", () => {
      const changes = diffKycSnapshots(snapshot(), snapshot({}, { persons: [owner] }), context);
      expect(changes).toEqual([{ kind: "added", label: "Beneficiario final agregado", detail: "Juan Dueño · 40 %" }]);
    });

    it("avisa de la persona quitada y la deja identificada", () => {
      const changes = diffKycSnapshots(snapshot({}, { persons: [owner] }), snapshot(), context);
      expect(changes).toEqual([{ kind: "removed", label: "Beneficiario final quitado", detail: "Juan Dueño · 40 %" }]);
    });

    it("una persona retirada con fecha y motivo se muestra como quitada, con su motivo", () => {
      const retired = { ...owner, removed_at: "2026-12-16T12:00:00Z", removal_reason: "Ya no participa en la empresa" };
      const changes = diffKycSnapshots(snapshot({}, { persons: [owner] }), snapshot({}, { persons: [retired] }), context);
      expect(changes).toEqual([
        { kind: "removed", label: "Beneficiario final quitado", detail: "Juan Dueño · 40 % · motivo: Ya no participa en la empresa" }
      ]);
    });

    it("una persona que ya estaba retirada no vuelve a aparecer en las versiones siguientes", () => {
      const retired = { ...owner, removed_at: "2026-12-16T12:00:00Z", removal_reason: "Ya no participa" };
      expect(diffKycSnapshots(snapshot({}, { persons: [retired] }), snapshot({}, { persons: [retired] }), context)).toEqual([]);
      expect(diffKycSnapshots(snapshot(), snapshot({}, { persons: [retired] }), context)).toEqual([]);
    });

    it("nombra al representante", () => {
      const rep = { id: "p2", role: "representative", full_name: "Ana Rep", id_type: "cedula", id_enc: null, ownership_pct: null, is_pep: false };
      const changes = diffKycSnapshots(snapshot(), snapshot({}, { persons: [rep] }), context);
      expect(changes).toEqual([{ kind: "added", label: "Representante agregado", detail: "Ana Rep" }]);
    });

    it("detecta qué cambió en una persona que ya estaba", () => {
      const changes = diffKycSnapshots(
        snapshot({}, { persons: [owner] }),
        snapshot({}, { persons: [{ ...owner, ownership_pct: 55, is_pep: true }] }),
        context
      );
      expect(changes).toEqual([
        { kind: "changed", label: "Beneficiario final Juan Dueño: Participación (%)", from: "40", to: "55" },
        { kind: "changed", label: "Beneficiario final Juan Dueño: PEP", from: "No", to: "Sí" }
      ]);
    });

    it("no muestra el documento de una persona", () => {
      const changes = diffKycSnapshots(snapshot({}, { persons: [owner] }), snapshot({}, { persons: [{ ...owner, id_enc: "enc2" }] }), context);
      expect(changes).toEqual([{ kind: "updated", label: "Beneficiario final Juan Dueño: Número del documento" }]);
    });

    it("reconoce a la persona por su id aunque cambie el orden", () => {
      const second = { ...owner, id: "p3", full_name: "Luis" };
      const a = snapshot({}, { persons: [owner, second] });
      const b = snapshot({}, { persons: [second, owner] });
      expect(diffKycSnapshots(a, b, context)).toEqual([]);
    });
  });

  describe("primera versión", () => {
    it("se compara contra una ficha vacía", () => {
      const changes = diffKycSnapshots(null, snapshot({ occupation: "Chef" }), context, "profile_saved");
      expect(changes).toContainEqual({ kind: "changed", label: "Profesión u ocupación", from: "vacío", to: "Chef" });
    });

    it("la copia inicial es el punto de partida, no un cambio", () => {
      expect(diffKycSnapshots(null, snapshot({ occupation: "Chef" }), context, "initial")).toEqual([]);
    });
  });
});

describe("buildKycHistory", () => {
  const rows = [
    { version: 3, event: "person_added", changed_at: "2026-12-16T15:00:00Z", changed_by_name: "Marta", snapshot: snapshot({}, { persons: [owner] }) },
    { version: 2, event: "profile_saved", changed_at: "2026-12-15T15:00:00Z", changed_by_name: null, snapshot: snapshot({ occupation: "Empresario" }) },
    { version: 1, event: "initial", changed_at: "2026-12-14T15:00:00Z", changed_by_name: "Saúl", snapshot: snapshot() }
  ];

  it("compara cada versión con la anterior", () => {
    const history = buildKycHistory(rows, context, 10);
    expect(history.map((entry) => entry.version)).toEqual([3, 2, 1]);
    // La versión 3 vuelve a la ocupación original y agrega al beneficiario final.
    expect(history[0]?.changes).toEqual([
      { kind: "changed", label: "Profesión u ocupación", from: "Empresario", to: "Comerciante" },
      { kind: "added", label: "Beneficiario final agregado", detail: "Juan Dueño · 40 %" }
    ]);
    expect(history[1]?.changes).toEqual([{ kind: "changed", label: "Profesión u ocupación", from: "Comerciante", to: "Empresario" }]);
    expect(history[2]?.changes).toEqual([]);
  });

  it("muestra los textos del motivo y el autor", () => {
    const history = buildKycHistory(rows, context, 10);
    expect(history[0]).toMatchObject({ eventLabel: "Persona agregada", changedByName: "Marta" });
    expect(history[1]?.changedByName).toBeNull();
    expect(history[2]?.eventLabel).toBe("Estado al activar el historial");
  });

  it("limita lo que muestra pero compara la última con la que sigue", () => {
    const history = buildKycHistory(rows, context, 2);
    expect(history).toHaveLength(2);
    expect(history[1]?.changes).toEqual([{ kind: "changed", label: "Profesión u ocupación", from: "Comerciante", to: "Empresario" }]);
  });

  it("no falla con una copia ilegible ni con un motivo desconocido", () => {
    const history = buildKycHistory([{ version: 1, event: "otro", changed_at: "2026-12-14T15:00:00Z", changed_by_name: null, snapshot: "x" }], context, 10);
    expect(history[0]).toMatchObject({ eventLabel: "Cambio en la ficha", changes: [] });
  });

  it("devuelve una lista vacía sin versiones", () => {
    expect(buildKycHistory([], context, 10)).toEqual([]);
  });
});
