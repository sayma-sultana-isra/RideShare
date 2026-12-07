import { Ride } from "@/lib/models/Ride";
import { Booking } from "@/lib/models/Booking";

/**
 * Cancel a single booking exactly once and give its seats back to the ride.
 * Returns false when the booking was already cancelled (no double refund).
 */
export async function cancelBookingAndRefund(
  booking: any,
  reason?: string,
): Promise<boolean> {
  if (booking.status === "cancelled") return false;

  booking.status = "cancelled";
  booking.cancelledAt = new Date();
  booking.paymentStatus =
    booking.paymentStatus === "completed" ? "refunded" : booking.paymentStatus;
  if (reason) booking.cancellationReason = reason;
  await booking.save();

  const ride = await Ride.findById(booking.rideId);
  if (ride) {
    ride.availableSeats = Math.min(
      ride.totalSeats,
      ride.availableSeats + booking.passengerCount,
    );

    // Only drop the passenger if they have no other live booking on this ride
    const stillBooked = await Booking.exists({
      rideId: booking.rideId,
      passengerId: booking.passengerId,
      status: { $in: ["confirmed", "pending"] },
      _id: { $ne: booking._id },
    });
    if (!stillBooked) {
      ride.passengers = ride.passengers.filter(
        (p: any) => p.toString() !== booking.passengerId.toString(),
      );
    }
    await ride.save();
  }
  return true;
}

/** When a ride is cancelled, cancel every live booking on it. */
export async function cancelAllBookingsForRide(rideId: string) {
  const bookings = await Booking.find({
    rideId,
    status: { $in: ["confirmed", "pending"] },
  });
  for (const b of bookings) {
    b.status = "cancelled";
    b.cancelledAt = new Date();
    b.cancellationReason = "Ride was cancelled";
    if (b.paymentStatus === "completed") b.paymentStatus = "refunded";
    await b.save();
  }
  const ride = await Ride.findById(rideId);
  if (ride) {
    ride.passengers = [];
    ride.availableSeats = ride.totalSeats;
    await ride.save();
  }
}

/** When a ride is completed, mark its confirmed bookings completed. */
export async function completeBookingsForRide(rideId: string) {
  await Booking.updateMany(
    { rideId, status: "confirmed" },
    { $set: { status: "completed", completedAt: new Date() } },
  );
}
