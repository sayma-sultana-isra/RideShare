# Code review & fixes

Static review of the whole project (API + pages + components). Nothing could be
run against a real database in the review environment, so **please test the
checklist at the bottom locally**.

## Security
- `/api/admin/setup` was public: anyone could make themselves admin. Now allowed
  only if no admin exists yet, the caller is an admin, or the
  `x-admin-setup-key` header matches `ADMIN_SETUP_KEY`.
- `GET /api/profile?userId=` leaked email/phone/student ID of any user without
  login. Now needs login; other people only get public fields.
- `GET /api/reviews` returned every review to anonymous callers.
- `GET /api/rides` exposed booking/passenger details publicly.
- User search / ride search put raw input into `$regex` (regex injection/ReDoS) - escaped.
- `JWT_SECRET` silently fell back to a known default; production now refuses to start without it.
- Reviews: you can now only review the other person on your own booking
  (previously anyone could review anyone, including themselves).
- Passengers can no longer mark their own booking "completed" or edit payment status.

## Broken features fixed
- **Suspend / Ban did nothing**: `status` was missing from the User schema and
  login never checked it. Added the field, login blocks it, and every API call
  re-checks it (`requireAuth`).
- Posting a ride **demoted admins to "driver"** - fixed.
- **Double refund**: cancelling a booking twice (PUT then DELETE) added seats
  twice. Shared `cancelBookingAndRefund` helper, seats capped at `totalSeats`.
- Booking race condition (two users could take the last seat) - seat reservation is now atomic.
- Can no longer book: your own ride, a cancelled/completed/departed ride, or the same ride twice.
- Cancelling or completing a ride now cancels / completes its bookings.
- Search showed past rides, your own rides, and women-only rides to male users.
  Gender rules are now enforced from the user's real gender.
- Booking payment was marked "completed" automatically; it is now "pending" (no gateway yet).
- `GET /api/bookings?bookingId=` always returned 403 (populated-doc id comparison) - fixed.
- Search errors of any kind were reported as "Invalid search payload"; now proper 400/500.
- `ToastContext`: `showToast` changed identity every render, which caused an
  **endless refetch loop** on dashboard/rating whenever an API call failed. Memoized.
- Emails are lower-cased/trimmed on register, login and forgot-password.
- Service worker is only registered in production; in dev any stale one is removed
  (stale `sw.js` can make code changes "not show up").
- Map re-fitted itself on every re-render - fixed.

## Fake / hard-coded UI replaced with real data
- **Dashboard**: cancelled/completed/past rides were all shown as "CONFIRMED" upcoming
  rides; fake passenger avatars, "Marcus Chen", "2.4 KM REMAINING". Now: real status
  badges, history view, cancel booking / cancel ride buttons.
- **Status page**: fake passengers, distance and earnings; passengers could press
  END RIDE (it silently failed). Now driver-only controls, real passengers, distance, earnings.
- **Rating page**: hard-coded "Professor Marcus T."; any error was reported as
  "Review submitted!". Now shows the real driver and the real error.
- **Profile**: fake stats (42 rides, 150kg CO2...), fake vehicle, fake "124 Reviews";
  bio / university email / major were never saved. Now real stats, all fields persist,
  photo is resized and saved.
- **Header notifications**: fake -> derived from your real bookings.
- **Search**: fake "Starts in 15 mins", "Driving to Science Block A", "FEMALE PREFERRED";
  departure time wasn't shown at all.
- **Post ride**: date was always "today" (UTC bug), time label always said "AM",
  price was fixed at $5. Added date + price inputs, validation for past times.
- Chat is still a local preview (no backend); it is now labelled as such and
  message sides are correct.

## Still open (design decisions - not changed)
- Register sets `verifiedEmail` / `verifiedStudentId` to `true` automatically, so
  the verification gate is effectively off until real verification is built.
- Forgot-password does not send email yet (TODO in the code).
- No real payments, real-time chat or live GPS.

## Manual test checklist
1. Register two users (A, B) -> login works; wrong password rejected.
2. A posts a ride (future time) -> appears on A's dashboard as DRIVING.
3. B searches -> sees it, books it -> A's status page lists B and earnings.
4. A cannot see/book own ride in search. B cannot book twice.
5. B cancels -> seats go back by exactly 1; cancel again -> no extra seat.
6. A ends ride -> B can rate A once; second attempt shows "already reviewed".
7. Admin: suspend B -> B can't log in / existing token stops working.
8. Profile: edit bio, photo, music -> reload -> still there.
