# Request: any dates and last-year comparisons on the KPI endpoints

## Status

- **Done:** `/kpis/dashboard` and `/kpis/{key}` take `from`, `to` and `compareTo`. They return `comparison`,
  `period.countedEnd` and `period.grain`, plus daily or weekly `trend` points with `expected` and `comparison`. Pulse
  uses them for every chip and comparison (`API_COMPARE.kpis` in `src/data/api/kpis.ts`).
- **Still needed:** `/stylists/rankings` answers 400 ("property from should not exist"). Until it takes the same three
  parameters, Team works out anything but whole weeks against the period before from `/tickets` and `/visits`, without
  utilisation. Set `API_COMPARE.rankings` once it ships.
- **Also useful:** `/stylists/{id}/report` with the same parameters, so a stylist's report follows Team's dates.
- **Schema:** `/api/docs-json` is now behind a login, so `src/api/openapi.json` doesn't have the new fields yet. The
  app types them by hand in `kpis.ts`.

## Why

The app lets an owner pick Today, Yesterday, This week, Last week, Last 4 weeks or Last 12 weeks. It can compare each
one with the period before, the same dates last year, or the same weekdays last year.

The KPI endpoints only take `granularity` (`WEEK`, `FOUR_WEEKS`, `TWELVE_WEEKS`), and they always compare with the
period before. So the app works every other combination out on the phone from `/tickets` and `/visits`. That has three
costs:

- **Slower views:** a 12-week range against last year needs about 35 paginated requests before anything shows.
- **Utilisation:** it can't be worked out at all, because there is no roster data in the API.
- **Cancellations:** they don't match. The KPI counts them differently from visits with status `CANCELED` (for
  14–20 Dec 2026, the KPI says 47 and the visit list has 27), so the app hides them.

Revenue, rebooking, new clients, new client retention and retail % match the KPI exactly. Average ticket is within a
few percent.

## What we'd like

Three optional query parameters on these endpoints:

- `GET /api/v1/kpis/dashboard`
- `GET /api/v1/kpis/{key}`
- `GET /api/v1/stylists/rankings`

| Parameter | Type | Meaning |
| --- | --- | --- |
| `from` | ISO date | First day measured, inclusive, in the salon's time zone. |
| `to` | ISO date | Last day measured, inclusive. May be today, for a period still under way. |
| `compareTo` | `PREVIOUS` \| `LAST_YEAR_DATE` \| `LAST_YEAR_WEEKDAY` | What `previousValue` is measured over. Defaults to `PREVIOUS`. |

When `from` and `to` are given, they replace `granularity`, and `periods` can be ignored. Without them, nothing
changes.

### The comparison windows

- **`PREVIOUS`:** the same number of days, ending the day before `from`.
- **`LAST_YEAR_DATE`:** the same calendar dates a year earlier, with 29 February becoming 28 February.
- **`LAST_YEAR_WEEKDAY`:** shifted back by whole weeks, so Monday lines up with Monday. That's 52 weeks, or more when
  the range is longer than 52 weeks, so the two never overlap.
- **A period still under way** (when `to` is today): compare with the same number of days at the start of the other
  window, so This week isn't measured against a whole week.

## Response additions

```json
{
  "period": { "start": "2026-12-28", "end": "2027-01-02", "granularity": "WEEK", "label": "28 Dec – 2 Jan" },
  "comparison": { "start": "2025-12-29", "end": "2026-01-03", "compareTo": "LAST_YEAR_WEEKDAY" },
  "kpis": ["…as now, with previousValue over the comparison window…"]
}
```

- `comparison` on all three endpoints: the dates `previousValue` covers.
- `/kpis/{key}` `trend`: buckets by day when the range is 31 days or shorter, otherwise by week. Each bucket also gets
  the matching bucket of the comparison window:

```json
{ "start": "2026-12-29", "end": "2026-12-29", "value": 2140.5, "compare": { "start": "2025-12-30", "end": "2025-12-30", "value": 1988 } }
```

- `/stylists/rankings` items: `previousRevenue` over the comparison window, so each stylist can show a change.
- Utilisation for any range, the same way the weekly KPI works it out from the roster.

## Examples

```text
GET /api/v1/kpis/dashboard?from=2027-01-02&to=2027-01-02&compareTo=PREVIOUS
GET /api/v1/kpis/REVENUE?from=2026-12-28&to=2027-01-02&compareTo=LAST_YEAR_WEEKDAY
GET /api/v1/stylists/rankings?from=2026-10-05&to=2026-12-27&compareTo=LAST_YEAR_DATE&sort=REVENUE
```

## On the app side

`API_SUPPORTS_COMPARE` in `src/data/api/kpis.ts` already sends `from`, `to` and `compareTo` to all three endpoints, and
sends every view to the API instead of working it out on the phone. Once this ships, we'll turn it on, map the new
`comparison` and daily `trend` into the screens, and remove the on-phone path in `src/data/api/computed.ts`.
