"use client";

import { CircleHelp } from "lucide-react";
import { cn } from "../lib/utils";
import { Tooltip, TooltipContent, TooltipTrigger } from "./tooltip";

interface HelpTooltipProps {
  text: string;
  href?: string;
  linkLabel?: string;
  className?: string;
}

function HelpTooltip({ text, href, linkLabel = "Consultar referencia", className }: HelpTooltipProps) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <button
          type="button"
          aria-label={`Ayuda: ${text}`}
          className={cn(
            "inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
            className
          )}
        >
          <CircleHelp aria-hidden="true" className="h-3.5 w-3.5" />
        </button>
      </TooltipTrigger>
      <TooltipContent side="top" align="start" className="max-w-xs space-y-1.5 leading-relaxed">
        <p>{text}</p>
        {href ? (
          <a
            href={href}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex font-medium text-primary-foreground underline underline-offset-2 hover:opacity-80"
          >
            {linkLabel}
          </a>
        ) : null}
      </TooltipContent>
    </Tooltip>
  );
}

export { HelpTooltip };
