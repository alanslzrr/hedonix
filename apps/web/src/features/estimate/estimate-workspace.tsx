"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import type { ChatStatus } from "ai";
import { nanoid } from "nanoid";
import type { ReactNode } from "react";
import { useMemo, useReducer, useState } from "react";
import { useForm, useWatch } from "react-hook-form";
import { toast } from "sonner";

import {
  PromptInput,
  PromptInputBody,
  PromptInputFooter,
  type PromptInputMessage,
  PromptInputProvider,
  PromptInputSubmit,
  PromptInputTextarea,
  PromptInputTools,
  usePromptInputController,
} from "@/components/ai-elements/prompt-input";
import { Suggestion, Suggestions } from "@/components/ai-elements/suggestion";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import type { HouseFeatureName, HouseFieldValue, HouseFields } from "@/lib/housing/schema";
import type { ParseResponse } from "@/lib/nlp/types";
import type { ReadinessRouteResponse, ReadinessSuccessResponse } from "@/lib/readiness/types";
import type { PredictionInputSource, PredictionParseMetadata } from "@/server/db/schema";
import type { PredictRouteResponse } from "@/server/predict/types";

import { estimateReducer, initialEstimateState } from "./estimate-state";
import { FieldEditorPanel } from "./field-editor-panel";
import { FIELD_CONFIG_BY_NAME } from "./field-config";
import type { FieldSourceMetadata } from "./field-renderer";
import { housingFormSchema, type HousingFormValues } from "./housing-form-schema";
import { staleParsedFieldNamesToClear } from "./parse-field-application";
import { CONNECTION_ERROR_MESSAGE, postJson } from "./post-json";
import { assessPredictionSignal } from "./prediction-signal";
import type { ReadinessAnswerValues } from "./readiness-assistant-panel";
import { ResultPanel } from "./result-panel";

const PROMPT_SUGGESTIONS = [
  {
    label: "Two-story home in North Ames",
    text: "Two-story house in North Ames, built in 1998, with 1,850 square feet above ground. It has three bedrooms, two full baths and an attached garage for two cars. Overall quality is 6 out of 10 and overall condition 5 out of 10.",
  },
  {
    label: "Newer home in Stone Brook",
    text: "Two-story home in Stone Brook, built in 2006, with 2,400 square feet above ground. It has three bedrooms, two full baths, a half bath, central air and an attached garage for three cars. Overall quality is 9 out of 10 and overall condition 5 out of 10.",
  },
  {
    label: "Old Town home from 1920",
    text: "One-story house in Old Town, built in 1920, with 1,250 square feet above ground. It has two bedrooms, one full bath, an unfinished basement and a detached garage for one car. Overall quality is 5 out of 10 and overall condition 6 out of 10. The lot has 6,000 square feet.",
  },
] as const;

function pruneFields(values: HousingFormValues): HouseFields {
  const fields: HouseFields = {};
  for (const [key, value] of Object.entries(values)) {
    if (value !== null && value !== undefined && value !== "") {
      fields[key as HouseFeatureName] = value as HouseFieldValue;
    }
  }
  return fields;
}

function hasMeaningfulFields(values: Partial<HousingFormValues> | undefined): boolean {
  return Object.values(values ?? {}).some((value) => value !== null && value !== undefined && value !== "");
}

function compactConfidence(confidence: Partial<Record<HouseFeatureName, number>>): Record<string, number> {
  return Object.fromEntries(
    Object.entries(confidence).filter((entry): entry is [string, number] => entry[1] !== undefined),
  );
}

function PromptComposer({
  onSubmit,
  status,
}: {
  onSubmit: (description: string) => Promise<void>;
  status: ChatStatus;
}) {
  const controller = usePromptInputController();

  async function handleSubmit(message: PromptInputMessage) {
    const text = message.text.trim();
    if (!text) {
      return;
    }
    await onSubmit(text);
  }

  return (
    <div className="flex flex-col gap-3">
      <PromptInput clearOnSubmit={false} onSubmit={handleSubmit}>
        <PromptInputBody>
          <PromptInputTextarea
            aria-label="House description"
            placeholder="Describe the house: location, year, area, rooms, quality, garage..."
          />
        </PromptInputBody>
        <PromptInputFooter>
          <PromptInputTools>
            <span className="text-muted-foreground text-xs">Press Enter to extract the fields</span>
          </PromptInputTools>
          <PromptInputSubmit
            aria-label={status === "submitted" ? "Extracting fields" : "Extract fields"}
            disabled={status === "submitted"}
            status={status}
          />
        </PromptInputFooter>
      </PromptInput>
      <Suggestions>
        {PROMPT_SUGGESTIONS.map(({ label, text }) => (
          <Suggestion key={label} suggestion={text} onClick={(value) => controller.textInput.setInput(value)}>
            {label}
          </Suggestion>
        ))}
      </Suggestions>
    </div>
  );
}

function CommandPanel({ children }: { children: ReactNode }) {
  return (
    <section className="flex min-h-0 flex-col gap-5 lg:overflow-y-auto lg:px-2 lg:py-5">
      {children}
    </section>
  );
}

/** Start each estimate with new state, which also empties the description and every input. */
export function EstimateWorkspace() {
  const [estimateNumber, setEstimateNumber] = useState(1);

  return <EstimateEditor key={estimateNumber} onReset={() => setEstimateNumber((current) => current + 1)} />;
}

function EstimateEditor({ onReset }: { onReset: () => void }) {
  const [state, dispatch] = useReducer(estimateReducer, initialEstimateState);
  const [aiFields, setAiFields] = useState<ReadonlySet<HouseFeatureName>>(new Set());
  // Kept here because the dirty state of the form also covers values that the parser has set.
  const [editedFields, setEditedFields] = useState<ReadonlySet<HouseFeatureName>>(new Set());
  const [guessedFields, setGuessedFields] = useState<ReadonlySet<HouseFeatureName>>(new Set());
  const [confidence, setConfidence] = useState<Partial<Record<HouseFeatureName, number>>>({});
  const [parseMetadata, setParseMetadata] = useState<PredictionParseMetadata | undefined>();
  const [inputSource, setInputSource] = useState<PredictionInputSource>("manual");
  const [idempotencyKey, setIdempotencyKey] = useState(() => nanoid());
  const [readiness, setReadiness] = useState<ReadinessSuccessResponse | undefined>();
  const [readinessForPrediction, setReadinessForPrediction] = useState<ReadinessSuccessResponse | undefined>();
  const [readinessAnswers, setReadinessAnswers] = useState<ReadinessAnswerValues>({});
  const [answeredQuestionIds, setAnsweredQuestionIds] = useState<ReadonlySet<string>>(new Set());

  const form = useForm<HousingFormValues>({
    resolver: zodResolver(housingFormSchema),
    mode: "onChange",
    defaultValues: {},
  });
  const watchedValues = useWatch({ control: form.control });

  const prunedFields = useMemo(() => pruneFields(watchedValues), [watchedValues]);
  const filledCount = useMemo(() => Object.keys(prunedFields).length, [prunedFields]);
  const descriptionFieldCount = [...aiFields].filter(
    (name) => !editedFields.has(name) && prunedFields[name] !== undefined,
  ).length;
  const predictionSignal = useMemo(() => assessPredictionSignal(prunedFields), [prunedFields]);
  const canPredict =
    hasMeaningfulFields(watchedValues) &&
    state.status !== "parsing" &&
    state.status !== "assessing" &&
    state.status !== "applying_answers" &&
    state.status !== "predicting";

  function clearReadinessState() {
    setReadiness(undefined);
    setReadinessForPrediction(undefined);
    setReadinessAnswers({});
    setAnsweredQuestionIds(new Set());
  }

  function patchParsedFields(fields: Partial<Record<HouseFeatureName, HouseFieldValue>>) {
    for (const fieldName of staleParsedFieldNamesToClear({
      previousAiFields: aiFields,
      previousGuessedFields: guessedFields,
      nextFields: fields,
      editedFields,
    })) {
      form.setValue(fieldName, undefined, {
        shouldDirty: false,
        shouldTouch: false,
        shouldValidate: true,
      });
      form.clearErrors(fieldName);
    }

    const replaced = new Set<HouseFeatureName>();
    for (const [name, value] of Object.entries(fields) as [HouseFeatureName, HouseFieldValue][]) {
      const currentValue = form.getValues(name);
      const isEmpty = currentValue === null || currentValue === undefined || currentValue === "";
      if (!editedFields.has(name) || isEmpty) {
        replaced.add(name);
        form.setValue(name, value, {
          shouldDirty: false,
          shouldTouch: false,
          shouldValidate: true,
        });
      }
    }
    setEditedFields((current) => new Set([...current].filter((name) => !replaced.has(name))));
  }

  function sourceOf(name: HouseFeatureName): FieldSourceMetadata {
    return {
      aiFilled: aiFields.has(name),
      guessed: guessedFields.has(name),
      edited: editedFields.has(name),
      confidence: confidence[name],
    };
  }

  async function handleParse(description: string) {
    dispatch({ type: "parse_start" });
    setIdempotencyKey(nanoid());
    clearReadinessState();

    const payload = await postJson<ParseResponse>("/api/parse", { description });

    if (!payload) {
      dispatch({ type: "parse_error", error: { code: "parse_failed", message: CONNECTION_ERROR_MESSAGE } });
      return;
    }

    if (payload.ok) {
      patchParsedFields(payload.parsed_fields);
      const parsedNames = Object.keys(payload.parsed_fields) as HouseFeatureName[];
      setAiFields(new Set(parsedNames));
      setGuessedFields(new Set(payload.guessed_fields));
      setConfidence(payload.field_confidence);
      setParseMetadata({
        parse_request_id: payload.request_id,
        model: payload.model,
        guessed_fields: payload.guessed_fields,
        missing_fields: payload.missing_fields,
        field_confidence: compactConfidence(payload.field_confidence),
        clarification_questions: payload.clarification_questions,
      });
      setInputSource("nlp");
      dispatch({
        type: "parse_success",
        extractedCount: parsedNames.length,
        missingCount: payload.missing_fields.length,
      });
      return;
    }

    patchParsedFields(payload.partial_fields);
    dispatch({ type: "parse_error", error: payload.error });
  }

  function handleManualEdit(name: HouseFeatureName) {
    setEditedFields((current) => new Set([...current, name]));
    setIdempotencyKey(nanoid());
    clearReadinessState();
    if (aiFields.size > 0) {
      setInputSource("mixed");
    } else {
      setInputSource("manual");
    }
    dispatch({ type: "edit" });
  }

  function parseMetadataWithReadiness(readinessOverride?: ReadinessSuccessResponse): PredictionParseMetadata | undefined {
    const activeReadiness = readinessOverride ?? readinessForPrediction ?? readiness;
    if (!activeReadiness) {
      return parseMetadata;
    }

    return {
      ...(parseMetadata ?? {}),
      readiness: {
        score: activeReadiness.readiness_score,
        level: activeReadiness.level,
        missing_signal_groups: activeReadiness.missing_signal_groups,
        answered_question_ids: [...answeredQuestionIds],
      },
    };
  }

  async function submitPrediction(readinessOverride?: ReadinessSuccessResponse) {
    await form.handleSubmit(async (values) => {
      dispatch({ type: "predict_start" });
      const payload = await postJson<PredictRouteResponse>("/api/predict", {
        fields: pruneFields(values),
        input_source: inputSource,
        parse_metadata: parseMetadataWithReadiness(readinessOverride),
        idempotency_key: idempotencyKey,
      });

      if (!payload) {
        dispatch({ type: "predict_error", error: { code: "api_unavailable", message: CONNECTION_ERROR_MESSAGE } });
        return;
      }

      if (payload.ok) {
        dispatch({ type: "predict_success", result: payload });
        if (payload.warning) {
          toast.warning(payload.warning);
        }
        return;
      }

      dispatch({ type: "predict_error", error: payload.error });
    })();
  }

  async function requestReadiness() {
    dispatch({ type: "assess_start" });
    const payload = await postJson<ReadinessRouteResponse>("/api/estimate/readiness", {
      fields: prunedFields,
      input_source: inputSource,
      parse_metadata: parseMetadata,
    });

    if (!payload) {
      dispatch({ type: "readiness_error", error: { code: "readiness_failed", message: CONNECTION_ERROR_MESSAGE } });
      return;
    }

    if (!payload.ok) {
      dispatch({ type: "readiness_error", error: payload.error });
      return;
    }

    setReadiness(payload);
    setReadinessForPrediction(payload);
    setReadinessAnswers({});
    setAnsweredQuestionIds(new Set());

    if (payload.level === "strong" || payload.questions.length === 0) {
      await submitPrediction(payload);
      return;
    }

    dispatch({ type: "readiness_needs_more_signal" });
  }

  async function handlePredictIntent() {
    if (predictionSignal.ready) {
      await submitPrediction();
      return;
    }

    await requestReadiness();
  }

  function coerceReadinessAnswer(fieldName: HouseFeatureName, rawValue: HouseFieldValue | undefined): HouseFieldValue | undefined {
    if (rawValue === undefined || rawValue === "") {
      return undefined;
    }

    const config = FIELD_CONFIG_BY_NAME.get(fieldName);
    if (config?.kind !== "number") {
      return rawValue;
    }

    const normalized = String(rawValue).replace(/,/g, "");
    const parsed = config.valueType === "integer"
      ? Number.parseInt(normalized, 10)
      : Number.parseFloat(normalized);

    return Number.isFinite(parsed) ? parsed : undefined;
  }

  /** An answer changes the values of a description, but a form without description stays a form. */
  function markEdited() {
    setInputSource((current) => (current === "manual" ? "manual" : "mixed"));
  }

  function handleReadinessAnswerChange(fieldName: HouseFeatureName, value: HouseFieldValue | undefined) {
    const coerced = coerceReadinessAnswer(fieldName, value);

    setReadinessAnswers((current) => {
      const next = { ...current };
      if (coerced === undefined) {
        delete next[fieldName];
      } else {
        next[fieldName] = coerced;
      }
      return next;
    });

    form.setValue(fieldName, coerced, {
      shouldDirty: true,
      shouldTouch: true,
      shouldValidate: true,
    });
    setEditedFields((current) => new Set([...current, fieldName]));
    setAnsweredQuestionIds((current) => {
      const next = new Set(current);
      for (const question of readiness?.questions ?? []) {
        if (question.target_fields.includes(fieldName)) {
          if (coerced === undefined) {
            next.delete(question.id);
          } else {
            next.add(question.id);
          }
        }
      }
      return next;
    });
    setAiFields((current) => new Set([...current].filter((name) => name !== fieldName)));
    setGuessedFields((current) => new Set([...current].filter((name) => name !== fieldName)));
    markEdited();
    setIdempotencyKey(nanoid());
  }

  function handleReadinessQuickAnswer(
    question: { target_fields: HouseFeatureName[] },
    value: string,
  ) {
    const [fieldName] = question.target_fields;
    if (!fieldName) {
      return;
    }
    handleReadinessAnswerChange(fieldName, value);
  }

  function handleApplyReadinessAnswers() {
    if (!readiness) {
      return;
    }

    dispatch({ type: "apply_readiness_answers" });
    const answeredFields = new Set(Object.keys(readinessAnswers) as HouseFeatureName[]);
    if (answeredFields.size === 0) {
      dispatch({ type: "readiness_answers_applied" });
      return;
    }

    for (const fieldName of answeredFields) {
      form.setValue(fieldName, readinessAnswers[fieldName], {
        shouldDirty: true,
        shouldTouch: true,
        shouldValidate: true,
      });
    }

    const answeredIds = readiness.questions
      .filter((question) => question.target_fields.some((fieldName) => answeredFields.has(fieldName)))
      .map((question) => question.id);

    setAnsweredQuestionIds(new Set(answeredIds));
    setReadinessForPrediction(readiness);
    setAiFields((current) => new Set([...current].filter((fieldName) => !answeredFields.has(fieldName))));
    setGuessedFields((current) => new Set([...current].filter((fieldName) => !answeredFields.has(fieldName))));
    markEdited();
    setIdempotencyKey(nanoid());
    setReadiness(undefined);
    setReadinessAnswers({});
    dispatch({ type: "readiness_answers_applied" });
  }

  return (
    <main className="mx-auto grid w-full max-w-[112rem] grid-cols-1 gap-5 px-4 py-5 lg:h-[calc(100svh-3.75rem)] lg:grid-cols-[minmax(0,1fr)_minmax(360px,500px)] lg:gap-2 lg:overflow-hidden lg:px-2 lg:py-0">
      <CommandPanel>
        <Card size="sm" className="shrink-0">
          <CardHeader>
            <CardTitle>New estimate</CardTitle>
            <CardDescription>Describe a house, review the fields, then estimate its sale price.</CardDescription>
          </CardHeader>
          <CardContent>
            <PromptInputProvider>
              <PromptComposer
                status={state.status === "parsing" ? "submitted" : state.status === "parse_error" ? "error" : "ready"}
                onSubmit={handleParse}
              />
            </PromptInputProvider>
          </CardContent>
        </Card>
        <ResultPanel
          state={state}
          filledCount={filledCount}
          descriptionFieldCount={descriptionFieldCount}
          predictionSignal={predictionSignal}
          readiness={readiness}
          readinessAnswers={readinessAnswers}
          onReadinessAnswerChange={handleReadinessAnswerChange}
          onReadinessQuickAnswer={handleReadinessQuickAnswer}
          onApplyReadinessAnswers={handleApplyReadinessAnswers}
          onPredictSparse={() => void submitPrediction(readiness)}
          canPredict={canPredict}
          onPredict={() => void handlePredictIntent()}
          onReset={onReset}
        />
      </CommandPanel>
      <FieldEditorPanel
        form={form}
        aiFields={aiFields}
        guessedFields={guessedFields}
        sourceOf={sourceOf}
        onManualEdit={handleManualEdit}
      />
    </main>
  );
}
