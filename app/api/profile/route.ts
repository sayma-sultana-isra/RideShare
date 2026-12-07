import { NextRequest, NextResponse } from "next/server";
import mongoose from "mongoose";
import { connectDB } from "@/lib/db";
import { User } from "@/lib/models/User";
import { Review } from "@/lib/models/Review";
import { Ride } from "@/lib/models/Ride";
import { Booking } from "@/lib/models/Booking";
import { requireAuth } from "@/lib/auth";
import { z } from "zod";

export const dynamic = "force-dynamic";

const updateProfileSchema = z.object({
  firstName: z.string().trim().min(1).max(50).optional(),
  lastName: z.string().trim().min(1).max(50).optional(),
  phone: z.string().trim().min(5).max(20).optional(),
  // data-URL avatar; ~400 KB cap keeps documents small
  profileImage: z.string().max(550_000).optional(),
  universityEmail: z.string().trim().max(120).optional(),
  bio: z.string().trim().max(280).optional(),
  majorAndYear: z.string().trim().max(80).optional(),
  emergencyContact: z
    .object({
      name: z.string(),
      phone: z.string(),
      relationship: z.string(),
    })
    .optional(),
  preferences: z
    .object({
      musicPreference: z.string().max(80).optional(),
      smokingAllowed: z.boolean().optional(),
      petsAllowed: z.boolean().optional(),
      chatsPreference: z.enum(["quiet", "chatty", "no-preference"]).optional(),
    })
    .optional(),
});

// GET - Get user profile (own = full, someone else's = public fields only)
export async function GET(
  request: NextRequest,
  context?: { params?: { userId?: string } },
) {
  try {
    const authUser = await requireAuth(request);
    if (!authUser) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    await connectDB();

    const requestedId =
      context?.params?.userId || request.nextUrl.searchParams.get("userId");
    const userId = requestedId || authUser.userId;
    const isSelf = userId === authUser.userId;

    if (!mongoose.isValidObjectId(userId)) {
      return NextResponse.json({ error: "User not found" }, { status: 404 });
    }

    const user = await User.findById(userId).select("-password");
    if (!user) {
      return NextResponse.json({ error: "User not found" }, { status: 404 });
    }

    const reviews = await Review.find({ revieweeId: userId })
      .populate("reviewerId", "firstName lastName profileImage")
      .sort({ createdAt: -1 })
      .limit(50);

    const [ridesOffered, ridesTaken] = await Promise.all([
      Ride.countDocuments({ driverId: userId, status: { $ne: "cancelled" } }),
      Booking.countDocuments({
        passengerId: userId,
        status: { $in: ["confirmed", "completed"] },
      }),
    ]);

    const stats = {
      ridesOffered,
      ridesTaken,
      reviewCount: reviews.length,
    };

    if (isSelf || authUser.role === "admin") {
      return NextResponse.json({ user, reviews, stats }, { status: 200 });
    }

    // Public view: no email, phone, student id, emergency contact, etc.
    return NextResponse.json(
      {
        user: {
          _id: user._id,
          firstName: user.firstName,
          lastName: user.lastName,
          profileImage: user.profileImage,
          rating: user.rating,
          rideCount: user.rideCount,
          bio: user.bio,
          verifiedStudentId: user.verifiedStudentId,
          createdAt: user.createdAt,
        },
        reviews,
        stats,
      },
      { status: 200 },
    );
  } catch (error) {
    console.error("Get profile error:", error);
    return NextResponse.json(
      { error: "Failed to fetch profile" },
      { status: 500 },
    );
  }
}

// PUT - Update own profile
export async function PUT(request: NextRequest) {
  try {
    const authUser = await requireAuth(request);
    if (!authUser) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = await request.json();
    const data = updateProfileSchema.parse(body);

    await connectDB();

    // Flatten nested objects into dot-notation so updating one preference
    // doesn't wipe the others.
    const $set: Record<string, unknown> = {};
    const { preferences, emergencyContact, ...flat } = data;
    for (const [k, v] of Object.entries(flat)) {
      if (v !== undefined) $set[k] = v;
    }
    if (preferences) {
      for (const [k, v] of Object.entries(preferences)) {
        if (v !== undefined) $set[`preferences.${k}`] = v;
      }
    }
    if (emergencyContact) {
      $set.emergencyContact = emergencyContact;
    }

    const user = await User.findByIdAndUpdate(
      authUser.userId,
      { $set },
      { new: true, runValidators: true },
    ).select("-password");

    if (!user) {
      return NextResponse.json({ error: "User not found" }, { status: 404 });
    }

    return NextResponse.json(
      {
        message: "Profile updated successfully",
        user,
      },
      { status: 200 },
    );
  } catch (error) {
    console.error("Update profile error:", error);
    if (error instanceof z.ZodError) {
      return NextResponse.json(
        { error: "Validation failed", details: error.errors },
        { status: 400 },
      );
    }
    return NextResponse.json(
      { error: "Failed to update profile" },
      { status: 500 },
    );
  }
}
