"use client";

import { useMemo } from "react";
import { useTripWorkspace } from "@/src/components/workspace/TripWorkspaceProvider";
import { TripTodoPanel } from "@/src/components/TripTodoPanel";
import { tripStartDate } from "@tripplanner/core/todos";

export default function TasksPage(): React.ReactElement | null {
  const ws = useTripWorkspace();
  const plan = ws.plan;
  const tripStart = useMemo(() => (plan ? tripStartDate(plan) : null), [plan]);

  if (!plan) return null;

  if (plan.todos.length === 0) {
    return (
      <section className="card empty-state">
        <span className="eyebrow">Tasks</span>
        <h2>No pre-trip checklist yet</h2>
        <p>Generated trips arrive with a checklist of bookings, documents, and packing. This one has none.</p>
      </section>
    );
  }

  return (
    <TripTodoPanel
      todos={plan.todos}
      currency={plan.currency}
      tripStart={tripStart}
      editable={ws.canEdit}
      onChange={ws.updateTodos}
    />
  );
}
