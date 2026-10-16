import { Check, X } from "lucide-react";
import type { PasswordChecks } from "@/lib/password-rules";

const ITEMS: { key: keyof PasswordChecks; label: string }[] = [
  { key: "minLength", label: "Mínimo 8 caracteres" },
  { key: "hasNumber", label: "Al menos un número (0-9)" },
  { key: "hasSpecial", label: "Al menos un símbolo especial (@$!%*?&)" },
  { key: "matches", label: "Las contraseñas coinciden" }
];

export function PasswordChecklist({ checks }: { checks: PasswordChecks }) {
  return (
    <div className="space-y-2 rounded-lg border bg-muted/40 p-3 text-xs">
      <p className="font-medium text-foreground">Requisitos de seguridad:</p>
      <div className="space-y-1.5 text-muted-foreground">
        {ITEMS.map(({ key, label }) => (
          <div key={key} className="flex items-center gap-2">
            {checks[key] ? (
              <Check className="h-3.5 w-3.5 text-emerald-500" />
            ) : (
              <X className="h-3.5 w-3.5 text-muted-foreground/60" />
            )}
            <span className={checks[key] ? "font-medium text-foreground" : ""}>{label}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
