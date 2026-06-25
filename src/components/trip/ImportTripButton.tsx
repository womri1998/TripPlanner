"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { writeDraft } from "../workspace/draftStore";
import { parseTripFile } from "./tripFile";

/**
 * Import a TripPlanner JSON file into a local draft and open it in the workspace.
 * No account required — the draft can later be saved to "My trips".
 */
export function ImportTripButton({ className = "secondary-action", label = "Import trip" }: { className?: string; label?: string }): React.ReactElement {
  const inputRef = useRef<HTMLInputElement>(null);
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);

  const onFile = async (file: File): Promise<void> => {
    setError(null);
    try {
      const plan = parseTripFile(await file.text());
      writeDraft(plan);
      router.push("/trips/draft/overview");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : String(caught));
    }
  };

  return (
    <span className="import-trip">
      <input
        ref={inputRef}
        type="file"
        accept="application/json,.json"
        hidden
        onChange={(event) => {
          const file = event.target.files?.[0];
          if (file) void onFile(file);
          event.target.value = "";
        }}
      />
      <button type="button" className={className} onClick={() => inputRef.current?.click()}>{label}</button>
      {error && <span className="import-error">{error}</span>}
    </span>
  );
}
