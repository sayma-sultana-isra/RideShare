import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { connectDB } from "@/lib/db";
import { Ride } from "@/lib/models/Ride";
import { User } from "@/lib/models/User";
import { rideSearchSchema } from "@/lib/safety";
import { requireAuth } from "@/lib/auth";
import { escapeRegex } from "@/lib/utils/regex";

export async function POST(request: NextRequest) {
  try {
    // Authenticate user
    const authUser = await requireAuth(request);
    if (!authUser) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const payload = await request.json();
    const parsed = rideSearchSchema.parse(payload);

    await connectDB();

    const user = await User.findById(authUser.userId);
    if (!user) {
      return NextResponse.json({ error: "User not found" }, { status: 404 });
    }

    if (!user.verifiedEmail || !user.verifiedStudentId) {
      return NextResponse.json(
        { error: "You must verify your email and student ID to search rides" },
        { status: 403 },
      );
    }

    const now = new Date();
    const query: any = {
      status: "active",
      "origin.address": { $regex: escapeRegex(parsed.origin.trim()), $options: "i" },
      "destination.address": {
        $regex: escapeRegex(parsed.destination.trim()),
        $options: "i",
      },
      availableSeats: { $gt: 0 },
      driverId: { $ne: String(user._id) }, // don't show my own rides
      pricePerSeat: {
        $gte: parsed.filters.priceRange[0],
        $lte: parsed.filters.priceRange[1],
      },
      driverRating: { $gte: parsed.filters.driverRating },
      // only rides that haven't left yet (small grace period)
      departureTime: { $gte: new Date(now.getTime() - 15 * 60 * 1000) },
    };

    if (parsed.filters.luggageSpace) {
      query["rules.luggage"] = true;
    }

    // Optional date filter
    if (parsed.date) {
      const dayStart = new Date(parsed.date);
      if (Number.isNaN(dayStart.getTime())) {
        return NextResponse.json({ error: "Invalid date" }, { status: 400 });
      }
      const dayEnd = new Date(dayStart);
      dayEnd.setDate(dayEnd.getDate() + 1);
      query.departureTime = {
        $gte: dayStart > now ? dayStart : query.departureTime.$gte,
        $lt: dayEnd,
      };
    }

    // ---- Gender policy, enforced from the user's REAL gender ----
    // Rides this user is actually allowed to book:
    //  - "any" rides: everyone
    //  - "women_only": only female users
    //  - "same_gender_only": only users whose gender matches the driver's
    const eligible: any[] = [{ genderPolicy: "any" }];
    if (user.gender === "female") {
      eligible.push({ genderPolicy: "women_only" });
    }
    eligible.push({ genderPolicy: "same_gender_only", driverGender: user.gender });

    // What the user asked to see
    let requested: any;
    if (parsed.safety.genderPolicy === "women_only") {
      requested = { genderPolicy: "women_only" };
    } else if (parsed.safety.genderPolicy === "same_gender_only") {
      requested = { genderPolicy: "same_gender_only" };
    } else {
      requested = {};
    }
    query.$and = [{ $or: eligible }, requested];

    const rides = await Ride.find(query)
      .populate("driverId", "firstName lastName rating profileImage")
      .sort({ departureTime: 1 })
      .limit(50);

    const results = rides.map((ride) => {
      const driver: any = ride.driverId;
      return {
        id: ride._id,
        origin: ride.origin.address,
        destination: ride.destination.address,
        departureTime: ride.departureTime,
        estimatedArrivalTime: ride.estimatedArrivalTime,
        pricePerSeat: ride.pricePerSeat,
        availableSeats: ride.availableSeats,
        totalSeats: ride.totalSeats,
        driver: {
          id: driver?._id || ride.driverId,
          name: ride.driverName || `${driver?.firstName ?? ""} ${driver?.lastName ?? ""}`.trim(),
          rating: typeof ride.driverRating === "number" ? ride.driverRating : driver?.rating ?? 5,
        },
        safety: {
          genderPolicy: ride.genderPolicy,
        },
        amenities: ride.amenities,
        rules: ride.rules,
      };
    });

    return NextResponse.json({ results }, { status: 200 });
  } catch (error) {
    console.error("Search error:", error);
    if (error instanceof z.ZodError) {
      return NextResponse.json(
        { error: "Invalid search request", details: error.errors },
        { status: 400 },
      );
    }
    return NextResponse.json({ error: "Search failed" }, { status: 500 });
  }
}
