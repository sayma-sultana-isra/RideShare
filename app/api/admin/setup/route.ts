import { NextRequest, NextResponse } from "next/server";
import { connectDB } from "@/lib/db";
import { User } from "@/lib/models/User";
import { requireAuth } from "@/lib/auth";

/**
 * Promote a user to admin.
 *
 * Allowed only when ONE of these is true:
 *  1. No admin exists yet (first-run bootstrap), or
 *  2. The caller is already an admin, or
 *  3. The caller sends the header `x-admin-setup-key` matching the
 *     ADMIN_SETUP_KEY environment variable.
 *
 * Previously this endpoint was open to everyone, which let any visitor make
 * themselves an admin.
 */
export async function POST(request: NextRequest) {
  try {
    const { email } = await request.json();
    if (!email || typeof email !== "string") {
      return NextResponse.json({ error: "Email is required" }, { status: 400 });
    }

    await connectDB();

    const adminCount = await User.countDocuments({ role: "admin" });
    let allowed = adminCount === 0;

    if (!allowed) {
      const key = request.headers.get("x-admin-setup-key");
      const envKey = process.env.ADMIN_SETUP_KEY;
      if (envKey && key && key === envKey) {
        allowed = true;
      }
    }

    if (!allowed) {
      const authUser = await requireAuth(request);
      if (authUser && authUser.role === "admin") {
        allowed = true;
      }
    }

    if (!allowed) {
      return NextResponse.json(
        {
          error:
            "An admin already exists. Ask an existing admin to promote this account.",
        },
        { status: 403 },
      );
    }

    const user = await User.findOne({ email: email.trim().toLowerCase() });
    if (!user) {
      return NextResponse.json(
        { error: "User not found. Please register this email address first." },
        { status: 404 },
      );
    }

    user.role = "admin";
    await user.save();

    return NextResponse.json(
      {
        message: `User ${user.email} successfully promoted to Admin! You can now log into the Admin Portal.`,
        user: { email: user.email, role: user.role },
      },
      { status: 200 },
    );
  } catch (error: any) {
    console.error("Admin setup error:", error);
    return NextResponse.json(
      { error: "Failed to promote user to admin" },
      { status: 500 },
    );
  }
}
