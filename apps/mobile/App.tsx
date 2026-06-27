import React from "react";
import { ActivityIndicator, SafeAreaView, StatusBar, StyleSheet, View } from "react-native";
import { AppStateProvider, useApp } from "./src/state/AppState";
import { LoginScreen } from "./src/screens/LoginScreen";
import { TripsScreen } from "./src/screens/TripsScreen";
import { TripDetailScreen } from "./src/screens/TripDetailScreen";
import { ConsultScreen } from "./src/screens/ConsultScreen";
import { ProfileScreen } from "./src/screens/ProfileScreen";
import { TripCollaborationScreen } from "./src/screens/TripCollaborationScreen";
import { JoinTripScreen } from "./src/screens/JoinTripScreen";
import { MemberPreferencesScreen } from "./src/screens/MemberPreferencesScreen";
import { VersionsScreen } from "./src/screens/VersionsScreen";
import { ProposalsScreen } from "./src/screens/ProposalsScreen";
import { GmailScreen } from "./src/screens/GmailScreen";
import { CalendarScreen } from "./src/screens/CalendarScreen";
import { FeedScreen } from "./src/screens/FeedScreen";
import { PublicTripScreen } from "./src/screens/PublicTripScreen";
import { UserProfileScreen } from "./src/screens/UserProfileScreen";
import { EventsScreen } from "./src/screens/EventsScreen";
import { NotificationsScreen } from "./src/screens/NotificationsScreen";
import { MapScreen } from "./src/screens/MapScreen";
import { theme } from "./src/ui/theme";

const Router: React.FC = () => {
  const { user, route } = useApp();

  // Restoring the session.
  if (user === undefined) {
    return (
      <View style={styles.loading}>
        <ActivityIndicator color={theme.accent} size="large" />
      </View>
    );
  }

  if (user === null) return <LoginScreen />;
  if (route.name === "consult") return <ConsultScreen seed={route.seed} />;
  if (route.name === "events") return <EventsScreen />;
  if (route.name === "profile") return <ProfileScreen />;
  if (route.name === "joinTrip") return <JoinTripScreen />;
  if (route.name === "collaboration") return <TripCollaborationScreen tripId={route.tripId} />;
  if (route.name === "memberPreferences") return <MemberPreferencesScreen tripId={route.tripId} />;
  if (route.name === "versions") return <VersionsScreen tripId={route.tripId} />;
  if (route.name === "proposals") return <ProposalsScreen tripId={route.tripId} />;
  if (route.name === "gmail") return <GmailScreen tripId={route.tripId} />;
  if (route.name === "calendar") return <CalendarScreen tripId={route.tripId} />;
  if (route.name === "feed") return <FeedScreen />;
  if (route.name === "publicTrip") return <PublicTripScreen tripId={route.tripId} />;
  if (route.name === "userProfile") return <UserProfileScreen userId={route.userId} />;
  if (route.name === "notifications") return <NotificationsScreen />;
  if (route.name === "map") return <MapScreen tripId={route.tripId} />;
  if (route.name === "tripDetail") return <TripDetailScreen tripId={route.tripId} />;
  return <TripsScreen />;
};

export default function App() {
  return (
    <AppStateProvider>
      <StatusBar barStyle="light-content" backgroundColor={theme.bg} />
      <SafeAreaView style={styles.safe}>
        <Router />
      </SafeAreaView>
    </AppStateProvider>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: theme.bg },
  loading: { flex: 1, backgroundColor: theme.bg, alignItems: "center", justifyContent: "center" }
});
