"use client";

import { useTripWorkspace } from "@/src/components/workspace/TripWorkspaceProvider";
import { useAuth } from "@/src/components/auth/AuthProvider";
import { CollaborationPanel } from "@/src/components/CollaborationPanel";
import { TripMembersPanel } from "@/src/components/TripMembersPanel";
import { CalendarSyncPanel } from "@/src/components/CalendarSyncPanel";
import { GmailAutofillPanel } from "@/src/components/GmailAutofillPanel";

export default function ManagementPage(): React.ReactElement | null {
  const ws = useTripWorkspace();
  const { auth } = useAuth();
  const plan = ws.plan;

  if (!plan) return null;

  if (!ws.canManage) {
    return (
      <section className="card empty-state">
        <span className="eyebrow">Management</span>
        <h2>You don’t manage this trip</h2>
        <p>Only the owner and editors can change roles, run group polls, and manage sharing. Ask the owner to upgrade your role.</p>
      </section>
    );
  }

  return (
    <div className="management-layout">
      {ws.source === "server" && !ws.readOnly && (
        <section className="card">
          <div className="section-heading"><div><span className="eyebrow">Sharing</span><h3>Trip visibility</h3></div></div>
          <p className="cal-hint">Public trips appear in the social feed and on your profile. Private trips stay visible to members only.</p>
          <div className="visibility-toggle">
            <button type="button" className={ws.visibility === "public" ? "active" : ""} onClick={() => void ws.updateVisibility("public")}>🌍 Public</button>
            <button type="button" className={ws.visibility === "private" ? "active" : ""} onClick={() => void ws.updateVisibility("private")}>🔒 Private</button>
          </div>
        </section>
      )}
      <TripMembersPanel members={plan.members} />
      <CollaborationPanel
        user={auth.user}
        plan={plan}
        onLoadPlan={(loaded) => void ws.applyPlan(loaded)}
        onComparePlan={(shared, label) => ws.setComparison(shared, label, "collaborator")}
      />
      <CalendarSyncPanel plan={plan} user={auth.user} />
      <GmailAutofillPanel plan={plan} user={auth.user} onApply={(updated) => void ws.applyPlan(updated)} />
    </div>
  );
}
