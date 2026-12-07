# RideShare

A mobile-first carpool web app (PWA) for university students. Drivers post rides, passengers search and book seats, and admins manage users and rides.

**Live website:** https://ride-share-kappa-three.vercel.app/

---

## Features

**Passengers**
- Search rides by origin, destination, date, price, driver rating and luggage space
- Book one or more seats, view and cancel bookings
- Rate drivers after a trip
- Filter by gender policy (open to all, women only, same gender only)

**Drivers**
- Post rides with route, time, price, seats, vehicle details, amenities and rules
- Set a gender policy for each ride
- See passengers and earnings on a ride status screen with a map (live tracking is simulated)
- Any passenger becomes a driver automatically when they post their first ride

**Admins**
- Dashboard with totals for users, rides, bookings and reviews
- Search users, change their status (active, suspended, banned) or delete them
- View, filter, update and delete rides

**General**
- Installable PWA with an offline page
- Server-side checks for gender policy and request validation

---

## Tech Stack

| Part | Technology |
|---|---|
| Framework | Next.js 14 (App Router), React 18, TypeScript |
| Database | MongoDB with Mongoose 8 |
| Authentication | JWT (jsonwebtoken) and bcryptjs password hashing |
| Validation | Zod |
| Styling | Tailwind CSS, Framer Motion, Lucide icons |
| State | Zustand |
| Maps | Leaflet and React-Leaflet |
| PWA | next-pwa |
| Hosting | Vercel (app) and MongoDB Atlas (database) |

---

## Run Locally

**You need:** Node.js 18 or newer, and a MongoDB database (local MongoDB or a free MongoDB Atlas cluster).

```bash
git clone <your-repository-url>
cd RideShare
npm install
```

Create a file named `.env.local` in the project root:

```env
MONGODB_URI=mongodb+srv://<user>:<password>@<cluster>.mongodb.net/rideshare?retryWrites=true&w=majority
JWT_SECRET=a_long_random_string
NEXT_PUBLIC_API_URL=http://localhost:3000
```

For a local database use `MONGODB_URI=mongodb://localhost:27017/rideshare`.

Start the app:

```bash
npm run dev
```

Open http://localhost:3000.

Other commands: `npm run build` (production build), `npm start` (run the build), `npm run lint`.

---

## Accounts and Login

### Normal user (passenger or driver)
1. Open the site and go to **Register**.
2. Fill in email, first and last name, phone, gender and a password (at least 8 characters), then accept the guidelines.
3. After signing up you are logged in and taken to the dashboard. Next time use **Login** with the same email and password.

Everyone starts as a passenger. When you post a ride you become a driver automatically. New accounts are marked as verified right away, so you can book and post straight after registering.

### Admin
There is no admin option on the normal register page. Create the first admin like this:

1. Open `/admin/login` (live: https://ride-share-kappa-three.vercel.app/admin/login).
2. Open the **Setup Admin** tab, fill in the details and press **Register & Promote**.
3. Go back to the login tab and sign in. You are taken to `/admin`.

Good to know:
- This works only while **no admin exists yet**. Create your admin right after deploying, before sharing the link.
- Once an admin exists, a new admin can only be made by an existing admin, or by calling `POST /api/admin/setup` with the header `x-admin-setup-key` set to the `ADMIN_SETUP_KEY` environment variable.
- To make an existing user an admin, send their email to the same endpoint: `{ "email": "user@example.com" }`.

### Not available yet
Password reset (the forgot-password page is a placeholder), and email or student ID verification (accounts are auto-verified).

---

## Environment Variables

| Name | Required | Meaning |
|---|---|---|
| `MONGODB_URI` | Yes | MongoDB connection string |
| `JWT_SECRET` | Yes | Secret used to sign login tokens (use 32+ random characters) |
| `NEXT_PUBLIC_API_URL` | Recommended | Public URL of the app (`http://localhost:3000` locally) |
| `ADMIN_SETUP_KEY` | No | Lets you promote users to admin through the API after the first admin exists |

---

## Deploy on Vercel

1. Push the project to GitHub and import it in Vercel.
2. In **Settings, Environment Variables**, add `MONGODB_URI`, `JWT_SECRET` and `NEXT_PUBLIC_API_URL` (your Vercel URL).
3. In MongoDB Atlas, open **Network Access** and allow `0.0.0.0/0`, because Vercel does not use fixed IP addresses.
4. **Redeploy.** Environment variables only apply to new deployments.
5. Open `/api/health`. It should show:
   ```json
   {"mongodbUriSet":true,"jwtSecretSet":true,"database":"connected"}
   ```

If register or login shows an error, the message names the problem (for example `MONGODB_URI is not set` or `Cannot connect to the database`). The full error is in Vercel under **Logs**.

---

## Project Structure

```
app/                 Pages and API routes (App Router)
  api/               auth, rides, bookings, reviews, profile, admin, health
  admin/             Admin login and dashboard
components/          Reusable UI components
hooks/               useAuth, useToast
lib/                 db.ts (MongoDB), auth.ts (JWT), safety.ts, models/, utils/
state/               Zustand stores
public/              Icons, manifest and service worker
docs/                Extra notes (routing, backend safety)
```

---

## API Overview

Send `Authorization: Bearer <token>` on every request except register and login.

| Route | Purpose |
|---|---|
| `/api/auth/register`, `/api/auth/login` | Create an account, log in |
| `/api/rides`, `/api/rides/search`, `/api/rides/my-rides` | Post, search and list rides |
| `/api/rides/book`, `/api/bookings` | Book seats, view and cancel bookings |
| `/api/reviews` | Rate drivers |
| `/api/profile` | View and update the profile |
| `/api/admin`, `/api/admin/users`, `/api/admin/rides` | Admin stats and management |
| `/api/admin/setup` | Promote a user to admin |
| `/api/health` | Checks settings and database connection |

More detail is in `API_DOCUMENTATION.md`.
