import React from "react";
import { StyleSheet, Text, TouchableOpacity } from "react-native";
import type { FeedTrip } from "@tripplanner/core/api";
import { theme } from "./theme";

const reasonLabel: Record<FeedTrip["reason"], string> = { followed: "following", popular: "popular", mine: "yours" };

/** A public-trip card used in the feed and on profiles. */
export const FeedTripCard: React.FC<{ trip: FeedTrip; onPress: () => void; onAuthorPress?: () => void }> = ({ trip, onPress, onAuthorPress }) => (
  <TouchableOpacity style={styles.card} onPress={onPress}>
    <Text style={styles.title}>{trip.title}</Text>
    <Text style={styles.meta}>{trip.destination || "Somewhere"} · {trip.dayCount} days · {trip.stopCount} stops</Text>
    <TouchableOpacity onPress={onAuthorPress} disabled={!onAuthorPress} hitSlop={6}>
      <Text style={styles.author}>
        by {trip.author.displayName}
        {trip.author.homeCity ? ` · ${trip.author.homeCity}` : ""}
        <Text style={styles.reason}>  {reasonLabel[trip.reason]}</Text>
      </Text>
    </TouchableOpacity>
  </TouchableOpacity>
);

const styles = StyleSheet.create({
  card: { backgroundColor: theme.card, borderColor: theme.border, borderWidth: 1, borderRadius: theme.radius, padding: 16, marginBottom: 12 },
  title: { color: theme.text, fontSize: 17, fontWeight: "700" },
  meta: { color: theme.muted, fontSize: 14, marginTop: 3 },
  author: { color: theme.accent, fontSize: 13, marginTop: 8 },
  reason: { color: theme.muted, fontSize: 12 }
});
