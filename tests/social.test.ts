import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { registerLocalUser } from "../src/auth/service";
import { createCollaborativeTrip, updateCollaborativeTrip } from "../src/collaboration/service";
import { resetMemoryStore } from "../src/collaboration/store";
import { followUser, getFeed, getPublicProfile, getPublicTrip, unfollowUser } from "../src/social/service";
import { japanTripPlan } from "../src/tools/sampleTrips/japanTrip";

describe("social feed & follow", () => {
  beforeEach(() => {
    process.env.TRIPPLANNER_DATA_FILE = ":memory:";
    resetMemoryStore();
  });

  afterEach(() => {
    resetMemoryStore();
    delete process.env.TRIPPLANNER_DATA_FILE;
  });

  it("surfaces followed users' public trips and respects privacy", async () => {
    const alice = await registerLocalUser({ email: "alice@example.com", password: "alice password long", name: "Alice" });
    const bob = await registerLocalUser({ email: "bob@example.com", password: "bob password long", name: "Bob" });
    const trip = await createCollaborativeTrip(bob.id, { title: "Bob in Japan", destination: "Japan", plan: japanTripPlan });

    // Public by default → discoverable, even before following.
    const beforeFollow = await getFeed(alice.id);
    expect(beforeFollow.following).toHaveLength(0);
    expect(beforeFollow.discover.some((item) => item.id === trip.id)).toBe(true);

    // Following puts Bob's trip in the "following" feed and updates stats.
    const stats = await followUser(alice.id, bob.id);
    expect(stats.followers).toBe(1);
    expect(stats.isFollowing).toBe(true);
    const afterFollow = await getFeed(alice.id);
    expect(afterFollow.following.some((item) => item.id === trip.id)).toBe(true);

    // Making it private removes it from feeds and blocks public reads by non-members.
    await updateCollaborativeTrip(bob.id, trip.id, { visibility: "private" });
    const afterPrivate = await getFeed(alice.id);
    expect(afterPrivate.following.some((item) => item.id === trip.id)).toBe(false);
    expect(afterPrivate.discover.some((item) => item.id === trip.id)).toBe(false);
    await expect(getPublicTrip(trip.id, alice.id)).rejects.toMatchObject({ status: 403 });
    // The owner can still read it.
    await expect(getPublicTrip(trip.id, bob.id)).resolves.toMatchObject({ trip: { id: trip.id } });

    // Unfollowing clears the relationship.
    const cleared = await unfollowUser(alice.id, bob.id);
    expect(cleared.followers).toBe(0);
    expect(cleared.isFollowing).toBe(false);
  });

  it("rejects self-follow and lists public trips on a profile", async () => {
    const carol = await registerLocalUser({ email: "carol@example.com", password: "carol password long", name: "Carol" });
    await createCollaborativeTrip(carol.id, { title: "Carol trip", destination: "Japan", plan: japanTripPlan });
    await expect(followUser(carol.id, carol.id)).rejects.toMatchObject({ status: 400 });
    const profile = await getPublicProfile(carol.id, carol.id);
    expect(profile.stats.isMe).toBe(true);
    expect(profile.trips).toHaveLength(1);
    expect(profile.user).not.toHaveProperty("email");
  });
});
