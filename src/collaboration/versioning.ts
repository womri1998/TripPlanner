import { randomUUID } from "node:crypto";
import { TripPlan, tripPlanSchema } from "@tripplanner/core/schemas";
import { summarizePlanDiff } from "@tripplanner/core/planDiff";
import { Database, ProposalRecord, readStore, TripVersionRecord, updateStore } from "./store";
import { MemberRole } from "./schemas";

const MAX_VERSIONS = 50;

type LeanUser = { id: string; name: string; image?: string } | null;
const leanUser = (database: Database, userId: string): LeanUser => {
  const user = database.users.find((candidate) => candidate.id === userId);
  return user ? { id: user.id, name: user.name, image: user.image } : null;
};

const roleOf = (database: Database, tripId: string, userId: string): MemberRole | undefined =>
  database.memberships.find((member) => member.tripId === tripId && member.userId === userId)?.role;

const requireMember = (database: Database, tripId: string, userId: string): MemberRole => {
  const role = roleOf(database, tripId, userId);
  if (!role) throw Object.assign(new Error("You are not a member of this trip."), { status: 403, code: "NOT_A_MEMBER" });
  return role;
};

const requireEditor = (database: Database, tripId: string, userId: string): void => {
  const role = requireMember(database, tripId, userId);
  if (role !== "owner" && role !== "editor") throw Object.assign(new Error("Only the owner or an editor can do this."), { status: 403, code: "INSUFFICIENT_PERMISSION" });
};

const tripVersions = (database: Database, tripId: string): TripVersionRecord[] =>
  database.tripVersions.filter((version) => version.tripId === tripId).sort((left, right) => left.createdAt.localeCompare(right.createdAt));

/** Append a snapshot when the plan differs from the latest one; cap history length. */
export const snapshotVersion = (database: Database, tripId: string, plan: TripPlan, authorId: string, label: string): void => {
  const existing = tripVersions(database, tripId);
  const last = existing.at(-1);
  if (last && JSON.stringify(last.plan) === JSON.stringify(plan)) return;
  database.tripVersions.push({ id: randomUUID(), tripId, plan, authorId, label, createdAt: new Date().toISOString() });
  const all = tripVersions(database, tripId);
  if (all.length > MAX_VERSIONS) {
    const drop = new Set(all.slice(0, all.length - MAX_VERSIONS).map((version) => version.id));
    database.tripVersions = database.tripVersions.filter((version) => !drop.has(version.id));
  }
};

export const listTripVersions = async (userId: string, tripId: string) =>
  readStore((database) => {
    requireMember(database, tripId, userId);
    const newestFirst = tripVersions(database, tripId).slice().reverse();
    return newestFirst.map((version, index) => {
      const previous = newestFirst[index + 1];
      return {
        id: version.id,
        label: version.label,
        createdAt: version.createdAt,
        author: leanUser(database, version.authorId),
        isCurrent: index === 0,
        dayCount: version.plan.days.length,
        stopCount: version.plan.days.reduce((sum, day) => sum + day.stops.length, 0),
        diff: previous ? summarizePlanDiff(previous.plan, version.plan) : null
      };
    });
  });

export const restoreTripVersion = async (userId: string, tripId: string, versionId: string) =>
  updateStore((database) => {
    requireEditor(database, tripId, userId);
    const trip = database.trips.find((candidate) => candidate.id === tripId);
    if (!trip) throw Object.assign(new Error("Trip not found."), { status: 404 });
    const version = database.tripVersions.find((candidate) => candidate.id === versionId && candidate.tripId === tripId);
    if (!version) throw Object.assign(new Error("Version not found."), { status: 404 });
    trip.plan = version.plan;
    trip.updatedAt = new Date().toISOString();
    snapshotVersion(database, tripId, version.plan, userId, `Restored from ${new Date(version.createdAt).toLocaleDateString()}`);
    return { restored: true, plan: version.plan };
  });

// --- Proposals -------------------------------------------------------------

const decorateProposal = (database: Database, proposal: ProposalRecord) => {
  const trip = database.trips.find((candidate) => candidate.id === proposal.tripId);
  return {
    id: proposal.id,
    title: proposal.title,
    message: proposal.message,
    status: proposal.status,
    createdAt: proposal.createdAt,
    decidedAt: proposal.decidedAt,
    author: leanUser(database, proposal.authorId),
    decidedBy: proposal.decidedBy ? leanUser(database, proposal.decidedBy) : null,
    dayCount: proposal.plan.days.length,
    stopCount: proposal.plan.days.reduce((sum, day) => sum + day.stops.length, 0),
    diff: trip?.plan ? summarizePlanDiff(trip.plan, proposal.plan) : null,
    comments: proposal.comments.map((comment) => ({ id: comment.id, text: comment.text, createdAt: comment.createdAt, user: leanUser(database, comment.userId) }))
  };
};

export const listProposals = async (userId: string, tripId: string) =>
  readStore((database) => {
    requireMember(database, tripId, userId);
    return database.proposals
      .filter((proposal) => proposal.tripId === tripId)
      .sort((left, right) => (left.status === right.status ? right.createdAt.localeCompare(left.createdAt) : left.status === "open" ? -1 : 1))
      .map((proposal) => decorateProposal(database, proposal));
  });

export const createProposal = async (userId: string, tripId: string, input: unknown) =>
  updateStore((database) => {
    requireMember(database, tripId, userId);
    if (!database.trips.some((candidate) => candidate.id === tripId)) throw Object.assign(new Error("Trip not found."), { status: 404 });
    const body = input as { title?: string; message?: string; plan?: unknown };
    const plan = tripPlanSchema.parse(body.plan);
    const proposal: ProposalRecord = {
      id: randomUUID(),
      tripId,
      authorId: userId,
      title: body.title?.trim() || "Proposed change",
      message: body.message?.trim() || "",
      plan,
      status: "open",
      comments: [],
      createdAt: new Date().toISOString()
    };
    database.proposals.push(proposal);
    return decorateProposal(database, proposal);
  });

export const commentOnProposal = async (userId: string, tripId: string, proposalId: string, input: unknown) =>
  updateStore((database) => {
    requireMember(database, tripId, userId);
    const proposal = database.proposals.find((candidate) => candidate.id === proposalId && candidate.tripId === tripId);
    if (!proposal) throw Object.assign(new Error("Proposal not found."), { status: 404 });
    const text = ((input as { text?: string }).text ?? "").trim();
    if (!text) throw Object.assign(new Error("A comment is required."), { status: 400 });
    proposal.comments.push({ id: randomUUID(), userId, text, createdAt: new Date().toISOString() });
    return decorateProposal(database, proposal);
  });

export const decideProposal = async (userId: string, tripId: string, proposalId: string, decisionInput: unknown) =>
  updateStore((database) => {
    requireEditor(database, tripId, userId);
    const proposal = database.proposals.find((candidate) => candidate.id === proposalId && candidate.tripId === tripId);
    if (!proposal) throw Object.assign(new Error("Proposal not found."), { status: 404 });
    if (proposal.status !== "open") throw Object.assign(new Error("This proposal has already been decided."), { status: 409 });
    const decision = (decisionInput as { decision?: string }).decision;
    if (decision !== "approve" && decision !== "reject") throw Object.assign(new Error("Decision must be approve or reject."), { status: 400 });

    if (decision === "approve") {
      const trip = database.trips.find((candidate) => candidate.id === tripId);
      if (!trip) throw Object.assign(new Error("Trip not found."), { status: 404 });
      trip.plan = proposal.plan;
      trip.updatedAt = new Date().toISOString();
      snapshotVersion(database, tripId, proposal.plan, userId, `Applied proposal: ${proposal.title}`);
    }
    proposal.status = decision === "approve" ? "approved" : "rejected";
    proposal.decidedBy = userId;
    proposal.decidedAt = new Date().toISOString();
    return decorateProposal(database, proposal);
  });
