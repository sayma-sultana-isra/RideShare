import { NextResponse } from "next/server";
import { connectDB } from "@/lib/db";

// Open /api/health in the browser to see why register/login fail on the live site.
// It only reports whether settings exist (true/false) and the database state - never the values.
export const dynamic = "force-dynamic";

export async function GET() {
  const result: Record<string, unknown> = {
    mongodbUriSet: !!process.env.MONGODB_URI,
    jwtSecretSet: !!process.env.JWT_SECRET,
    database: "not tested",
  };

  try {
    await connectDB();
    result.database = "connected";
  } catch (error) {
    result.database = "error";
    result.databaseError = String((error as Error)?.name || "Error");
  }

  const ok =
    result.mongodbUriSet && result.jwtSecretSet && result.database === "connected";
  return NextResponse.json(result, { status: ok ? 200 : 500 });
}
