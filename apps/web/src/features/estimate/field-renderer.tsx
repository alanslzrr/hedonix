"use client";

import type { FieldError as HookFormFieldError, UseFormReturn } from "react-hook-form";
import { Controller } from "react-hook-form";

import { InfoTooltip } from "@/components/info-tooltip";
import { Badge } from "@/components/ui/badge";
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { HouseFeatureName } from "@/lib/housing/schema";

import type { EstimateFieldConfig } from "./field-config";
import type { HousingFormValues } from "./housing-form-schema";

const EMPTY_VALUE = "__empty__";

export type FieldSourceMetadata = {
  aiFilled: boolean;
  guessed: boolean;
  edited: boolean;
  confidence?: number;
};

type FieldRendererProps = {
  field: EstimateFieldConfig;
  form: UseFormReturn<HousingFormValues>;
  source?: FieldSourceMetadata;
  onManualEdit: (name: HouseFeatureName) => void;
};

function errorFor(
  errors: UseFormReturn<HousingFormValues>["formState"]["errors"],
  name: HouseFeatureName,
): HookFormFieldError | undefined {
  return errors[name] as HookFormFieldError | undefined;
}

type FieldSourceState = "from_description" | "edited" | "none";

/** The value counts as taken from the description until the user changes or empties it. */
function sourceState(
  form: UseFormReturn<HousingFormValues>,
  name: HouseFeatureName,
  source?: FieldSourceMetadata,
): FieldSourceState {
  if (!source?.aiFilled && !source?.guessed) {
    return "none";
  }
  const value = form.getValues(name);
  if (value === undefined || value === null || value === "") {
    return "none";
  }
  return source.edited ? "edited" : "from_description";
}

function coerceNumberInput(value: unknown, integer: boolean): number | undefined {
  if (value === "" || value === null || value === undefined) {
    return undefined;
  }

  const parsed = integer ? Number.parseInt(String(value), 10) : Number(value);
  return Number.isFinite(parsed) ? parsed : undefined;
}

function SelectField({ field, form, source, onManualEdit }: FieldRendererProps) {
  const error = errorFor(form.formState.errors, field.name);
  const state = sourceState(form, field.name, source);

  return (
    <Field data-invalid={Boolean(error)}>
      <FieldLabel htmlFor={field.name}>
        <span>{field.label}</span>
        {field.description ? <InfoTooltip label={`What is ${field.label}?`}>{field.description}</InfoTooltip> : null}
        <FieldBadges source={source} state={state} />
      </FieldLabel>
      <Controller
        control={form.control}
        name={field.name}
        render={({ field: controllerField }) => (
          <Select
            value={controllerField.value === undefined || controllerField.value === null ? EMPTY_VALUE : String(controllerField.value)}
            onValueChange={(value) => {
              controllerField.onChange(value === EMPTY_VALUE ? undefined : value);
              onManualEdit(field.name);
            }}
          >
            <SelectTrigger id={field.name} className="w-full" aria-invalid={Boolean(error)}>
              <SelectValue placeholder="Not specified" />
            </SelectTrigger>
            <SelectContent>
              <SelectGroup>
                <SelectItem value={EMPTY_VALUE}>Not specified</SelectItem>
                {(field.options ?? []).map((option) => (
                  <SelectItem key={option} value={option}>
                    {option}
                  </SelectItem>
                ))}
              </SelectGroup>
            </SelectContent>
          </Select>
        )}
      />
      <FieldMeta source={state === "from_description" ? source : undefined} />
      <FieldError>{error?.message}</FieldError>
    </Field>
  );
}

function InputField({ field, form, source, onManualEdit }: FieldRendererProps) {
  const error = errorFor(form.formState.errors, field.name);
  const state = sourceState(form, field.name, source);
  const isInteger = field.valueType === "integer";
  const isNumber = field.kind === "number";

  return (
    <Field data-invalid={Boolean(error)}>
      <FieldLabel htmlFor={field.name}>
        <span>{field.label}</span>
        {field.description ? <InfoTooltip label={`What is ${field.label}?`}>{field.description}</InfoTooltip> : null}
        <FieldBadges source={source} state={state} />
      </FieldLabel>
      <Input
        id={field.name}
        type={isNumber ? "number" : "text"}
        min={field.min}
        max={field.max}
        step={isInteger ? 1 : "any"}
        aria-invalid={Boolean(error)}
        {...form.register(field.name, {
          setValueAs: (value) => (isNumber ? coerceNumberInput(value, isInteger) : value || undefined),
          onChange: () => onManualEdit(field.name),
        })}
      />
      <FieldMeta source={state === "from_description" ? source : undefined} />
      <FieldError>{error?.message}</FieldError>
    </Field>
  );
}

function FieldBadges({ source, state }: { source?: FieldSourceMetadata; state: FieldSourceState }) {
  if (state === "edited") {
    return <Badge variant="outline">Edited</Badge>;
  }
  if (state === "none") {
    return null;
  }

  return (
    <span className="flex items-center gap-1">
      <Badge variant="secondary">Extracted</Badge>
      {source?.guessed ? <Badge variant="outline">Check this value</Badge> : null}
    </span>
  );
}

function FieldMeta({ source }: { source?: FieldSourceMetadata }) {
  const details = [
    source?.confidence !== undefined ? `${Math.round(source.confidence * 100)}% confidence` : undefined,
  ].filter(Boolean);

  if (details.length === 0) {
    return null;
  }

  return <FieldDescription>{details.join(" · ")}</FieldDescription>;
}

export function FieldRenderer(props: FieldRendererProps) {
  if (props.field.kind === "select") {
    return <SelectField {...props} />;
  }
  return <InputField {...props} />;
}
