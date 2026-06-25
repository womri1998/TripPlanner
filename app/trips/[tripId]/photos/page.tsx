"use client";

import { useTripWorkspace } from "@/src/components/workspace/TripWorkspaceProvider";
import { TripPhotosPanel } from "@/src/components/photos/TripPhotosPanel";

export default function PhotosPage(): React.ReactElement {
  const ws = useTripWorkspace();
  return <TripPhotosPanel tripId={ws.tripId} source={ws.source} canManage={ws.canManage} plan={ws.plan} serverTrip={ws.serverTrip} />;
}
