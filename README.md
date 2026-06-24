# evensplit

A small self-hosted tracker for shared costs: trips, flatmates, a side project with
a few people chipping in. You make a group, add the people in it, log expenses (who
paid, how much, how it splits), and evensplit shows each person's balance plus the
shortest list of payments that settles everyone up.

Money is stored as integer minor units (cents), never floating point, and splits use
largest-remainder rounding so the parts always add back up to the exact total. No cent
goes missing and none appears out of nowhere.

## Install

Requires Node 22+.

```sh
npm install
npm run build
npm start
```

It listens on `http://localhost:3000` and keeps its data in `data/evensplit.db`
(a SQLite file). Override either with environment variables:

```sh
PORT=4000 EVENSPLIT_DB=/var/lib/evensplit.db npm start
```

## Splitting

An expense has a payer, a total, and one of four split methods:

- **equal**: the total is divided evenly between the chosen members.
- **shares**: whole-number weights, e.g. `2` for someone with a double room.
- **percent**: percentages that add up to 100.
- **exact**: fixed amounts per member that add up to the total.

For equal, shares and percent the amounts are rounded with the largest-remainder
method, so if a split does not divide cleanly the leftover cents go to the members
with the largest fractional remainder. The parts always sum to the total.

## Settling up

Each member has a net balance: what they paid minus what they owe. Positive means the
group owes them, negative means they owe the group. The settlement engine matches the
biggest creditor with the biggest debtor and repeats, which clears at least one person
per payment and produces at most `members - 1` transfers. Applying the payments leaves
every balance at zero.

There is a printable summary page per group (`/groups/<id>/settle`) with the balances
and the payments to make.

## Layout

```
src/
  splitter.ts     largest-remainder split, pure, no I/O
  settlement.ts   greedy debt settlement, pure, no I/O
  db.ts           SQLite persistence (better-sqlite3)
  summary.ts      replays expenses into balances and transfers
  routes.ts       Express routes
  server.ts       app wiring and the entry point
  money.ts        parse and format minor units
  errors.ts       ValidationError (400) and NotFoundError (404)
  types.ts        shared types
views/            EJS templates
public/           stylesheet and a small form helper
test/             vitest suites
```

The two pure modules, `splitter` and `settlement`, are the core and carry the bulk of
the tests. They know nothing about HTTP or the database.

## Development

```sh
npm test          # vitest
npm run typecheck # tsc --noEmit
npm run build     # tsc -> dist/
npm run dev       # node --watch dist/server.js
```

The splitter and settlement suites are property-style: they run hundreds of random
totals, member counts and balances and assert the invariants (parts sum to the total,
settlement zeroes every balance and stays within `members - 1` transfers). The route
test drives the app against an in-memory database.

## License

MIT
