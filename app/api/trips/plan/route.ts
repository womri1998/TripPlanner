import { NextResponse } from "next/server";
import { tripOrchestrator } from "@/src/orchestrator/tripOrchestrator";

export async function POST(req: Request): Promise<NextResponse> {
  const body = await req.json();
  const plan = await tripOrchestrator.generate(body);
  return NextResponse.json(plan);
}
