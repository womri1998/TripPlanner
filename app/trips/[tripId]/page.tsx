import { redirect } from "next/navigation";

export default async function TripIndexPage({ params }: { params: Promise<{ tripId: string }> }): Promise<never> {
  const { tripId } = await params;
  redirect(`/trips/${tripId}/overview`);
}
