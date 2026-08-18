"use client";

import { HelpTooltip, Label } from "@autiva/ui/components";
import type { ReactNode } from "react";

interface HelpLabelProps {
  children: ReactNode;
  help: string;
  href?: string;
  linkLabel?: string;
  htmlFor?: string;
}

export function HelpLabel({ children, help, href, linkLabel, htmlFor }: HelpLabelProps) {
  const hasRequiredMarker = typeof children === "string" && children.endsWith(" *");
  const label = hasRequiredMarker ? children.slice(0, -2) : children;

  return (
    <div className="flex items-center gap-1">
      <Label htmlFor={htmlFor}>
        {label}
        {hasRequiredMarker ? <span className="text-destructive"> *</span> : null}
      </Label>
      <HelpTooltip text={help} href={href} linkLabel={linkLabel} />
    </div>
  );
}
