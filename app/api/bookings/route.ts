import { NextRequest, NextResponse } from "next/server";
import { connectDB } from "@/lib/db";
import { Booking } from "@/lib/models/Booking";
import { User } from "@/lib/models/User";
import { requireAuth } from "@/lib/auth";
import { z } from "zod";
import mongoose from "mongoose";
import { cancelBookingAndRefund } from "@/lib/rideActions";

const updateBookingSchema = z.object({
  status: z.enum(["completed", "cancelled"]).optional(),
  paymentStatus: z
    .enum(["pending", "completed", "failed", "refunded"])
    .optional(),
  cancellationReason: z.string().max(300).optional(),
});

// GET - Get booking details
export async function GET(
  request: NextRequest,
  context?: { params?: { bookingId?: string } },
) {
  try {
    const authUser = await requireAuth(request);
    if (!authUser) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    await connectDB();

    const bookingId = context?.params?.bookingId || request.nextUrl.searchParams.get("bookingId");

    if (!bookingId) {
      // Get all bookings for current user
      const bookings = await Booking.find({
        $or: [{ passengerId: authUser.userId }, { driverId: authUser.userId }],
      })
        .limit(200)
        .populate("rideId")
        .populate("passengerId", "firstName lastName profileImage")
        .populate("driverId", "firstName lastName profileImage")
        .sort({ createdAt: -1 });

      return NextResponse.json({ bookings }, { status: 200 });
    }

    if (!mongoose.isValidObjectId(bookingId)) {
      return NextResponse.json({ error: "Booking not found" }, { status: 404 });
    }

    const booking = await Booking.findById(bookingId)
      .populate("rideId")
      .populate("passengerId", "firstName lastName profileImage")
      .populate("driverId", "firstName lastName profileImage");

    if (!booking) {
      return NextResponse.json({ error: "Booking not found" }, { status: 404 });
    }

    // passengerId / driverId are populated documents here, so compare _id
    const passengerRef: any = booking.passengerId;
    const driverRef: any = booking.driverId;
    const passengerIdStr = (passengerRef?._id || passengerRef)?.toString();
    const driverIdStr = (driverRef?._id || driverRef)?.toString();
    if (passengerIdStr !== authUser.userId && driverIdStr !== authUser.userId) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 403 });
    }

    return NextResponse.json(booking, { status: 200 });
  } catch (error) {
    console.error("Get booking error:", error);
    return NextResponse.json(
      { error: "Failed to fetch booking" },
      { status: 500 },
    );
  }
}

// PUT - Update booking status
export async function PUT(
  request: NextRequest,
  context?: { params?: { bookingId?: string } },
) {
  try {
    const authUser = await requireAuth(request);
    if (!authUser) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = await request.json();
    const data = updateBookingSchema.parse(body);

    await connectDB();

    const bookingId = context?.params?.bookingId || request.nextUrl.searchParams.get("bookingId");
    if (!bookingId) {
      return NextResponse.json({ error: "Booking ID is required" }, { status: 400 });
    }

    if (!mongoose.isValidObjectId(bookingId)) {
      return NextResponse.json({ error: "Booking not found" }, { status: 404 });
    }

    const booking = await Booking.findById(bookingId);
    if (!booking) {
      return NextResponse.json({ error: "Booking not found" }, { status: 404 });
    }

    const isPassenger = booking.passengerId.toString() === authUser.userId;
    const isDriver = booking.driverId.toString() === authUser.userId;
    if (!isPassenger && !isDriver) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 403 });
    }

    if (data.paymentStatus && !isDriver) {
      return NextResponse.json(
        { error: "Only the driver can change the payment status" },
        { status: 403 },
      );
    }

    if (data.status) {
      if (booking.status === "cancelled" || booking.status === "completed") {
        return NextResponse.json(
          { error: `This booking is already ${booking.status}` },
          { status: 400 },
        );
      }

      if (data.status === "completed") {
        if (!isDriver) {
          return NextResponse.json(
            { error: "Only the driver can mark a booking as completed" },
            { status: 403 },
          );
        }
        booking.status = "completed";
        booking.completedAt = new Date();
      } else if (data.status === "cancelled") {
        // Refunds the seats exactly once
        await cancelBookingAndRefund(booking, data.cancellationReason);
      }
    }

    if (data.paymentStatus) {
      booking.paymentStatus = data.paymentStatus;
    }

    await booking.save();

    return NextResponse.json(
      {
        message: "Booking updated successfully",
        booking,
      },
      { status: 200 },
    );
  } catch (error) {
    console.error("Update booking error:", error);
    if (error instanceof z.ZodError) {
      return NextResponse.json(
        { error: "Validation failed", details: error.errors },
        { status: 400 },
      );
    }
    return NextResponse.json(
      { error: "Failed to update booking" },
      { status: 500 },
    );
  }
}

// DELETE - Cancel booking
export async function DELETE(
  request: NextRequest,
  context?: { params?: { bookingId?: string } },
) {
  try {
    const authUser = await requireAuth(request);
    if (!authUser) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    await connectDB();

    const bookingId = context?.params?.bookingId || request.nextUrl.searchParams.get("bookingId");
    if (!bookingId) {
      return NextResponse.json({ error: "Booking ID is required" }, { status: 400 });
    }

    if (!mongoose.isValidObjectId(bookingId)) {
      return NextResponse.json({ error: "Booking not found" }, { status: 404 });
    }

    const booking = await Booking.findById(bookingId);
    if (!booking) {
      return NextResponse.json({ error: "Booking not found" }, { status: 404 });
    }

    if (
      booking.passengerId.toString() !== authUser.userId &&
      booking.driverId.toString() !== authUser.userId
    ) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 403 });
    }

    if (booking.status === "completed") {
      return NextResponse.json(
        { error: "A completed booking cannot be cancelled" },
        { status: 400 },
      );
    }

    // No-op (no double refund) if it was already cancelled
    await cancelBookingAndRefund(booking);

    return NextResponse.json(
      {
        message: "Booking cancelled successfully",
      },
      { status: 200 },
    );
  } catch (error) {
    console.error("Delete booking error:", error);
    return NextResponse.json(
      { error: "Failed to cancel booking" },
      { status: 500 },
    );
  }
}
