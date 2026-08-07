"use client";

import * as React from "react";
import { Controller, useFormContext, type FieldPath, type FieldValues } from "react-hook-form";
import { cn } from "../lib/utils";
import { Label } from "./label";

interface FormFieldProps<
  TFieldValues extends FieldValues,
  TName extends FieldPath<TFieldValues>
> {
  name: TName;
  control?: unknown;
  render: (field: { value: TFieldValues[TName]; onChange: (value: TFieldValues[TName]) => void; onBlur: () => void; name: TName }) => React.ReactNode;
}

/** Abstracción mínima sobre Controller de react-hook-form (sin dependencia de slot). */
function FormField<
  TFieldValues extends FieldValues,
  TName extends FieldPath<TFieldValues>
>({ name, control, render }: FormFieldProps<TFieldValues, TName>) {
  return (
    <Controller
      name={name}
      control={control as never}
      render={({ field }) =>
        render({
          value: field.value as TFieldValues[TName],
          onChange: (v) => field.onChange(v),
          onBlur: () => field.onBlur(),
          name: field.name as TName
        }) as React.ReactElement
      }
    />
  );
}

interface FormFieldLayoutProps {
  name: string;
  label?: string;
  description?: string;
  required?: boolean;
  className?: string;
  children: React.ReactNode;
}

/** Layout label + input + mensaje de error, integrado con useFormContext. */
function FormFieldLayout({ name, label, description, required, className, children }: FormFieldLayoutProps) {
  const { formState } = useFormContext();
  const error = formState.errors[name];
  return (
    <div className={cn("grid gap-2", className)}>
      {label ? (
        <Label htmlFor={name}>
          {label}
          {required ? <span className="text-destructive"> *</span> : null}
        </Label>
      ) : null}
      {children}
      {description ? <p className="text-xs text-muted-foreground">{description}</p> : null}
      {error ? <p className="text-xs font-medium text-destructive">{String(error.message)}</p> : null}
    </div>
  );
}

export { FormField, FormFieldLayout };
