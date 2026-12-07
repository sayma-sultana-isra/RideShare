"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import dynamic from "next/dynamic";
import { Play, Square, MessageSquare, X, Send, Car, Star } from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";
import BottomNav from "@/components/BottomNav";
import Header from "@/components/Header";
import { useAuth } from "@/hooks/useAuth";
import { fetchClient } from "@/lib/api";
import { useToast } from "@/hooks/useToast";
import { distanceKm, formatDeparture } from "@/lib/utils/format";

// Dynamic import for Leaflet map component (SSR bypass)
const RideMap = dynamic(() => import("@/components/RideMap"), { ssr: false });

type ChatMsg = { text: string; mine: boolean };

export default function StatusPage() {
  const router = useRouter();
  const { user, token } = useAuth(true);
  const { showToast } = useToast();

  const [loading, setLoading] = useState(true);
  const [ride, setRide] = useState<any | null>(null);
  const [passengers, setPassengers] = useState<any[]>([]);
  const [earnings, setEarnings] = useState(0);
  const [saving, setSaving] = useState(false);

  // "tracking" is a local, simulated live-tracking session started by the driver
  const [tracking, setTracking] = useState(false);

  const [startCoords, setStartCoords] = useState<[number, number]>([23.8103, 90.4125]);
  const [endCoords, setEndCoords] = useState<[number, number]>([23.8158, 90.422]);
  const [currentPos, setCurrentPos] = useState<[number, number]>([23.8103, 90.4125]);

  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  // Chat (local preview only)
  const [chatUser, setChatUser] = useState<string | null>(null);
  const [chatMessage, setChatMessage] = useState("");
  const [chats, setChats] = useState<Record<string, ChatMsg[]>>({});

  const isDriver = !!ride && ride.driverId === user?.id;

  useEffect(() => {
    if (!token || !user) return;
    let cancelled = false;

    async function load() {
      try {
        const [rideData, bookingData] = await Promise.all([
          fetchClient("/api/rides/my-rides"),
          fetchClient("/api/bookings").catch(() => ({ bookings: [] })),
        ]);

        const all: any[] = [...(rideData.driving || []), ...(rideData.booked || [])];
        const now = Date.now();
        const GRACE = 3 * 60 * 60 * 1000;

        // The ride to show: nearest live (active, not long past) ride; else latest completed
        const live = all
          .filter(
            (r) =>
              r.status === "active" &&
              new Date(r.departureTime).getTime() > now - GRACE,
          )
          .sort(
            (a, b) =>
              new Date(a.departureTime).getTime() -
              new Date(b.departureTime).getTime(),
          );
        const recentDone = all
          .filter((r) => r.status === "completed")
          .sort(
            (a, b) =>
              new Date(b.departureTime).getTime() -
              new Date(a.departureTime).getTime(),
          );
        const chosen = live[0] || recentDone[0] || null;

        if (cancelled) return;
        setRide(chosen);

        if (chosen) {
          const fromLat = chosen.origin?.coordinates?.latitude ?? 23.8103;
          const fromLng = chosen.origin?.coordinates?.longitude ?? 90.4125;
          const toLat = chosen.destination?.coordinates?.latitude ?? 23.8158;
          const toLng = chosen.destination?.coordinates?.longitude ?? 90.422;
          setStartCoords([fromLat, fromLng]);
          setEndCoords([toLat, toLng]);
          setCurrentPos([fromLat, fromLng]);

          const rideBookings = (bookingData.bookings || []).filter((b: any) => {
            const rid = b.rideId?._id || b.rideId;
            return (
              String(rid) === String(chosen._id) &&
              (b.status === "confirmed" || b.status === "completed")
            );
          });
          if (chosen.driverId === user?.id) {
            setPassengers(rideBookings);
            setEarnings(
              rideBookings.reduce(
                (sum: number, b: any) => sum + (b.totalPrice || 0),
                0,
              ),
            );
          }
        }
      } catch (err) {
        console.error("Failed to load ride status", err);
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    load();
    return () => {
      cancelled = true;
    };
  }, [token, user]);

  // Simulated movement while tracking
  useEffect(() => {
    if (!tracking) return;
    let step = 0;
    const totalSteps = 60;
    timerRef.current = setInterval(() => {
      step++;
      if (step <= totalSteps) {
        const r = step / totalSteps;
        setCurrentPos([
          startCoords[0] + (endCoords[0] - startCoords[0]) * r,
          startCoords[1] + (endCoords[1] - startCoords[1]) * r,
        ]);
      } else if (timerRef.current) {
        clearInterval(timerRef.current);
      }
    }, 3000);
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, [tracking, startCoords, endCoords]);

  const handleStartRide = () => {
    setTracking(true);
    showToast("Live tracking started (simulated).", "success");
  };

  const handleEndRide = async () => {
    if (!ride) return;
    setSaving(true);
    try {
      await fetchClient("/api/rides", {
        method: "PUT",
        body: JSON.stringify({ rideId: ride._id, status: "completed" }),
      });
      setTracking(false);
      showToast("Ride completed!", "success");
      setTimeout(() => router.push("/dashboard"), 1200);
    } catch (err: any) {
      showToast(err.message || "Could not complete the ride", "error");
    } finally {
      setSaving(false);
    }
  };

  const handleSendMessage = (e: React.FormEvent) => {
    e.preventDefault();
    if (!chatUser || !chatMessage.trim()) return;
    setChats({
      ...chats,
      [chatUser]: [...(chats[chatUser] || []), { text: chatMessage.trim(), mine: true }],
    });
    setChatMessage("");
  };

  const totalKm = distanceKm(startCoords, endCoords);
  const remainingKm = distanceKm(currentPos, endCoords);
  const etaMin = Math.max(0, Math.round((remainingKm / 25) * 60)); // assumes 25 km/h

  const shell = (children: React.ReactNode) => (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.35 }}
      className="mobile-shell"
    >
      <Header title="Ride Status" showNotification />
      {children}
      <BottomNav activeTab="STATUS" />
    </motion.div>
  );

  if (loading) {
    return shell(
      <div className="scroll-container bg-[#F5F4F0] flex items-center justify-center">
        <div className="w-10 h-10 border-4 border-brand-light border-t-brand rounded-full animate-spin" />
      </div>,
    );
  }

  if (!ride) {
    return shell(
      <div className="scroll-container bg-[#F5F4F0] flex flex-col items-center justify-center px-6 text-center">
        <div className="w-14 h-14 bg-red-50 text-brand rounded-full flex items-center justify-center mb-4">
          <Car size={26} />
        </div>
        <h3 className="text-sm font-bold text-gray-800">No active ride.</h3>
        <p className="text-[11px] text-gray-500 mt-1 max-w-[220px]">
          Book a ride or post one to see its live status here.
        </p>
        <div className="flex gap-2.5 mt-4">
          <button onClick={() => router.push("/search")} className="rs-btn-outline px-4 py-2 min-h-0 text-xs rounded-xl">
            Find Ride
          </button>
          <button onClick={() => router.push("/post")} className="rs-btn px-4 py-2 min-h-0 text-xs rounded-xl">
            Post Ride
          </button>
        </div>
      </div>,
    );
  }

  const completed = ride.status === "completed";

  return (
    <>
      {shell(
        <div className="scroll-container bg-[#F5F4F0] flex flex-col justify-between">
          <div className="flex-1 space-y-4 px-4 py-4">
            {/* Route Card */}
            <div className="rs-card p-4 bg-white space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-black text-gray-400 uppercase tracking-wider">
                  {formatDeparture(ride.departureTime)}
                </span>
                <span className="text-[9px] font-black text-brand bg-brand/5 px-2 py-0.5 rounded-full uppercase tracking-wider">
                  {completed ? "COMPLETED" : tracking ? "IN PROGRESS" : isDriver ? "YOU'RE DRIVING" : "BOOKED"}
                </span>
              </div>
              <div className="flex items-start gap-2.5">
                <span className="w-2.5 h-2.5 rounded-full bg-brand mt-1 flex-shrink-0" />
                <div className="min-w-0">
                  <p className="text-[9px] font-black text-gray-400 uppercase tracking-wider">Pickup</p>
                  <p className="text-xs font-bold text-gray-800 truncate">{ride.origin?.address}</p>
                </div>
              </div>
              <div className="flex items-start gap-2.5">
                <span className="w-2.5 h-2.5 rounded-full bg-gray-400 mt-1 flex-shrink-0" />
                <div className="min-w-0">
                  <p className="text-[9px] font-black text-gray-400 uppercase tracking-wider">Destination</p>
                  <p className="text-xs font-bold text-gray-800 truncate">{ride.destination?.address}</p>
                </div>
              </div>
            </div>

            {/* Action buttons */}
            {isDriver && !completed && (
              <div className="grid grid-cols-2 gap-3">
                <button
                  onClick={handleStartRide}
                  disabled={tracking}
                  className="rs-btn-outline font-bold flex items-center justify-center gap-1.5 py-3 rounded-2xl min-h-0 text-xs border border-gray-200 disabled:opacity-50"
                >
                  <Play size={14} className="fill-current" />
                  START RIDE
                </button>
                <button
                  onClick={handleEndRide}
                  disabled={saving}
                  className="rs-btn font-bold flex items-center justify-center gap-1.5 py-3 rounded-2xl min-h-0 text-xs text-white disabled:opacity-60"
                >
                  <Square size={12} className="fill-current text-white" />
                  {saving ? "SAVING..." : "END RIDE"}
                </button>
              </div>
            )}

            {!isDriver && (
              <div className="grid grid-cols-2 gap-3">
                <button
                  onClick={() => {
                    setChatUser(ride.driverName || "Driver");
                  }}
                  className="rs-btn-outline font-bold flex items-center justify-center gap-1.5 py-3 rounded-2xl min-h-0 text-xs border border-gray-200"
                >
                  <MessageSquare size={14} />
                  MESSAGE DRIVER
                </button>
                <button
                  onClick={() => router.push(`/rating?rideId=${ride._id}`)}
                  disabled={!completed}
                  className="rs-btn font-bold flex items-center justify-center gap-1.5 py-3 rounded-2xl min-h-0 text-xs text-white disabled:opacity-50"
                >
                  <Star size={14} className="fill-current" />
                  {completed ? "RATE DRIVER" : "RATE AFTER RIDE"}
                </button>
              </div>
            )}

            {/* Distance and Earnings Row */}
            <div className={`grid ${isDriver ? "grid-cols-2" : "grid-cols-1"} gap-3 bg-white p-4 rounded-2xl border border-gray-100`}>
              <div className="text-center">
                <p className="text-[9px] font-black text-gray-400 uppercase tracking-wider">Distance</p>
                <p className="text-lg font-black text-gray-900 mt-0.5">{totalKm.toFixed(1)} km</p>
              </div>
              {isDriver && (
                <div className="text-center border-l border-gray-100">
                  <p className="text-[9px] font-black text-gray-400 uppercase tracking-wider">Earnings</p>
                  <p className="text-lg font-black text-emerald-600 mt-0.5">${earnings.toFixed(2)}</p>
                </div>
              )}
            </div>

            {/* Live Map Preview */}
            <div className="rs-card bg-gray-950 rounded-3xl h-[200px] overflow-hidden border-0 relative shadow-sm">
              <RideMap
                pickup={startCoords}
                destination={endCoords}
                currentPos={tracking ? currentPos : undefined}
                polylinePoints={tracking ? [startCoords, currentPos, endCoords] : [startCoords, endCoords]}
                zoom={14}
              />
            </div>

            {/* Remaining distance / ETA (simulated while tracking) */}
            {tracking && (
              <div className="rs-card p-4 bg-gray-900 border-0 text-white flex items-center justify-between shadow-lg">
                <div>
                  <p className="text-[9px] text-white/50 uppercase font-black tracking-wider">
                    Remaining (simulated)
                  </p>
                  <p className="text-xs font-bold leading-tight mt-0.5">{remainingKm.toFixed(1)} km to destination</p>
                </div>
                <span className="text-xl font-black text-brand tracking-tight">{etaMin} MIN</span>
              </div>
            )}

            {/* Passengers (driver only) */}
            {isDriver && (
              <div className="space-y-3">
                <h3 className="text-xs font-black uppercase tracking-wider text-gray-400">
                  Passengers ({passengers.length})
                </h3>
                {passengers.length === 0 && (
                  <p className="text-[11px] text-gray-400 font-semibold">No bookings yet.</p>
                )}
                {passengers.map((b: any) => {
                  const p = b.passengerId || {};
                  const name = `${p.firstName || "Passenger"} ${p.lastName || ""}`.trim();
                  return (
                    <div key={b._id} className="rs-card p-3 bg-white flex items-center justify-between border border-gray-100">
                      <div className="flex items-center gap-2.5">
                        <div className="w-8 h-8 rounded-full bg-brand text-white flex items-center justify-center font-bold text-xs">
                          {name[0]?.toUpperCase()}
                        </div>
                        <div>
                          <p className="text-xs font-bold text-gray-800">{name}</p>
                          <p className="text-[9px] text-gray-400 font-medium">
                            {b.passengerCount} seat(s) &middot; ${Number(b.totalPrice).toFixed(2)}
                          </p>
                        </div>
                      </div>
                      <motion.button
                        whileTap={{ scale: 0.95 }}
                        onClick={() => setChatUser(name)}
                        className="p-1.5 bg-gray-50 rounded-lg border border-gray-100 hover:bg-gray-100 transition-colors focus:outline-none"
                      >
                        <MessageSquare size={14} className="text-gray-500" />
                      </motion.button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>,
      )}

      {/* Chat modal overlay */}
      <AnimatePresence>
        {chatUser && (
          <>
            <div className="fixed inset-0 bg-black/40 z-50 transition-opacity" onClick={() => setChatUser(null)} />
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
                    {chatUser[0]?.toUpperCase()}
                  </div>
                  <span className="font-bold text-gray-800 text-sm">{chatUser}</span>
                </div>
                <button onClick={() => setChatUser(null)} className="p-1 hover:bg-gray-50 rounded-full transition-colors">
                  <X className="w-5 h-5 text-gray-500" />
                </button>
              </div>

              <div className="flex-1 overflow-y-auto p-4 space-y-3 bg-gray-50">
                {(chats[chatUser] || []).length === 0 && (
                  <p className="text-center text-[11px] text-gray-400 font-semibold pt-6">
                    Say hello! (Chat is a preview &mdash; messages aren&apos;t delivered or saved yet.)
                  </p>
                )}
                {(chats[chatUser] || []).map((msg, i) => (
                  <div key={i} className={`flex ${msg.mine ? "justify-end" : "justify-start"}`}>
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

              <form onSubmit={handleSendMessage} className="p-3 border-t border-gray-100 flex items-center gap-2">
                <input
                  type="text"
                  value={chatMessage}
                  onChange={(e) => setChatMessage(e.target.value)}
                  placeholder="Type a message..."
                  className="rs-input py-2 flex-1"
                />
                <motion.button whileTap={{ scale: 0.9 }} type="submit" className="p-2 bg-brand text-white rounded-xl shadow-md focus:outline-none">
                  <Send size={16} />
                </motion.button>
              </form>
            </motion.div>
          </>
        )}
      </AnimatePresence>
    </>
  );
}
