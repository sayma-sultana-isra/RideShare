import { NextResponse } from "next/server";

/**
 * Turns an unexpected server error into a JSON response whose message tells
 * you WHAT is wrong (missing env var, database unreachable, ...) without
 * leaking secrets. The full error is always written to the server log
 * (Vercel > Project > Logs).
 */
export function serverErrorResponse(error: unknown, fallbackMessage: string) {
  const err = error as { name?: string; message?: string; code?: number | string };
  const message = String(err?.message || "");
  const name = String(err?.name || "");

  if (message.includes("MONGODB_URI")) {
    return NextResponse.json(
      { error: "Server setup problem: MONGODB_URI is not set on the server." },
      { status: 500 },
    );
  }

  if (message.includes("JWT_SECRET")) {
    return NextResponse.json(
      { error: "Server setup problem: JWT_SECRET is not set on the server." },
      { status: 500 },
    );
  }

  if (
    err?.code === 8000 ||
    /bad auth|authentication failed/i.test(message)
  ) {
    return NextResponse.json(
      {
        error:
          "Database login failed. Check the username and password in MONGODB_URI.",
      },
      { status: 500 },
    );
  }

  if (
    /ServerSelection|MongoNetwork|MongoParse|MongoAPI/i.test(name) ||
    /ENOTFOUND|ECONNREFUSED|querySrv|Invalid scheme|server selection/i.test(
      message,
    )
  ) {
    return NextResponse.json(
      {
        error:
          "Cannot connect to the database. In MongoDB Atlas allow access from 0.0.0.0/0 (Network Access) and check MONGODB_URI.",
      },
      { status: 500 },
    );
  }

  if (err?.code === 11000) {
    return NextResponse.json(
      { error: "Email already registered" },
      { status: 400 },
    );
  }

  return NextResponse.json({ error: fallbackMessage }, { status: 500 });
}
