# V-Rack

**A self-hosted virtual rack for your homelab.** Document what you run — the
racks, the hardware in them, the operating systems on that hardware and the
services on top — and publish it as a page worth showing people.

One container, one volume, no database server.

---

## Why

Most homelabs are documented in a spreadsheet nobody updates, or a diagram that
was accurate eighteen months ago. V-Rack is built on the idea that documentation
you enjoy looking at is documentation you keep current — so the same data that
makes a nice rack diagram also produces your power budget, your network
topology and your capacity numbers, for free, because it was all entered once.

## What you get

**A rack page.** Every rack laid out side by side, drawn to real proportions —
1U is 44.45mm and a 42U rack really is four times taller than it is wide. Click
anything to see its full stack. Cables are drawn between racks, from the actual
ports they plug into, and the rear face shows the rear of the rack.

**A config tool.** Private, behind a password and optional two-factor. Drag
hardware between rack units or move it with the arrow keys; invalid drops are
refused with a reason. A bundled catalogue of 169 real models fills in U height,
power draw, ports and specifications when you pick one.

**Everything the data implies.**

| | |
|---|---|
| **Power budget** | Draw follows each power cable to the outlet it lands on, then rolls up per breaker — with a warning at 80% of the rating, before the circuit trips rather than after |
| **Network topology** | Built from the cabling you recorded. No second diagram to keep in sync, and it tells you how many ports you have left |
| **Lab statistics** | Cores, memory, raw storage, rack capacity, monthly running cost |
| **Timeline** | Eras of the lab, backdatable, each one a complete record with a diff against the one before |
| **Write-ups** | Markdown pages for explaining why you chose what you chose |

**Privacy that actually works.** Serials, addresses, MACs and prices are hidden
from visitors by default. Hiding happens on the server, so a hidden value is
absent from what the browser receives — there is nothing to find in the page
source.

---

## Getting started

### Docker

```bash
docker run -d \
  --name v-rack \
  -p 3000:3000 \
  -v v-rack-data:/data \
  ghcr.io/shadowxcc/v-rack:latest
```

Or with the included compose file:

```bash
git clone https://github.com/ShadowXCC/V-Rack.git
cd V-Rack
docker compose up -d
```

Open <http://localhost:3000>, and the setup wizard will ask you to create an
account. There is no default password to change, no environment file to write,
and no configuration required to start.

### Without Docker

Requires **Node 22 or newer**.

```bash
git clone https://github.com/ShadowXCC/V-Rack.git
cd V-Rack
npm ci
npm run build
npm start
```

### Configuration

Everything is optional.

| Variable | Default | What it does |
|---|---|---|
| `DATA_DIR` | `./data` | Where the database, uploads and session secret live |
| `PORT` | `3000` | Port to listen on |
| `SESSION_SECRET` | generated | Pin it to keep sessions across replicas; otherwise written to `$DATA_DIR/session-secret` on first boot |
| `VRACK_BASE_PATH` | — | Set when proxied at a sub-path, e.g. `/vrack` |
| `TRUST_PROXY` | `false` | Trust `X-Forwarded-For` so the audit log records real client addresses |

### Backups

Copy `/data`. That is the database, the images and the session secret — the
whole application state. There is also **Settings → Export a backup** for a
portable JSON file, which is the same format the demo lab and every timeline era
use, so an export from one instance imports cleanly into another.

---

## Security

The config tool is meant to be the only way in, so:

- Passwords are hashed with **scrypt** from `node:crypto` — memory-hard, and no
  native hashing dependency to build.
- **Two-factor** is RFC 6238 TOTP, verified entirely on your own server. The
  implementation is checked against the RFC's published test vectors in CI.
- Sign-in is **rate limited** per address and the account locks itself for
  escalating periods after repeated failures.
- Every administrative write is **recorded in an audit log**.
- Uploaded images are **re-encoded**, which strips EXIF — including the GPS
  coordinates phones attach to photographs of your house.
- Authorisation is checked in the layout that renders each admin page *and*
  again in every mutation. The proxy only does a cookie-presence redirect and is
  not load-bearing.

If you expose this to the internet, turn on two-factor and put it behind HTTPS.
Found a problem? See [SECURITY.md](SECURITY.md).

---

## Development

```bash
npm install
npm run seed:dev     # creates an admin account and the demo lab
npm run dev
```

`npm run seed:dev` signs you in as `admin` / `demo-password-1234`. It refuses to
run against an instance that already has an account.

```bash
npm run typecheck
npm run lint
npm test                  # unit tests
npm run catalog:validate  # checks the bundled hardware catalogue
```

### How it fits together

| Path | What lives there |
|---|---|
| `app/(public)` | The rack page, topology, stats, timeline and write-ups |
| `app/admin` | The config tool |
| `components/floor` | The rack renderer — real DOM devices with an SVG cable layer over them |
| `components/editor` | The editing surface, palette and inspector |
| `lib/specs` | Device types, rack form factors and the per-type specification schemas |
| `lib/lab` | Loading, masking, power, statistics, topology, diffing, import/export |
| `lib/editor` | Rack-unit occupancy rules and the drag interaction |
| `catalog/` | The bundled hardware catalogue, as plain JSON |
| `db/` | Drizzle schema and migrations |

Migrations run automatically on boot — pulling a new image never requires you to
exec into the container.

---

## Contributing

The easiest and most useful contribution is **a hardware model**. The catalogue
is plain JSON and adding an entry is a small, reviewable pull request. See
[CONTRIBUTING.md](CONTRIBUTING.md) and [catalog/README.md](catalog/README.md).

## Licence

[MIT](LICENSE). Do what you like with it.
