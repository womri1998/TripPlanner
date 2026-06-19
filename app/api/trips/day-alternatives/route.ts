import { NextResponse } from "next/server";
import { tripOrchestrator } from "@/src/orchestrator/tripOrchestrator";

export async function POST(req: Request): Promise<NextResponse> {
  const body = await req.json();
  const dayNumber = Number(body.dayNumber ?? 1);
  return NextResponse.json(await tripOrchestrator.lighterDay(body.plan, dayNumber));
}
