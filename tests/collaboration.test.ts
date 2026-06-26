import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { registerLocalUser, updateProfile } from "../src/auth/service";
import {
  changeMemberRole,
  createCollaborativeTrip,
  createPoll,
  getCollaborativeTrip,
  getGroupPlanningRequest,
  joinCollaborativeTrip,
  updateCollaborativeTrip,
  updateMemberPreferences,
  voteInPoll
} from "../src/collaboration/service";
import { resetMemoryStore } from "../src/collaboration/store";

describe("multi-user trip collaboration", () => {
  beforeEach(() => {
    process.env.TRIPPLANNER_DATA_FILE = ":memory:";
    resetMemoryStore();
  });

  afterEach(() => {
    resetMemoryStore();
    delete process.env.TRIPPLANNER_DATA_FILE;
  });

  it("supports invite codes, distinct preferences, roles, polls, and group planning context", async () => {
    const owner = await registerLocalUser({ email: "owner@example.com", password: "owner password long", name: "Owner" });
    const member = await registerLocalUser({ email: "member@example.com", password: "member password long", name: "Member" });
    await updateProfile(owner.id, {
      defaultPreferences: {
        budgetLevel: "high",
        pace: "intense",
        interests: ["architecture"],
        foodPreferences: [],
        accessibilityNeeds: [],
        mustSee: [],
        exclusions: []
      }
    });
    await updateProfile(member.id, {
      defaultPreferences: {
        budgetLevel: "low",
        pace: "relaxed",
        interests: ["parks"],
        foodPreferences: ["vegan"],
        accessibilityNeeds: ["step-free"],
        mustSee: [],
        exclusions: []
      }
    });

    const trip = await createCollaborativeTrip(owner.id, { title: "Paris together", destination: "Paris" });
    expect(trip.visibility).toBe("public");
    const joined = await joinCollaborativeTrip(member.id, trip.inviteCode);
    expect(joined.members).toHaveLength(2);
    expect(joined.members.find((item) => item.userId === member.id)?.role).toBe("voter");

    await changeMemberRole(owner.id, trip.id, member.id, "editor");
    await updateMemberPreferences(member.id, trip.id, {
      budgetLevel: "low",
      pace: "relaxed",
      interests: ["parks", "food markets"],
      foodPreferences: ["vegan"],
      accessibilityNeeds: ["step-free"],
      mustSee: ["Canal Saint-Martin"],
      exclusions: [],
      notes: "No early mornings"
    });

    const poll = await createPoll(member.id, trip.id, {
      question: "Which evening?",
      options: ["Jazz", "Food tour"]
    });
    await voteInPoll(owner.id, trip.id, poll.id, [poll.options[0].id]);
    const voted = await voteInPoll(member.id, trip.id, poll.id, [poll.options[1].id]);
    expect(voted.votes).toHaveLength(2);

    const request = await getGroupPlanningRequest(owner.id, trip.id);
    expect(request.groupPreferences).toHaveLength(2);
    expect(request.groupPreferences.find((item) => item.userId === owner.id)?.budgetLevel).toBe("high");
    expect(request.groupPreferences.find((item) => item.userId === member.id)?.budgetLevel).toBe("low");
    expect(request.accessibilityNeeds).toContain("step-free");
  });

  it("prevents voters from editing the shared trip or creating polls", async () => {
    const owner = await registerLocalUser({ email: "owner2@example.com", password: "owner password long", name: "Owner" });
    const voter = await registerLocalUser({ email: "voter@example.com", password: "voter password long", name: "Voter" });
    const trip = await createCollaborativeTrip(owner.id, { title: "Rome", destination: "Rome" });
    await joinCollaborativeTrip(voter.id, trip.inviteCode);
    await expect(createPoll(voter.id, trip.id, { question: "Pick one", options: ["A", "B"] })).rejects.toMatchObject({ code: "INSUFFICIENT_PERMISSION" });
  });
});

describe("trip request persistence", () => {
  beforeEach(() => {
    process.env.TRIPPLANNER_DATA_FILE = ":memory:";
    resetMemoryStore();
  });
  afterEach(() => {
    resetMemoryStore();
    delete process.env.TRIPPLANNER_DATA_FILE;
  });

  it("stores the request the plan was generated from and returns it on read", async () => {
    const owner = await registerLocalUser({ email: "req@example.com", password: "a sufficiently long password", name: "Req" });

    const created = await createCollaborativeTrip(owner.id, {
      title: "Kyoto",
      destination: "Kyoto",
      request: { destination: "Kyoto", pace: "relaxed", foodPreferences: ["vegetarian"] }
    });
    expect(created.request?.destination).toBe("Kyoto");
    expect(created.request?.pace).toBe("relaxed");
    expect(created.request?.foodPreferences).toContain("vegetarian");

    // It round-trips through a fresh read.
    const fetched = await getCollaborativeTrip(owner.id, created.id);
    expect(fetched.request?.foodPreferences).toContain("vegetarian");

    // And it can be updated.
    const updated = await updateCollaborativeTrip(owner.id, created.id, {
      request: { destination: "Kyoto", pace: "intense", foodPreferences: ["ramen"] }
    });
    expect(updated.request?.pace).toBe("intense");
    expect(updated.request?.foodPreferences).toContain("ramen");
  });

  it("leaves request undefined when none is provided (older trips)", async () => {
    const owner = await registerLocalUser({ email: "norq@example.com", password: "a sufficiently long password", name: "NoReq" });
    const created = await createCollaborativeTrip(owner.id, { title: "Oslo", destination: "Oslo" });
    expect(created.request).toBeUndefined();
  });
});
