"use client";

import { useCallback, useEffect, useState } from "react";
import { useTripWorkspace } from "@/src/components/workspace/TripWorkspaceProvider";
import { PlanDiff } from "@tripplanner/core/planDiff";

type LeanUser = { id: string; name: string; image?: string } | null;
type VersionItem = { id: string; label: string; createdAt: string; author: LeanUser; isCurrent: boolean; dayCount: number; stopCount: number; diff: PlanDiff | null };
type Comment = { id: string; text: string; createdAt: string; user: LeanUser };
type ProposalItem = { id: string; title: string; message: string; status: "open" | "approved" | "rejected"; createdAt: string; decidedAt?: string; author: LeanUser; decidedBy: LeanUser; dayCount: number; stopCount: number; diff: PlanDiff | null; comments: Comment[] };

const requestJson = async <T,>(url: string, body?: unknown, method = body ? "POST" : "GET"): Promise<T> => {
  const response = await fetch(url, { method, headers: body ? { "Content-Type": "application/json" } : undefined, body: body ? JSON.stringify(body) : undefined });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error ?? "Request failed.");
  return data as T;
};

const relativeTime = (iso: string): string => {
  const date = new Date(iso);
  const diff = Date.now() - date.getTime();
  const day = 86_400_000;
  if (diff < 60_000) return "just now";
  if (diff < 3_600_000) return `${Math.floor(diff / 60_000)}m ago`;
  if (diff < day) return `${Math.floor(diff / 3_600_000)}h ago`;
  if (diff < 7 * day) return `${Math.floor(diff / day)}d ago`;
  return date.toLocaleDateString();
};

export default function VersionsPage(): React.ReactElement | null {
  const ws = useTripWorkspace();
  const [versions, setVersions] = useState<VersionItem[]>([]);
  const [proposals, setProposals] = useState<ProposalItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [title, setTitle] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [drafts, setDrafts] = useState<Record<string, string>>({});

  const tripId = ws.tripId;
  const isServer = ws.source === "server";

  const load = useCallback(async (): Promise<void> => {
    if (!isServer) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const [v, p] = await Promise.all([
        requestJson<VersionItem[]>(`/api/collaboration/trips/${tripId}/versions`),
        requestJson<ProposalItem[]>(`/api/collaboration/trips/${tripId}/proposals`)
      ]);
      setVersions(v);
      setProposals(p);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : String(caught));
    } finally {
      setLoading(false);
    }
  }, [isServer, tripId]);

  useEffect(() => {
    void load();
  }, [load]);

  if (!ws.plan) return null;

  if (!isServer) {
    return (
      <section className="card empty-state">
        <span className="eyebrow">Versions</span>
        <h2>Save this trip to track versions</h2>
        <p>Once it’s saved to your account, every change is snapshotted so you can roll back, and tripmates can propose changes for approval. Use “Save to my trips” above.</p>
      </section>
    );
  }

  const restore = async (versionId: string): Promise<void> => {
    setBusy(true);
    try {
      await requestJson(`/api/collaboration/trips/${tripId}/versions/${versionId}/restore`, {});
      ws.reload();
      await load();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : String(caught));
    } finally {
      setBusy(false);
    }
  };

  const propose = async (): Promise<void> => {
    if (!ws.plan) return;
    setBusy(true);
    setError(null);
    try {
      await requestJson(`/api/collaboration/trips/${tripId}/proposals`, { title, message, plan: ws.plan });
      setTitle("");
      setMessage("");
      await load();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : String(caught));
    } finally {
      setBusy(false);
    }
  };

  const decide = async (proposalId: string, decision: "approve" | "reject"): Promise<void> => {
    setBusy(true);
    try {
      await requestJson(`/api/collaboration/trips/${tripId}/proposals/${proposalId}/decide`, { decision });
      if (decision === "approve") ws.reload();
      await load();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : String(caught));
    } finally {
      setBusy(false);
    }
  };

  const comment = async (proposalId: string): Promise<void> => {
    const text = (drafts[proposalId] ?? "").trim();
    if (!text) return;
    try {
      await requestJson(`/api/collaboration/trips/${tripId}/proposals/${proposalId}/comments`, { text });
      setDrafts((current) => ({ ...current, [proposalId]: "" }));
      await load();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : String(caught));
    }
  };

  return (
    <div className="versions-layout">
      {error && <div className="inline-warning warning">{error}</div>}

      <section className="card">
        <div className="section-heading"><div><span className="eyebrow">History</span><h3>Versions</h3></div></div>
        {loading ? (
          <p className="metric-hint">Loading…</p>
        ) : versions.length === 0 ? (
          <p className="metric-hint">No saved versions yet — edits will start appearing here.</p>
        ) : (
          <ol className="version-timeline">
            {versions.map((version) => (
              <li key={version.id} className={`version-row ${version.isCurrent ? "current" : ""}`}>
                <div className="version-main">
                  <strong>{version.label}{version.isCurrent && <span className="version-current">current</span>}</strong>
                  <small>{relativeTime(version.createdAt)}{version.author ? ` · ${version.author.name}` : ""} · {version.dayCount} days · {version.stopCount} stops</small>
                  {version.diff && version.diff.highlights.length > 0 && (
                    <span className="version-diff">{version.diff.highlights.join(" · ")}</span>
                  )}
                </div>
                {ws.canEdit && !version.isCurrent && (
                  <button type="button" className="secondary-action" disabled={busy} onClick={() => void restore(version.id)}>Restore</button>
                )}
              </li>
            ))}
          </ol>
        )}
      </section>

      <section className="card">
        <div className="section-heading"><div><span className="eyebrow">Suggest an edit</span><h3>Propose a change</h3></div></div>
        <p className="cal-hint">Adjust the trip first (Activities → Refine, lighter days, etc.), then describe your change here to submit the current version for review. {ws.canEdit ? "As an editor you can also just save directly." : "Your local edits aren’t saved until an owner/editor approves them."}</p>
        <div className="form-grid">
          <label className="span-2">Title<input value={title} onChange={(event) => setTitle(event.target.value)} placeholder="Lighter day 2, add a vegetarian dinner" /></label>
          <label className="span-2">Message<textarea value={message} onChange={(event) => setMessage(event.target.value)} placeholder="Why this change is better…" /></label>
        </div>
        <button type="button" className="primary-action" disabled={busy} onClick={() => void propose()}>Submit proposal</button>
      </section>

      <section className="card">
        <div className="section-heading"><div><span className="eyebrow">Review</span><h3>Change proposals</h3></div></div>
        {proposals.length === 0 ? (
          <p className="metric-hint">No proposals yet.</p>
        ) : (
          <div className="proposal-list">
            {proposals.map((proposal) => (
              <article key={proposal.id} className={`proposal-card ${proposal.status}`}>
                <div className="proposal-head">
                  <div>
                    <strong>{proposal.title}</strong>
                    <small>{proposal.author ? proposal.author.name : "Someone"} · {relativeTime(proposal.createdAt)}</small>
                  </div>
                  <span className={`proposal-status ${proposal.status}`}>{proposal.status}</span>
                </div>
                {proposal.message && <p className="proposal-message">{proposal.message}</p>}
                {proposal.diff && <div className="proposal-diff">{proposal.diff.highlights.join(" · ")}</div>}

                <div className="proposal-comments">
                  {proposal.comments.map((entry) => (
                    <div key={entry.id} className="proposal-comment"><strong>{entry.user?.name ?? "User"}:</strong> {entry.text}</div>
                  ))}
                  <div className="join-row">
                    <input value={drafts[proposal.id] ?? ""} onChange={(event) => setDrafts((current) => ({ ...current, [proposal.id]: event.target.value }))} placeholder="Add a comment…" />
                    <button type="button" onClick={() => void comment(proposal.id)} disabled={!(drafts[proposal.id] ?? "").trim()}>Comment</button>
                  </div>
                </div>

                {proposal.status === "open" && ws.canManage && (
                  <div className="proposal-actions">
                    <button type="button" className="primary-action" disabled={busy} onClick={() => void decide(proposal.id, "approve")}>Approve &amp; apply</button>
                    <button type="button" className="secondary-action" disabled={busy} onClick={() => void decide(proposal.id, "reject")}>Reject</button>
                  </div>
                )}
                {proposal.status !== "open" && proposal.decidedBy && (
                  <small className="proposal-decided">{proposal.status} by {proposal.decidedBy.name}</small>
                )}
              </article>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
