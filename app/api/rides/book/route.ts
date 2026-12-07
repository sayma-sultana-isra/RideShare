import { NextRequest, NextResponse } from "next/server";
import mongoose from "mongoose";
import { z } from "zod";
import { connectDB } from "@/lib/db";
import { Ride } from "@/lib/models/Ride";
import { User } from "@/lib/models/User";
import { Booking } from "@/lib/models/Booking";
import { enforceGenderPolicy, rideBookingSchema } from "@/lib/safety";
import { requireAuth } from "@/lib/auth";

export async function POST(request: NextRequest) {
  try {
    // Authenticate first
    const authUser = await requireAuth(request);
    if (!authUser) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const payload = await request.json();
    const parsed = rideBookingSchema.parse(payload);

    await connectDB();

    if (!mongoose.isValidObjectId(parsed.rideId)) {
      return NextResponse.json({ error: "Ride not found" }, { status: 404 });
    }

    const user = await User.findById(authUser.userId);
    if (!user) {
      return NextResponse.json({ error: "User not found" }, { status: 404 });
    }

    if (!user.verifiedEmail || !user.verifiedStudentId) {
      return NextResponse.json(
        { error: "You must verify your email and student ID to book rides" },
        { status: 403 },
      );
    }

    const ride = await Ride.findById(parsed.rideId);
    if (!ride) {
      return NextResponse.json({ error: "Ride not found" }, { status: 404 });
    }

    if (ride.status !== "active") {
      return NextResponse.json(
        { error: "This ride is no longer available" },
        { status: 400 },
      );
    }

    if (new Date(ride.departureTime).getTime() < Date.now() - 15 * 60 * 1000) {
      return NextResponse.json(
        { error: "This ride has already departed" },
        { status: 400 },
      );
    }

    // Drivers cannot book their own ride
    if (ride.driverId.toString() === String(user._id)) {
      return NextResponse.json(
        { error: "You cannot book your own ride" },
        { status: 400 },
      );
    }

    // One live booking per passenger per ride
    const alreadyBooked = await Booking.exists({
      rideId: parsed.rideId,
      passengerId: String(user._id),
      status: { $in: ["confirmed", "pending"] },
    });
    if (alreadyBooked) {
      return NextResponse.json(
        { error: "You have already booked this ride" },
        { status: 400 },
      );
    }

    // Re-check gender policy at booking time (throws on violation)
    try {
      enforceGenderPolicy(
        {
          userId: String(user._id),
          verifiedEmail: user.verifiedEmail,
          verifiedStudentId: user.verifiedStudentId,
          gender: user.gender,
        },
        {
          driverId: ride.driverId.toString(),
          driverGender: ride.driverGender,
          genderPolicy: ride.genderPolicy,
        },
      );
    } catch (policyError) {
      return NextResponse.json(
        {
          error:
            policyError instanceof Error
              ? policyError.message
              : "You are not eligible to book this ride",
        },
        { status: 403 },
      );
    }

    // Atomically reserve the seats. Two people booking the last seat at the
    // same time can no longer both succeed (the old read-then-save could).
    const reserved = await Ride.findOneAndUpdate(
      {
        _id: ride._id,
        status: "active",
        availableSeats: { $gte: parsed.passengerCount },
      },
      { $inc: { availableSeats: -parsed.passengerCount } },
      { new: true },
    );
    if (!reserved) {
      return NextResponse.json(
        { error: "Not enough available seats" },
        { status: 400 },
      );
    }

    const totalPrice = ride.pricePerSeat * parsed.passengerCount;

    try {
      const booking = await Booking.create({
        rideId: parsed.rideId,
        passengerId: String(user._id),
        driverId: ride.driverId.toString(),
        passengerCount: parsed.passengerCount,
        totalPrice,
        status: "confirmed",
        paymentStatus: "pending", // no payment gateway yet: pay the driver directly
        seatNumbers: parsed.seatNumber ? [parsed.seatNumber] : [],
      });

      await Ride.updateOne(
        { _id: ride._id },
        {
          $addToSet: { passengers: String(user._id) },
          $push: { bookings: booking._id },
        },
      );

      await User.updateOne({ _id: user._id }, { $inc: { rideCount: 1 } });

      return NextResponse.json(
        {
          bookingId: booking._id,
          rideId: parsed.rideId,
          status: "confirmed",
          totalPrice,
          message: "Booking confirmed successfully",
        },
        { status: 201 },
      );
    } catch (saveError) {
      // Put the seats back if the booking could not be saved
      await Ride.updateOne(
        { _id: ride._id },
        { $inc: { availableSeats: parsed.passengerCount } },
      );
      throw saveError;
    }
  } catch (error) {
    console.error("Booking error:", error);
    if (error instanceof z.ZodError) {
      return NextResponse.json(
        { error: "Invalid booking request", details: error.errors },
        { status: 400 },
      );
    }
    return NextResponse.json({ error: "Booking failed" }, { status: 500 });
  }
}
