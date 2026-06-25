"use client";

import { useParams } from "next/navigation";
import { TripWorkspaceProvider } from "@/src/components/workspace/TripWorkspaceProvider";
import { WorkspaceFrame } from "@/src/components/workspace/WorkspaceFrame";

export default function TripWorkspaceLayout({ children }: { children: React.ReactNode }): React.ReactElement {
  const params = useParams();
  const raw = params?.tripId;
  const tripId = Array.isArray(raw) ? raw[0] : raw ?? "draft";

  return (
    <TripWorkspaceProvider tripId={tripId}>
      <WorkspaceFrame>{children}</WorkspaceFrame>
    </TripWorkspaceProvider>
  );
}
