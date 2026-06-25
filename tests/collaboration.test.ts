import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { registerLocalUser, updateProfile } from "../src/auth/service";
import {
  changeMemberRole,
  createCollaborativeTrip,
  createPoll,
  getGroupPlanningRequest,
  joinCollaborativeTrip,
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
