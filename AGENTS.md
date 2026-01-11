# AGENTS

## Project
Clinic Booking: a static web app for patient booking and doctor/admin management.

## How to run
- Open `index.html` in a browser for patient view.
- Open `admin.html` in a browser for the doctor/admin dashboard.

## Key files
- `index.html`, `admin.html`: entry points.
- `css/styles.css`: base styles.
- `js/router.js`: patient + admin UI and routing.
- `js/booking.js`: booking transaction logic.
- `js/appointments-admin.js`: admin status updates.
- `js/slots.js`: slot generation.
- `js/firebase-init.js`: Firebase config/init.

## Data
Firestore collections used:
- `config/public`
- `availability/doctor`
- `booked_slots`
- `appointments`

## Notes
- Firebase rules control access; client has no server backend here.
