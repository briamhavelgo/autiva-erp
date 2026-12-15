export type CloseRequirementStatus = "satisfied" | "blocking" | "informational";

export interface AccountingCloseRequirement {
  id: string;
  label: string;
  status: CloseRequirementStatus;
  message: string;
  period_id?: string;
  detail?: { type: "period" | "account" | "event"; id: string; label?: string };
}

export interface AccountingPeriodClosePreview {
  period_id: string;
  period_name: string;
  starts_on: string;
  ends_on: string;
  can_close: boolean;
  requirements: AccountingCloseRequirement[];
}

export interface AccountingPeriodClosePreviewResult {
  success?: string;
  error?: string;
  preview?: AccountingPeriodClosePreview;
}
