import { NextRequest, NextResponse } from "next/server";
import { connectDB } from "@/lib/db";
import { User } from "@/lib/models/User";
import { requireAuth } from "@/lib/auth";
import { z } from "zod";
import { escapeRegex, parseIntParam } from "@/lib/utils/regex";

async function checkAdminAccess(request: NextRequest) {
  const authUser = await requireAuth(request);
  if (!authUser) {
    return null;
  }

  await connectDB();
  const user = await User.findById(authUser.userId);
  if (!user || user.role !== "admin") {
    return null;
  }

  return authUser;
}

const updateUserSchema = z.object({
  verifiedEmail: z.boolean().optional(),
  verifiedStudentId: z.boolean().optional(),
  role: z.enum(["driver", "passenger", "admin"]).optional(),
  status: z.enum(["active", "suspended", "banned"]).optional(),
});

// GET - Get all users or search users
export async function GET(request: NextRequest) {
  try {
    const admin = await checkAdminAccess(request);
    if (!admin) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const searchParams = request.nextUrl.searchParams;
    const search = searchParams.get("search");
    const role = searchParams.get("role");
    const page = parseIntParam(searchParams.get("page"), 1, 1, 100000);
    const limit = parseIntParam(searchParams.get("limit"), 20, 1, 100);

    const query: any = {};

    if (search) {
      const safe = escapeRegex(search);
      query.$or = [
        { firstName: { $regex: safe, $options: "i" } },
        { lastName: { $regex: safe, $options: "i" } },
        { email: { $regex: safe, $options: "i" } },
      ];
    }

    if (role) {
      query.role = role;
    }

    const skip = (page - 1) * limit;

    const users = await User.find(query)
      .select("-password")
      .skip(skip)
      .limit(limit)
      .sort({ createdAt: -1 });

    const total = await User.countDocuments(query);

    return NextResponse.json(
      {
        users,
        pagination: {
          page,
          limit,
          total,
          pages: Math.ceil(total / limit),
        },
      },
      { status: 200 },
    );
  } catch (error) {
    console.error("Get users error:", error);
    return NextResponse.json(
      { error: "Failed to fetch users" },
      { status: 500 },
    );
  }
}

// PUT - Update user status
export async function PUT(
  request: NextRequest,
  context?: { params?: { userId?: string } },
) {
  try {
    const admin = await checkAdminAccess(request);
    if (!admin) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = await request.json();
    const data = updateUserSchema.parse(body);

    const userId = context?.params?.userId || request.nextUrl.searchParams.get("userId");
    if (!userId) {
      return NextResponse.json({ error: "User ID is required" }, { status: 400 });
    }

    // Safety: an admin must not lock themselves out
    if (userId === admin.userId) {
      if (data.role && data.role !== "admin") {
        return NextResponse.json(
          { error: "You cannot remove your own admin role" },
          { status: 400 },
        );
      }
      if (data.status && data.status !== "active") {
        return NextResponse.json(
          { error: "You cannot suspend or ban your own account" },
          { status: 400 },
        );
      }
    }

    const user = await User.findByIdAndUpdate(userId, data, {
      new: true,
      runValidators: true,
    }).select("-password");

    if (!user) {
      return NextResponse.json({ error: "User not found" }, { status: 404 });
    }

    return NextResponse.json(
      {
        message: "User updated successfully",
        user,
      },
      { status: 200 },
    );
  } catch (error) {
    console.error("Update user error:", error);
    if (error instanceof z.ZodError) {
      return NextResponse.json(
        { error: "Validation failed", details: error.errors },
        { status: 400 },
      );
    }
    return NextResponse.json(
      { error: "Failed to update user" },
      { status: 500 },
    );
  }
}

// DELETE - Delete user
export async function DELETE(
  request: NextRequest,
  context?: { params?: { userId?: string } },
) {
  try {
    const admin = await checkAdminAccess(request);
    if (!admin) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const userId = context?.params?.userId || request.nextUrl.searchParams.get("userId");
    if (!userId) {
      return NextResponse.json({ error: "User ID is required" }, { status: 400 });
    }

    if (userId === admin.userId) {
      return NextResponse.json(
        { error: "You cannot delete your own account" },
        { status: 400 },
      );
    }

    const user = await User.findByIdAndDelete(userId);

    if (!user) {
      return NextResponse.json({ error: "User not found" }, { status: 404 });
    }

    return NextResponse.json(
      {
        message: "User deleted successfully",
      },
      { status: 200 },
    );
  } catch (error) {
    console.error("Delete user error:", error);
    return NextResponse.json(
      { error: "Failed to delete user" },
      { status: 500 },
    );
  }
}
