# Request: service categories, cancellations and next bookings on the record endpoints

## Why

Every number in the app can now be opened to the bills or visits behind it. Pulse and the stylist report read those
from `GET /api/v1/tickets` and `GET /api/v1/visits`. Three things are missing, so some lists are a best guess or empty.

## 1. A service category on each ticket line

The stylist report's `serviceMix` splits sales by category (`Hair Color`, `Cutting`, `Retail` and so on). Opening one
should list the bills that add up to it. Ticket lines have `category` (`SERVICE`, `RETAIL`, `OTHER`, `EXCLUDED`) and a
`description`, but not which service category the line belongs to.

So the app matches services to categories by name: the category's own words first ("Color" in "Color Root Touch Up"),
then common keywords (toner, balayage, foils for colour; trim, fringe for cuts). Anything it can't place shows under
"Other services", and the screen says how many bills it left out. A category's bills may not add up to its total.

What we'd like is `serviceCategory` on each `TicketItemDto`, using the same names as `serviceMix`:

```json
{
  "id": "item_81f2",
  "type": "SERVICE",
  "category": "SERVICE",
  "description": "Root Touch Up",
  "serviceCategory": "Hair Color",
  "total": 95,
  "stylist": { "id": "sty_12", "displayName": "Desiree S." }
}
```

Null for retail and for lines that aren't services.

## 2. When a visit was cancelled, and what it was worth

Pulse's Cancellations card should list the cancelled appointments: who, when they cancelled, how much notice they gave
and the booking's value. Visits with status `CANCELED` have `startsAt` and the services, but no cancellation time and
no booked price (the revenue fields are what was paid). The KPI also counts cancellations differently from these
visits (see `api-request-compare.md`), so the list is empty for now.

What we'd like on `VisitDto` when the status is `CANCELED` or `NO_SHOW`:

```json
{
  "id": "vis_5521",
  "status": "CANCELED",
  "startsAt": "2026-12-23T14:00:00+11:00",
  "services": ["Full Head Foils", "Cut & Blow Dry"],
  "cancelledAt": "2026-12-22T18:42:00+11:00",
  "bookedPrice": 285
}
```

And ideally the KPI counting the same visits the list returns.

## 3. The client's next booking

The rebooking lists show, for each visit, whether the client booked again. `rebooked` says yes or no, but not when or
for what, so the rows can't say "Back 14 Jan for a cut". The app leaves that line out.

What we'd like on `VisitDto`:

```json
{
  "id": "vis_5490",
  "rebooked": true,
  "nextAppointment": { "startsAt": "2027-01-14T10:30:00+11:00", "services": ["Cut & Blow Dry"] }
}
```

Null when the client hasn't booked.

## Also missing: shifts

Utilisation's list of shifts stays empty, because there's no roster data in the API.
