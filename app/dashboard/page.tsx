"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import {
  Car,
  Search,
  Plus,
  History,
  BarChart2,
  MessageSquare,
  Calendar,
  Send,
  X,
  Shield,
} from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";
import BottomNav from "@/components/BottomNav";
import Header from "@/components/Header";
import SkeletonCard from "@/components/SkeletonCard";
import { useAuth } from "@/hooks/useAuth";
import { fetchClient } from "@/lib/api";
import { useToast } from "@/hooks/useToast";
import { formatDeparture } from "@/lib/utils/format";

export default function DashboardPage() {
  const router = useRouter();
  const { user, token, isLoading } = useAuth(true);
  const { showToast } = useToast();

  const [loadingRides, setLoadingRides] = useState(true);
  // each entry: { ride, role: "driver" | "passenger", booking?: any }
  const [entries, setEntries] = useState<any[]>([]);
  const [view, setView] = useState<"upcoming" | "history">("upcoming");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  // Chat modal state (local only: messages are not stored on the server yet)
  const [chatWith, setChatWith] = useState<string | null>(null);
  const [chatMessage, setChatMessage] = useState("");
  const [chatMessages, setChatMessages] = useState<
    { text: string; mine: boolean }[]
  >([]);

  useEffect(() => {
    if (!token) return;
    let cancelled = false;

    async function getMyRides() {
      try {
        const [rideData, bookingData] = await Promise.all([
          fetchClient("/api/rides/my-rides"),
          fetchClient("/api/bookings").catch(() => ({ bookings: [] })),
        ]);

        const myId = user?.id;
        const bookings: any[] = bookingData.bookings || [];
        const bookingByRide = new Map<string, any>();
        bookings.forEach((b) => {
          const pid = b.passengerId?._id || b.passengerId;
          const rid = b.rideId?._id || b.rideId;
          if (pid === myId && b.status !== "cancelled") {
            bookingByRide.set(String(rid), b);
          }
        });

        const list = [
          ...(rideData.driving || []).map((ride: any) => ({
            ride,
            role: "driver",
          })),
          ...(rideData.booked || []).map((ride: any) => ({
            ride,
            role: "passenger",
            booking: bookingByRide.get(String(ride._id)),
          })),
        ];
        list.sort(
          (a: any, b: any) =>
            new Date(a.ride.departureTime).getTime() -
            new Date(b.ride.departureTime).getTime(),
        );
        if (!cancelled) setEntries(list);
      } catch (err: any) {
        console.error(err);
        if (!cancelled) showToast(err.message || "Failed to load rides", "error");
      } finally {
        if (!cancelled) setLoadingRides(false);
      }
    }

    getMyRides();
    return () => {
      cancelled = true;
    };
  }, [token, user?.id, reloadKey, showToast]);

  const now = Date.now();
  const GRACE_MS = 3 * 60 * 60 * 1000; // a ride is "current" for 3h after departure
  const isLive = (e: any) =>
    e.ride.status === "active" &&
    new Date(e.ride.departureTime).getTime() > now - GRACE_MS;

  const liveEntries = entries.filter(isLive);
  const historyEntries = entries
    .filter((e) => !isLive(e))
    .sort(
      (a, b) =>
        new Date(b.ride.departureTime).getTime() -
        new Date(a.ride.departureTime).getTime(),
    );

  // "Active now": a live ride leaving within the next hour or already started
  const activeEntry =
    liveEntries.find(
      (e) => new Date(e.ride.departureTime).getTime() <= now + 60 * 60 * 1000,
    ) || null;
  const upcomingEntries = liveEntries.filter((e) => e !== activeEntry);
  const shownEntries = view === "history" ? historyEntries : upcomingEntries;

  const handleCancel = async (entry: any) => {
    const isDriver = entry.role === "driver";
    const msg = isDriver
      ? "Cancel this ride? All passengers' bookings will be cancelled."
      : "Cancel your booking for this ride?";
    if (!confirm(msg)) return;

    setBusyId(entry.ride._id);
    try {
      if (isDriver) {
        await fetchClient("/api/rides", {
          method: "PUT",
          body: JSON.stringify({ rideId: entry.ride._id, status: "cancelled" }),
        });
      } else if (entry.booking) {
        await fetchClient(`/api/bookings?bookingId=${entry.booking._id}`, {
          method: "DELETE",
        });
      } else {
        throw new Error("Booking not found");
      }
      showToast(isDriver ? "Ride cancelled" : "Booking cancelled", "success");
      setReloadKey((k) => k + 1);
    } catch (err: any) {
      showToast(err.message || "Could not cancel", "error");
    } finally {
      setBusyId(null);
    }
  };

  const handleSendMessage = (e: React.FormEvent) => {
    e.preventDefault();
    if (!chatMessage.trim()) return;
    setChatMessages([...chatMessages, { text: chatMessage.trim(), mine: true }]);
    setChatMessage("");
  };

  if (isLoading) {
    return (
      <div className="mobile-shell bg-white p-6 flex flex-col justify-center items-center h-screen">
        <LoaderSpinner />
      </div>
    );
  }

  const firstName = user?.firstName || "Student";

  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.35 }}
      className="mobile-shell"
    >
      <Header showNotification />

      <div className="scroll-container bg-[#F5F4F0] flex flex-col">
        {/* Welcome greeting */}
        <section className="px-5 pt-6 pb-4 bg-white mb-2">
          <p className="text-xs text-gray-400 font-bold uppercase tracking-wider mb-1">
            Welcome back, {firstName}
          </p>
          <h1 className="text-2xl font-black text-gray-900 leading-tight">
            Your Academic <br />
            <span className="text-brand">Journey Today.</span>
          </h1>
        </section>

        {/* Switch to Admin Dashboard for Admin Users */}
        {user?.role === "admin" && (
          <section className="px-4 py-2 bg-white mb-2">
            <motion.button
              whileTap={{ scale: 0.96 }}
              onClick={() => router.push("/admin")}
              className="w-full bg-gray-900 hover:bg-gray-800 text-white font-bold text-xs uppercase tracking-wider py-3.5 rounded-2xl shadow-sm transition-colors flex items-center justify-center gap-2"
            >
              <Shield size={14} className="text-brand" strokeWidth={2.5} />
              Switch to Admin Console
            </motion.button>
          </section>
        )}

        {/* Quick Actions grid (2x2) */}
        <section className="px-4 py-4 bg-white mb-2">
          <div className="grid grid-cols-2 gap-3">
            {/* Offer Ride */}
            <motion.div
              whileTap={{ scale: 0.96 }}
              onClick={() => router.push("/post")}
              className="bg-brand hover:bg-brand-dark p-5 rounded-2xl cursor-pointer text-white flex flex-col justify-between h-28 shadow-sm transition-colors"
            >
              <Plus size={24} className="text-white" strokeWidth={2.5} />
              <span className="text-[11px] font-black tracking-widest uppercase">
                OFFER RIDE
              </span>
            </motion.div>

            {/* Find Ride */}
            <motion.div
              whileTap={{ scale: 0.96 }}
              onClick={() => router.push("/search")}
              className="bg-gray-150 hover:bg-gray-200 p-5 rounded-2xl cursor-pointer text-gray-800 flex flex-col justify-between h-28 shadow-sm transition-colors"
              style={{ backgroundColor: "#E5E7EB" }}
            >
              <Search size={22} className="text-gray-600" />
              <span className="text-[11px] font-black tracking-widest uppercase text-gray-600">
                FIND RIDE
              </span>
            </motion.div>

            {/* History */}
            <motion.div
              whileTap={{ scale: 0.96 }}
              onClick={() => setView("history")}
              className="bg-gray-150 hover:bg-gray-200 p-5 rounded-2xl cursor-pointer text-gray-800 flex flex-col justify-between h-28 shadow-sm transition-colors"
              style={{ backgroundColor: "#E5E7EB" }}
            >
              <History size={22} className="text-gray-600" />
              <span className="text-[11px] font-black tracking-widest uppercase text-gray-600">
                HISTORY
              </span>
            </motion.div>

            {/* Stats */}
            <motion.div
              whileTap={{ scale: 0.96 }}
              onClick={() => router.push("/profile")} // Route stats to profile / vehicle details
              className="p-5 rounded-2xl cursor-pointer text-white flex flex-col justify-between h-28 shadow-sm"
              style={{ backgroundColor: "#F28B6E" }} // salmon/orange
            >
              <BarChart2 size={22} className="text-white" />
              <span className="text-[11px] font-black tracking-widest uppercase text-white">
                STATS
              </span>
            </motion.div>
          </div>
        </section>

        {/* Pro Tip card */}
        <section className="mx-4 my-2">
          <div className="rs-card p-4 bg-white flex items-start gap-3 border border-gray-100">
            <span className="inline-block text-[9px] font-black bg-gray-900 text-white px-2 py-0.5 rounded-full uppercase tracking-wider mt-0.5">
              PRO TIP
            </span>
            <p className="text-xs font-semibold text-gray-600 leading-snug">
              Sharing a ride splits fuel costs and takes cars off campus roads. Post a ride to start saving.
            </p>
          </div>
        </section>

        {/* My Rides section */}
        <section className="px-4 py-2 flex-1">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-base font-black text-gray-900 uppercase tracking-wider">
              {view === "history" ? "Ride History" : "My Upcoming Rides"}
            </h2>
            <button
              onClick={() => setView(view === "history" ? "upcoming" : "history")}
              className="text-xs font-bold text-brand hover:underline"
            >
              {view === "history" ? "Back to Upcoming" : "View History"}
            </button>
          </div>

          {loadingRides ? (
            <SkeletonCard type="dashboard" />
          ) : view === "upcoming" && !activeEntry && upcomingEntries.length === 0 ? (
            /* Empty state */
            <div className="flex flex-col items-center text-center justify-center p-8 bg-white border border-gray-100 rounded-3xl min-h-[200px]">
              <div className="w-14 h-14 bg-red-50 text-brand rounded-full flex items-center justify-center mb-4">
                <Car size={26} />
              </div>
              <h3 className="text-sm font-bold text-gray-800">No upcoming rides.</h3>
              <p className="text-[11px] text-gray-500 mt-1 max-w-[200px]">
                Find a match or post your offer to connect with other campus members.
              </p>
              <div className="flex gap-2.5 mt-4">
                <button
                  onClick={() => router.push("/search")}
                  className="rs-btn-outline px-4 py-2 min-h-0 text-xs rounded-xl"
                >
                  Find Ride
                </button>
                <button
                  onClick={() => router.push("/post")}
                  className="rs-btn px-4 py-2 min-h-0 text-xs rounded-xl"
                >
                  Post Ride
                </button>
              </div>
            </div>
          ) : view === "history" && shownEntries.length === 0 ? (
            <div className="flex flex-col items-center text-center justify-center p-8 bg-white border border-gray-100 rounded-3xl min-h-[160px]">
              <History size={26} className="text-gray-300 mb-3" />
              <h3 className="text-sm font-bold text-gray-800">No past rides yet.</h3>
            </div>
          ) : (
            <div className="space-y-4">
              {/* Active Ride Card */}
              {view === "upcoming" && activeEntry && (
                <div className="rs-card p-4 border-l-4 border-brand bg-white relative">
                  <div className="flex items-start justify-between mb-3">
                    <div className="flex items-center gap-2">
                      <div className="bg-brand/10 text-brand rounded-lg px-2 py-0.5 text-[9px] font-black uppercase tracking-wider">
                        {new Date(activeEntry.ride.departureTime).getTime() > now
                          ? "LEAVING SOON"
                          : "IN PROGRESS"}
                      </div>
                      <span className="text-sm font-bold text-gray-900 truncate max-w-[150px]">
                        {(activeEntry.ride.origin?.address || "").split(",")[0]} Route
                      </span>
                    </div>
                    <span className="text-lg font-black text-gray-900">
                      {new Date(activeEntry.ride.departureTime).toLocaleTimeString([], {
                        hour: "2-digit",
                        minute: "2-digit",
                      })}
                    </span>
                  </div>

                  <div className="text-xs text-gray-600 pl-1 space-y-2 mb-4">
                    <div className="flex items-center gap-2">
                      <span className="w-2 h-2 rounded-full bg-brand" />
                      <span className="font-semibold text-gray-800 truncate">
                        {activeEntry.ride.origin?.address}
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="w-2 h-2 rounded-full bg-gray-400" />
                      <span className="font-semibold text-gray-800 truncate">
                        {activeEntry.ride.destination?.address}
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2.5">
                      <div className="w-9 h-9 rounded-full bg-brand text-white flex items-center justify-center font-bold text-sm">
                        {(activeEntry.ride.driverName || "D")[0].toUpperCase()}
                      </div>
                      <div>
                        <p className="text-xs font-bold text-gray-800">
                          {activeEntry.role === "driver"
                            ? "You're driving"
                            : activeEntry.ride.driverName}
                        </p>
                        <p className="text-[10px] text-gray-400">
                          {activeEntry.role === "driver"
                            ? `${activeEntry.ride.totalSeats - activeEntry.ride.availableSeats} of ${activeEntry.ride.totalSeats} seats booked`
                            : "Your driver"}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <motion.button
                        whileTap={{ scale: 0.96 }}
                        onClick={() => router.push("/status")}
                        className="flex items-center gap-1.5 border border-gray-200 px-3 py-1.5 text-[10px] font-black rounded-lg text-gray-600 hover:bg-gray-50 transition-colors uppercase tracking-wider"
                      >
                        TRACK
                      </motion.button>
                      {activeEntry.role === "passenger" && (
                        <motion.button
                          whileTap={{ scale: 0.96 }}
                          onClick={() => {
                            setChatWith(activeEntry.ride.driverName || "Driver");
                            setChatMessages([]);
                          }}
                          className="flex items-center gap-1.5 border border-gray-200 px-3 py-1.5 text-[10px] font-black rounded-lg text-gray-600 hover:bg-gray-50 transition-colors uppercase tracking-wider"
                        >
                          <MessageSquare size={12} />
                          MESSAGE
                        </motion.button>
                      )}
                    </div>
                  </div>

                  <button
                    onClick={() => handleCancel(activeEntry)}
                    disabled={busyId === activeEntry.ride._id}
                    className="mt-3 text-[10px] font-black uppercase tracking-wider text-gray-400 hover:text-brand disabled:opacity-50"
                  >
                    {activeEntry.role === "driver" ? "Cancel ride" : "Cancel booking"}
                  </button>
                </div>
              )}

              {/* Ride cards */}
              {shownEntries.map((entry: any) => {
                const ride = entry.ride;
                const isLiveRide = isLive(entry);
                const badge = !isLiveRide
                  ? ride.status === "cancelled"
                    ? "CANCELLED"
                    : ride.status === "completed"
                      ? "COMPLETED"
                      : "PAST"
                  : entry.role === "driver"
                    ? "DRIVING"
                    : "BOOKED";
                const badgeClass =
                  badge === "CANCELLED"
                    ? "text-gray-500 bg-gray-100"
                    : "text-brand bg-brand/5";
                const booked = ride.totalSeats - ride.availableSeats;

                return (
                  <div key={ride._id} className="rs-card p-4 bg-white relative">
                    <div className="flex items-center justify-between mb-3">
                      <div className="flex items-center gap-2 text-xs font-bold text-gray-600">
                        <Calendar size={14} className="text-gray-400" />
                        <span>{formatDeparture(ride.departureTime)}</span>
                      </div>
                      <span
                        className={`text-[9px] font-black px-2 py-0.5 rounded-full uppercase tracking-wider ${badgeClass}`}
                      >
                        {badge}
                      </span>
                    </div>

                    <div className="flex items-center gap-4 mb-3">
                      <div className="flex-1 min-w-0">
                        <p className="text-[9px] text-gray-400 uppercase font-black tracking-wider mb-0.5">
                          From
                        </p>
                        <p className="text-xs font-bold text-gray-800 truncate">
                          {ride.origin?.address}
                        </p>
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="text-[9px] text-gray-400 uppercase font-black tracking-wider mb-0.5">
                          To
                        </p>
                        <p className="text-xs font-bold text-gray-800 truncate">
                          {ride.destination?.address}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center justify-between">
                      <span className="text-[10px] text-gray-400 font-bold uppercase tracking-wider">
                        {entry.role === "driver"
                          ? `${booked} / ${ride.totalSeats} seats booked`
                          : `Driver: ${ride.driverName || "—"}`}
                        {" · "}${Number(ride.pricePerSeat).toFixed(2)}
                      </span>
                      {isLiveRide && (
                        <button
                          onClick={() => handleCancel(entry)}
                          disabled={busyId === ride._id}
                          className="text-[10px] font-black uppercase tracking-wider text-gray-400 hover:text-brand disabled:opacity-50"
                        >
                          {entry.role === "driver" ? "Cancel ride" : "Cancel booking"}
                        </button>
                      )}
                      {!isLiveRide &&
                        entry.role === "passenger" &&
                        ride.status === "completed" && (
                          <button
                            onClick={() => router.push(`/rating?rideId=${ride._id}`)}
                            className="text-[10px] font-black uppercase tracking-wider text-brand hover:underline"
                          >
                            Rate driver
                          </button>
                        )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>

      {/* Chat modal overlay */}
      <AnimatePresence>
        {chatWith && (
          <>
            {/* Backdrop */}
            <div
              className="fixed inset-0 bg-black/40 z-50 transition-opacity"
              onClick={() => setChatWith(null)}
            />
            {/* Modal */}
            <motion.div
              initial={{ y: "100%" }}
              animate={{ y: 0 }}
              exit={{ y: "100%" }}
              transition={{ type: "spring", damping: 25, stiffness: 220 }}
              className="fixed bottom-0 left-0 right-0 max-w-[430px] mx-auto bg-white rounded-t-3xl shadow-xl z-[60] overflow-hidden flex flex-col h-[50vh]"
            >
              <div className="flex items-center justify-between p-4 border-b border-gray-100">
                <div className="flex items-center gap-2">
                  <div className="w-8 h-8 rounded-full bg-brand text-white font-bold flex items-center justify-center text-xs">
                    {chatWith[0]?.toUpperCase()}
                  </div>
                  <span className="font-bold text-gray-800 text-sm">{chatWith}</span>
                </div>
                <button
                  onClick={() => setChatWith(null)}
                  className="p-1 hover:bg-gray-50 rounded-full transition-colors"
                >
                  <X className="w-5 h-5 text-gray-500" />
                </button>
              </div>

              {/* Chat messages */}
              <div className="flex-1 overflow-y-auto p-4 space-y-3 bg-gray-50">
                {chatMessages.length === 0 && (
                  <p className="text-center text-[11px] text-gray-400 font-semibold pt-6">
                    Say hello! (Chat is a preview &mdash; messages aren&apos;t delivered or saved yet.)
                  </p>
                )}
                {chatMessages.map((msg, i) => (
                  <div
                    key={i}
                    className={`flex ${msg.mine ? "justify-end" : "justify-start"}`}
                  >
                    <div
                      className={`max-w-[70%] p-3 rounded-2xl text-xs font-medium leading-relaxed shadow-sm ${
                        msg.mine
                          ? "bg-brand text-white rounded-tr-none"
                          : "bg-white text-gray-800 rounded-tl-none border border-gray-100"
                      }`}
                    >
                      {msg.text}
                    </div>
                  </div>
                ))}
              </div>

              {/* Input field */}
              <form
                onSubmit={handleSendMessage}
                className="p-3 border-t border-gray-100 flex items-center gap-2"
              >
                <input
                  type="text"
                  value={chatMessage}
                  onChange={(e) => setChatMessage(e.target.value)}
                  placeholder="Type a message..."
                  className="rs-input py-2 flex-1"
                />
                <motion.button
                  whileTap={{ scale: 0.9 }}
                  type="submit"
                  className="p-2 bg-brand text-white rounded-xl shadow-md focus:outline-none"
                >
                  <Send size={16} />
                </motion.button>
              </form>
            </motion.div>
          </>
        )}
      </AnimatePresence>

      <BottomNav />
    </motion.div>
  );
}

function LoaderSpinner() {
  return (
    <div className="flex flex-col items-center justify-center space-y-3">
      <div className="w-10 h-10 border-4 border-brand-light border-t-brand rounded-full animate-spin" />
      <span className="text-xs font-semibold text-gray-400 uppercase tracking-widest animate-pulse">
        Syncing Credentials...
      </span>
    </div>
  );
}
