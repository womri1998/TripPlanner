"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { CollaborativeTrip, MemberRole, Poll, PreferenceSet, PublicUser } from "../collaboration/schemas";
import { TripPlan } from "@tripplanner/core/schemas";

type TripSummary = {
  id: string;
  title: string;
  destination: string;
  role: MemberRole;
  memberCount: number;
  openPollCount: number;
  updatedAt: string;
};

const jsonRequest = async <T,>(url: string, method = "GET", body?: unknown): Promise<T> => {
  const response = await fetch(url, {
    method,
    headers: body ? { "Content-Type": "application/json" } : undefined,
    body: body ? JSON.stringify(body) : undefined
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error ?? "Request failed.");
  return data as T;
};

const csv = (value: string): string[] => value.split(",").map((item) => item.trim()).filter(Boolean);

export function CollaborationPanel({
  user,
  plan,
  onLoadPlan,
  onComparePlan
}: {
  user: PublicUser | null;
  plan: TripPlan | null;
  onLoadPlan: (plan: TripPlan) => void;
  onComparePlan?: (plan: TripPlan, label: string) => void;
}): React.ReactElement {
  const [trips, setTrips] = useState<TripSummary[]>([]);
  const [active, setActive] = useState<CollaborativeTrip | null>(null);
  const [inviteCode, setInviteCode] = useState("");
  const [pollQuestion, setPollQuestion] = useState("");
  const [pollOptions, setPollOptions] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const refreshTrips = useCallback(async (): Promise<void> => {
    if (!user) {
      setTrips([]);
      setActive(null);
      return;
    }
    setTrips(await jsonRequest<TripSummary[]>("/api/collaboration/trips"));
  }, [user]);

  useEffect(() => {
    void refreshTrips();
  }, [refreshTrips]);

  const myMembership = useMemo(() => active?.members.find((member) => member.userId === user?.id), [active, user]);
  const canEdit = myMembership?.role === "owner" || myMembership?.role === "editor";
  const canManage = myMembership?.role === "owner";
  const canVote = myMembership && myMembership.role !== "viewer";

  const openTrip = async (tripId: string): Promise<void> => {
    setBusy(true);
    try {
      const trip = await jsonRequest<CollaborativeTrip>(`/api/collaboration/trips/${tripId}`);
      setActive(trip);
      if (trip.plan) onLoadPlan(trip.plan);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : String(error));
    } finally {
      setBusy(false);
    }
  };

  const compareTrip = async (tripId: string, title: string): Promise<void> => {
    if (!onComparePlan) return;
    setBusy(true);
    setMessage(null);
    try {
      const trip = await jsonRequest<CollaborativeTrip>(`/api/collaboration/trips/${tripId}`);
      if (trip.plan) {
        onComparePlan(trip.plan, title);
        setMessage(`Overlaying “${title}” for comparison.`);
      } else {
        setMessage("That trip has no generated itinerary to compare yet.");
      }
    } catch (error) {
      setMessage(error instanceof Error ? error.message : String(error));
    } finally {
      setBusy(false);
    }
  };

  const saveTrip = async (): Promise<void> => {
    if (!plan) return;
    setBusy(true);
    setMessage(null);
    try {
      const trip = active
        ? await jsonRequest<CollaborativeTrip>(`/api/collaboration/trips/${active.id}`, "PATCH", { plan, title: plan.title, destination: plan.destination })
        : await jsonRequest<CollaborativeTrip>("/api/collaboration/trips", "POST", { plan });
      setActive(trip);
      await refreshTrips();
      setMessage(active ? "Shared trip updated." : "Shared trip created.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : String(error));
    } finally {
      setBusy(false);
    }
  };

  const joinTrip = async (): Promise<void> => {
    setBusy(true);
    setMessage(null);
    try {
      const trip = await jsonRequest<CollaborativeTrip>("/api/collaboration/trips/join", "POST", { inviteCode });
      setActive(trip);
      setInviteCode("");
      await refreshTrips();
      if (trip.plan) onLoadPlan(trip.plan);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : String(error));
    } finally {
      setBusy(false);
    }
  };

  const updateRole = async (memberId: string, role: MemberRole): Promise<void> => {
    if (!active) return;
    setActive(await jsonRequest<CollaborativeTrip>(`/api/collaboration/trips/${active.id}/members/${memberId}`, "PATCH", { role }));
  };

  const updatePreferences = async (preferences: PreferenceSet): Promise<void> => {
    if (!active) return;
    await jsonRequest(`/api/collaboration/trips/${active.id}/preferences`, "PATCH", preferences);
    await openTrip(active.id);
    setMessage("Your trip-specific preferences were saved.");
  };

  const createPoll = async (): Promise<void> => {
    if (!active) return;
    setBusy(true);
    try {
      await jsonRequest<Poll>(`/api/collaboration/trips/${active.id}/polls`, "POST", {
        question: pollQuestion,
        kind: "custom",
        multipleChoice: false,
        options: csv(pollOptions)
      });
      setPollQuestion("");
      setPollOptions("");
      await openTrip(active.id);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : String(error));
    } finally {
      setBusy(false);
    }
  };

  const generateForGroup = async (): Promise<void> => {
    if (!active) return;
    setBusy(true);
    setMessage(null);
    try {
      const trip = await jsonRequest<CollaborativeTrip>(`/api/collaboration/trips/${active.id}/generate`, "POST");
      setActive(trip);
      if (trip.plan) onLoadPlan(trip.plan);
      setMessage("The itinerary was rebuilt using every member’s trip-specific preferences.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : String(error));
    } finally {
      setBusy(false);
    }
  };

  const vote = async (poll: Poll, optionId: string): Promise<void> => {
    if (!active) return;
    await jsonRequest(`/api/collaboration/trips/${active.id}/polls/${poll.id}/vote`, "POST", { optionIds: [optionId] });
    await openTrip(active.id);
  };

  if (!user) {
    return <section className="card collaboration-card"><span className="eyebrow">Travel together</span><h3>Shared planning</h3><p>Sign in to save this trip, invite travelers, compare individual budgets and preferences, assign permissions, and vote on decisions.</p></section>;
  }

  return (
    <section className="card collaboration-card">
      <div className="section-heading">
        <div><span className="eyebrow">Travel together</span><h3>{active ? active.title : "Shared trips"}</h3></div>
        {active && <button type="button" className="text-button" onClick={() => setActive(null)}>All trips</button>}
      </div>
      {message && <div className="account-message">{message}</div>}

      {!active ? (
        <>
          {plan && <button type="button" className="primary-action" disabled={busy} onClick={() => void saveTrip()}>Save as shared trip</button>}
          <div className="join-row"><input placeholder="Invite code" value={inviteCode} onChange={(event) => setInviteCode(event.target.value.toUpperCase())} /><button type="button" onClick={() => void joinTrip()} disabled={!inviteCode || busy}>Join</button></div>
          <div className="shared-trip-list">
            {trips.map((trip) => (
              <div className="shared-trip-row" key={trip.id}>
                <button type="button" onClick={() => void openTrip(trip.id)}><strong>{trip.title}</strong><span>{trip.role} · {trip.memberCount} travelers · {trip.openPollCount} open polls</span></button>
                {onComparePlan && plan && <button type="button" className="compare-trip-button" disabled={busy} onClick={() => void compareTrip(trip.id, trip.title)} title="Overlay on the map for comparison">Compare</button>}
              </div>
            ))}
            {trips.length === 0 && <p>No saved trips yet.</p>}
          </div>
        </>
      ) : (
        <>
          <div className="invite-banner"><span>Invite code</span><strong>{active.inviteCode}</strong><button type="button" onClick={() => void navigator.clipboard.writeText(active.inviteCode)}>Copy</button></div>
          {plan && canEdit && <button type="button" className="secondary-action" onClick={() => void saveTrip()}>Save current itinerary to shared trip</button>}
          {canEdit && <button type="button" className="primary-action" disabled={busy} onClick={() => void generateForGroup()}>{busy ? "Balancing everyone’s preferences…" : "Rebuild itinerary for the group"}</button>}

          <div className="collab-section">
            <h4>Travelers and permissions</h4>
            <div className="member-list">
              {active.members.map((member) => (
                <div key={member.userId}>
                  <span className="member-avatar">{member.user?.name.slice(0, 1).toUpperCase()}</span>
                  <div><strong>{member.user?.name}</strong><small>{member.preferences.budgetLevel ?? "No budget"} · {member.preferences.interests.join(", ") || "No interests yet"}</small></div>
                  {canManage && member.role !== "owner"
                    ? <select value={member.role} onChange={(event) => void updateRole(member.userId, event.target.value as MemberRole)}><option value="editor">Editor</option><option value="voter">Voter</option><option value="viewer">Viewer</option></select>
                    : <span className="role-badge">{member.role}</span>}
                </div>
              ))}
            </div>
          </div>

          {myMembership && (
            <MemberPreferenceEditor preferences={myMembership.preferences} onSave={updatePreferences} />
          )}

          <div className="collab-section">
            <h4>Group decisions</h4>
            {canEdit && (
              <div className="poll-creator">
                <input placeholder="What should we decide?" value={pollQuestion} onChange={(event) => setPollQuestion(event.target.value)} />
                <input placeholder="Options, separated by commas" value={pollOptions} onChange={(event) => setPollOptions(event.target.value)} />
                <button type="button" onClick={() => void createPoll()} disabled={busy || !pollQuestion || csv(pollOptions).length < 2}>Create poll</button>
              </div>
            )}
            <div className="poll-list">
              {active.polls.map((poll) => (
                <article key={poll.id}>
                  <div><strong>{poll.question}</strong><span>{poll.status}</span></div>
                  {poll.options.map((option) => {
                    const votes = poll.votes.filter((voteRecord) => voteRecord.optionIds.includes(option.id)).length;
                    const selected = poll.votes.some((voteRecord) => voteRecord.userId === user.id && voteRecord.optionIds.includes(option.id));
                    return <button type="button" className={selected ? "selected" : ""} disabled={!canVote || poll.status !== "open"} key={option.id} onClick={() => void vote(poll, option.id)}><span>{option.label}</span><strong>{votes}</strong></button>;
                  })}
                </article>
              ))}
              {active.polls.length === 0 && <p>No decisions are being voted on yet.</p>}
            </div>
          </div>
        </>
      )}
    </section>
  );
}

function MemberPreferenceEditor({ preferences, onSave }: { preferences: PreferenceSet; onSave: (preferences: PreferenceSet) => Promise<void> }): React.ReactElement {
  const [draft, setDraft] = useState(preferences);
  useEffect(() => setDraft(preferences), [preferences]);
  return (
    <div className="collab-section">
      <h4>My preferences for this trip</h4>
      <div className="form-grid compact-form">
        <label>Budget<select value={draft.budgetLevel ?? ""} onChange={(event) => setDraft({ ...draft, budgetLevel: event.target.value ? event.target.value as "low" | "medium" | "high" : undefined })}><option value="">Flexible</option><option value="low">Low</option><option value="medium">Medium</option><option value="high">High</option></select></label>
        <label>Pace<select value={draft.pace ?? ""} onChange={(event) => setDraft({ ...draft, pace: event.target.value ? event.target.value as "relaxed" | "balanced" | "intense" : undefined })}><option value="">Flexible</option><option value="relaxed">Relaxed</option><option value="balanced">Balanced</option><option value="intense">Intense</option></select></label>
        <label className="span-2">Interests<input value={draft.interests.join(", ")} onChange={(event) => setDraft({ ...draft, interests: csv(event.target.value) })} /></label>
        <label className="span-2">Food preferences<input value={draft.foodPreferences.join(", ")} onChange={(event) => setDraft({ ...draft, foodPreferences: csv(event.target.value) })} /></label>
        <label className="span-2">Accessibility needs<input value={draft.accessibilityNeeds.join(", ")} onChange={(event) => setDraft({ ...draft, accessibilityNeeds: csv(event.target.value) })} /></label>
      </div>
      <button type="button" className="secondary-action" onClick={() => void onSave(draft)}>Save my preferences</button>
    </div>
  );
}
