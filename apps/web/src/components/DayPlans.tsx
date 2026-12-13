import type { DayPlan } from "@bauplaner/core";
import { Card, Text, Title } from "@mantine/core";
import { Link } from "@tanstack/react-router";
import { useDocumentLink } from "../documentLink.ts";

/** Neue und geänderte Pläne eines Tages. */
export function DayPlans({ plans }: { plans: DayPlan[] }) {
  const documentLink = useDocumentLink();
  if (plans.length === 0) return null;
  return (
    <>
      <Title order={4}>Pläne</Title>
      {plans.map((plan) => (
        <Card
          key={`${plan.dokumentId}-${plan.nummer}`}
          withBorder
          renderRoot={(props) => <Link {...props} {...documentLink(plan.dokumentId)} />}
        >
          <Text fw={500} style={{ overflowWrap: "anywhere" }}>
            {plan.titel} · Fassung {plan.nummer}
          </Text>
          {plan.aenderung && (
            <Text size="sm" c="dimmed">
              {plan.aenderung}
            </Text>
          )}
        </Card>
      ))}
    </>
  );
}
