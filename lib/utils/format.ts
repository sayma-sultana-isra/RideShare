/** "Mon, Dec 2 · 8:30 AM" in the viewer's locale/timezone. */
export function formatDeparture(iso: string | Date): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const date = d.toLocaleDateString([], {
    weekday: "short",
    month: "short",
    day: "numeric",
  });
  const time = d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  return `${date} · ${time}`;
}

/** "Starts in 15 min", "Starts in 3 h", "Departed" ... */
export function relativeStart(iso: string | Date): string {
  const diffMin = Math.round((new Date(iso).getTime() - Date.now()) / 60000);
  if (Number.isNaN(diffMin)) return "";
  if (diffMin < -5) return "Departed";
  if (diffMin <= 1) return "Leaving now";
  if (diffMin < 60) return `Starts in ${diffMin} min`;
  const h = Math.round(diffMin / 60);
  if (h < 24) return `Starts in ${h} h`;
  return `Starts in ${Math.round(h / 24)} d`;
}

/** Great-circle distance in km between two [lat, lng] points. */
export function distanceKm(a: [number, number], b: [number, number]): number {
  const R = 6371;
  const toRad = (x: number) => (x * Math.PI) / 180;
  const dLat = toRad(b[0] - a[0]);
  const dLng = toRad(b[1] - a[1]);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(a[0])) * Math.cos(toRad(b[0])) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

/** Local YYYY-MM-DD (NOT toISOString, which is UTC and can be the wrong day). */
export function localDateString(d: Date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}
