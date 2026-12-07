import { NextRequest, NextResponse } from "next/server";
import { connectDB } from "@/lib/db";
import { Ride } from "@/lib/models/Ride";
import { User } from "@/lib/models/User";
import { Booking } from "@/lib/models/Booking";
import { requireAuth } from "@/lib/auth";
import { z } from "zod";
import mongoose from "mongoose";
import { cancelAllBookingsForRide, completeBookingsForRide } from "@/lib/rideActions";

const createRideSchema = z.object({
  origin: z.object({
    address: z.string().trim().min(2).max(200),
    latitude: z.number().min(-90).max(90),
    longitude: z.number().min(-180).max(180),
  }),
  destination: z.object({
    address: z.string().trim().min(2).max(200),
    latitude: z.number().min(-90).max(90),
    longitude: z.number().min(-180).max(180),
  }),
  departureTime: z.string().refine((v) => !Number.isNaN(new Date(v).getTime()), {
    message: "Invalid departure time",
  }),
  totalSeats: z.number().min(1).max(8),
  pricePerSeat: z.number().min(0),
  genderPolicy: z.enum(["any", "women_only", "same_gender_only"]),
  amenities: z
    .object({
      airConditioning: z.boolean().optional(),
      aux: z.boolean().optional(),
      charger: z.boolean().optional(),
      wifi: z.boolean().optional(),
    })
    .optional(),
  rules: z
    .object({
      smokingAllowed: z.boolean().optional(),
      petsAllowed: z.boolean().optional(),
      luggage: z.boolean().optional(),
    })
    .optional(),
  notes: z.string().max(500).optional(),
});

const updateRideStatusSchema = z.object({
  rideId: z.string().min(1),
  status: z.enum(["active", "completed", "cancelled"]),
});

// GET - Get ride details
export async function GET(
  request: NextRequest,
  context?: { params?: { rideId?: string } },
) {
  try {
    const authUser = await requireAuth(request);
    if (!authUser) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    await connectDB();

    const rideId = context?.params?.rideId || request.nextUrl.searchParams.get("rideId");

    if (!rideId) {
      return NextResponse.json(
        { error: "Ride ID is required" },
        { status: 400 },
      );
    }

    if (!mongoose.isValidObjectId(rideId)) {
      return NextResponse.json({ error: "Ride not found" }, { status: 404 });
    }

    const ride = await Ride.findById(rideId).populate(
      "driverId",
      "firstName lastName rating profileImage",
    );

    if (!ride) {
      return NextResponse.json({ error: "Ride not found" }, { status: 404 });
    }

    // Booking details (passenger ids, prices) are only for the driver / admin
    const driverRef: any = ride.driverId;
    const driverIdStr = (driverRef?._id || driverRef)?.toString();
    const payload: any = ride.toObject();
    if (driverIdStr !== authUser.userId && authUser.role !== "admin") {
      delete payload.bookings;
      delete payload.passengers;
    }

    return NextResponse.json(payload, { status: 200 });
  } catch (error) {
    console.error("Get ride error:", error);
    return NextResponse.json(
      { error: "Failed to fetch ride" },
      { status: 500 },
    );
  }
}

// POST - Create a new ride
export async function POST(request: NextRequest) {
  try {
    const authUser = await requireAuth(request);
    if (!authUser) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = await request.json();
    const data = createRideSchema.parse(body);

    await connectDB();

    // Get driver details
    const driver = await User.findById(authUser.userId);
    if (!driver) {
      return NextResponse.json({ error: "User not found" }, { status: 404 });
    }

    // Dynamically upgrade a passenger to driver. Never touch admins
    // (previously an admin posting a ride was silently demoted to driver).
    if (driver.role === "passenger") {
      driver.role = "driver";
      await driver.save();
    }

    const departure = new Date(data.departureTime);
    if (departure.getTime() < Date.now() - 5 * 60 * 1000) {
      return NextResponse.json(
        { error: "Departure time must be in the future" },
        { status: 400 },
      );
    }

    // Create ride
    const ride = new Ride({
      driverId: authUser.userId,
      driverName: `${driver.firstName} ${driver.lastName}`,
      driverGender: driver.gender,
      driverRating: driver.rating,
      vehicleInfo: {
        make: "",
        model: "",
        year: new Date().getFullYear(),
        color: "",
        licensePlate: "",
      },
      origin: {
        address: data.origin.address,
        coordinates: {
          latitude: data.origin.latitude,
          longitude: data.origin.longitude,
        },
      },
      destination: {
        address: data.destination.address,
        coordinates: {
          latitude: data.destination.latitude,
          longitude: data.destination.longitude,
        },
      },
      departureTime: departure,
      totalSeats: data.totalSeats,
      availableSeats: data.totalSeats,
      pricePerSeat: data.pricePerSeat,
      genderPolicy: data.genderPolicy,
      amenities: data.amenities || {},
      rules: data.rules || {},
      notes: data.notes,
      status: "active",
      passengers: [],
      bookings: [],
    });

    await ride.save();

    return NextResponse.json(
      {
        message: "Ride created successfully",
        ride,
      },
      { status: 201 },
    );
  } catch (error) {
    console.error("Create ride error:", error);
    if (error instanceof z.ZodError) {
      return NextResponse.json(
        { error: "Validation failed", details: error.errors },
        { status: 400 },
      );
    }
    return NextResponse.json(
      { error: "Failed to create ride" },
      { status: 500 },
    );
  }
}

export async function PUT(request: NextRequest) {
  try {
    const authUser = await requireAuth(request);
    if (!authUser) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = await request.json();
    const { rideId, status } = updateRideStatusSchema.parse(body);

    await connectDB();

    if (!mongoose.isValidObjectId(rideId)) {
      return NextResponse.json({ error: "Ride not found or unauthorized" }, { status: 404 });
    }

    const existing = await Ride.findOne({ _id: rideId, driverId: authUser.userId });
    if (!existing) {
      return NextResponse.json({ error: "Ride not found or unauthorized" }, { status: 404 });
    }

    // Finished rides cannot be reopened
    if (existing.status !== "active" && status !== existing.status) {
      return NextResponse.json(
        { error: `A ${existing.status} ride cannot be changed to ${status}` },
        { status: 400 },
      );
    }

    existing.status = status;
    await existing.save();

    if (status === "cancelled") {
      await cancelAllBookingsForRide(rideId);
    } else if (status === "completed") {
      await completeBookingsForRide(rideId);
    }

    return NextResponse.json(
      { message: "Ride status updated successfully", ride: existing },
      { status: 200 },
    );
  } catch (error) {
    console.error("Update ride error:", error);
    if (error instanceof z.ZodError) {
      return NextResponse.json(
        { error: "Validation failed", details: error.errors },
        { status: 400 },
      );
    }
    return NextResponse.json(
      { error: "Failed to update ride status" },
      { status: 500 },
    );
  }
}
