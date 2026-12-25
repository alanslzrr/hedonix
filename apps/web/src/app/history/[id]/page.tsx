import Link from "next/link";
import type { Route } from "next";
import { notFound, redirect } from "next/navigation";
import { z } from "zod";

import { auth } from "@/auth";
import { AppShell } from "@/components/app-shell";
import { InfoTooltip } from "@/components/info-tooltip";
import { LocalDateTime } from "@/components/local-date-time";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Separator } from "@/components/ui/separator";
import { FIELD_GROUPS } from "@/features/estimate/groups";
import { describeInputCoverage, describeInputSource, formatUsd } from "@/lib/format";
import { getHouseFeatureCopy, getModelFeatureCopy, humanizeExplanationText } from "@/lib/housing/feature-copy";
import { getPredictionForUser } from "@/server/predictions/repository";

type PredictionDetailPageProps = {
  params: Promise<{ id: string }>;
};

export default async function PredictionDetailPage({ params }: PredictionDetailPageProps) {
  const session = await auth();
  if (!session?.user) {
    redirect("/login" as Route);
  }

  const { id } = await params;
  const row = z.uuid().safeParse(id).success ? await getPredictionForUser(id, session.user.id) : null;
  if (!row) {
    notFound();
  }
  const readiness = row.parseMetadataJsonb?.readiness;
  const submittedFields = FIELD_GROUPS.flatMap((group) => group.fields)
    .map((name) => [name, row.inputJsonb[name]] as const)
    .filter(([, value]) => value !== null && value !== undefined);
  const topFeatureNames = row.shapJsonb.map((feature) => feature.feature);

  return (
    <AppShell userName={session.user.name || session.user.email}>
      <main className="mx-auto grid max-w-7xl grid-cols-1 gap-5 px-4 py-5 lg:grid-cols-[420px_minmax(0,1fr)]">
        <Card>
          <CardHeader>
            <CardTitle>{formatUsd(row.predictedPriceUsdCents / 100)}</CardTitle>
            <CardDescription><LocalDateTime value={row.createdAt.toISOString()} /></CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-4">
            <div className="flex flex-wrap gap-2">
              <Badge variant="secondary">{describeInputSource(row.inputSource)}</Badge>
              <Badge variant="outline">{row.modelVersion}</Badge>
              {readiness ? (
                <Badge variant={readiness.level === "strong" ? "default" : "outline"}>
                  Detail level {readiness.score}/100
                </Badge>
              ) : null}
            </div>
            <p className="text-muted-foreground text-sm">
              {humanizeExplanationText(row.resultJsonb.explanation.natural_language, topFeatureNames)}
            </p>
            {row.resultJsonb.input ? (
              <p className="text-muted-foreground text-sm">{describeInputCoverage(row.resultJsonb.input)}</p>
            ) : null}
            <Separator />
            <div className="flex flex-col gap-3">
              <p className="font-medium text-sm">Features that moved the estimate most</p>
              {row.shapJsonb.map((feature) => {
                const copy = getModelFeatureCopy(feature.feature);

                return (
                  <div key={feature.feature} className="flex items-center justify-between gap-3 text-sm">
                    <span className="flex min-w-0 items-center gap-1.5">
                      <span className="truncate">{copy.label}</span>
                      <InfoTooltip label={`What is ${copy.label}?`}>{copy.description}</InfoTooltip>
                    </span>
                    <span className="shrink-0 font-mono">{formatUsd(feature.contribution_usd)}</span>
                  </div>
                );
              })}
            </div>
            <Button variant="outline" asChild>
              <Link href={"/history" as Route}>Back to history</Link>
            </Button>
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Submitted fields</CardTitle>
            <CardDescription>
              Values confirmed before the estimate, with the codes of the Ames dataset.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <dl className="grid grid-cols-1 gap-x-8 sm:grid-cols-2">
              {submittedFields.map(([name, value]) => (
                <div key={name} className="flex items-baseline justify-between gap-3 border-b py-2 text-sm">
                  <dt className="text-muted-foreground">{getHouseFeatureCopy(name).label}</dt>
                  <dd className="text-right font-mono">{String(value)}</dd>
                </div>
              ))}
            </dl>
          </CardContent>
        </Card>
      </main>
    </AppShell>
  );
}
