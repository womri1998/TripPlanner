import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { registerLocalUser } from "../src/auth/service";
import { createCollaborativeTrip, getCollaborativeTrip, joinCollaborativeTrip, updateCollaborativeTrip } from "../src/collaboration/service";
import { commentOnProposal, createProposal, decideProposal, listProposals, listTripVersions, restoreTripVersion } from "../src/collaboration/versioning";
import { resetMemoryStore } from "../src/collaboration/store";
import { japanTripPlan } from "../src/tools/sampleTrips/japanTrip";

const fewerDays = { ...japanTripPlan, days: japanTripPlan.days.slice(0, -1) };

describe("trip versioning", () => {
  beforeEach(() => {
    process.env.TRIPPLANNER_DATA_FILE = ":memory:";
    resetMemoryStore();
  });
  afterEach(() => {
    resetMemoryStore();
    delete process.env.TRIPPLANNER_DATA_FILE;
  });

  it("snapshots on create + change (deduped), and restores", async () => {
    const owner = await registerLocalUser({ email: "o@example.com", password: "owner password long", name: "Owner" });
    const trip = await createCollaborativeTrip(owner.id, { plan: japanTripPlan });

    expect(await listTripVersions(owner.id, trip.id)).toHaveLength(1);

    // Identical save is deduped.
    await updateCollaborativeTrip(owner.id, trip.id, { plan: japanTripPlan });
    expect(await listTripVersions(owner.id, trip.id)).toHaveLength(1);

    // A real change snapshots a new version with a diff.
    await updateCollaborativeTrip(owner.id, trip.id, { plan: fewerDays });
    let versions = await listTripVersions(owner.id, trip.id);
    expect(versions).toHaveLength(2);
    expect(versions[0].isCurrent).toBe(true);
    expect(versions[0].diff?.dayDelta).toBe(-1);

    // Restore the original.
    const original = versions[1];
    await restoreTripVersion(owner.id, trip.id, original.id);
    versions = await listTripVersions(owner.id, trip.id);
    expect(versions).toHaveLength(3);
    expect(versions[0].label).toMatch(/Restored/);
    const restored = await getCollaborativeTrip(owner.id, trip.id);
    expect(restored.plan?.days).toHaveLength(japanTripPlan.days.length);
  });
});

describe("change proposals", () => {
  beforeEach(() => {
    process.env.TRIPPLANNER_DATA_FILE = ":memory:";
    resetMemoryStore();
  });
  afterEach(() => {
    resetMemoryStore();
    delete process.env.TRIPPLANNER_DATA_FILE;
  });

  it("lets a voter propose, blocks them from deciding, and applies on owner approval", async () => {
    const owner = await registerLocalUser({ email: "owner@example.com", password: "owner password long", name: "Owner" });
    const member = await registerLocalUser({ email: "member@example.com", password: "member password long", name: "Member" });
    const trip = await createCollaborativeTrip(owner.id, { plan: japanTripPlan });
    await joinCollaborativeTrip(member.id, trip.inviteCode); // joins as voter

    const proposal = await createProposal(member.id, trip.id, { title: "Trim a day", message: "Too packed", plan: fewerDays });
    expect(proposal.status).toBe("open");
    expect(proposal.diff?.dayDelta).toBe(-1);
    expect((await listProposals(owner.id, trip.id))).toHaveLength(1);

    // A voter cannot approve/reject.
    await expect(decideProposal(member.id, trip.id, proposal.id, { decision: "approve" })).rejects.toMatchObject({ code: "INSUFFICIENT_PERMISSION" });

    const commented = await commentOnProposal(owner.id, trip.id, proposal.id, { text: "Agree, looks better" });
    expect(commented.comments).toHaveLength(1);

    const decided = await decideProposal(owner.id, trip.id, proposal.id, { decision: "approve" });
    expect(decided.status).toBe("approved");

    const updated = await getCollaborativeTrip(owner.id, trip.id);
    expect(updated.plan?.days).toHaveLength(japanTripPlan.days.length - 1);
    expect((await listTripVersions(owner.id, trip.id))[0].label).toMatch(/Applied proposal/);

    // Can't decide twice.
    await expect(decideProposal(owner.id, trip.id, proposal.id, { decision: "reject" })).rejects.toMatchObject({ status: 409 });
  });
});
