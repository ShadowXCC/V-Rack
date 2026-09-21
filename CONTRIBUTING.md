# Contributing to V-Rack

## Adding hardware to the catalogue

This is the most useful thing you can contribute, and it needs no TypeScript.

The catalogue is plain JSON under [`catalog/devices/`](catalog/devices/), filed
as `<category>/<vendor>.json`. Append a model to the right file — or add the
file, which needs no code change — and open a pull request. CI validates every
entry, so a mistake is caught in review rather than at somebody's runtime.

The path is the taxonomy: the category is the device type's group, the file name
is the vendor, and the validator checks both. Adding Aruba switches means one
new file, `catalog/devices/network/aruba.json`, and nothing else:

```bash
cp catalog/devices/network/mikrotik.json catalog/devices/network/aruba.json
# edit the entries, then:
npm run catalog:validate
```

If you put something in the wrong place, the validator tells you where it goes:

```
✗ compute/aruba.json: "aruba-cx-6100-24g" is a switch (network) but lives in
  compute/ — move it to network/aruba.json
```

```jsonc
{
  "slug": "dell-poweredge-r640",       // unique, lower-case, hyphenated
  "vendor": "Dell",
  "model": "PowerEdge R640",
  "aliases": ["R640"],                 // what people actually search for
  "typeSlug": "server",                // see lib/specs/deviceTypes.ts
  "uHeight": 1,
  "mountWidth": "19in",                // usually omitted — see below
  "depthMm": 733,
  "powerIdleW": 90,                    // measured or from the datasheet
  "powerMaxW": 750,
  "releaseYear": 2017,
  "sourceUrl": "https://…",            // where the figures came from
  "ports": [
    { "labelPrefix": "iDRAC", "kind": "rj45", "count": 1, "speedMbps": 1000, "face": "rear" },
    { "labelPrefix": "GbE",   "kind": "rj45", "count": 4, "speedMbps": 1000, "face": "rear" },
    { "labelPrefix": "PSU",   "kind": "c14",  "count": 2, "face": "rear" }
  ],
  "defaultSpecs": { "kind": "compute" }
}
```

Then:

```bash
npm run catalog:validate
```

**A few conventions.**

- `sourceUrl` should point at something a reviewer can check. Power figures in
  particular are easy to get wrong.
- **Leave `mountWidth` out unless it is wrong.** It is worked out from the
  entry: 0U is earless, a fraction-width 1U unit is a 10" box, and anything
  else on rails is 19" gear. Set it by hand for the exception — a full-width
  1U model that is really a desktop unit with optional ears (`"10in"`), or a
  blanking panel and shelf sold in every rack width (`"any"`). Getting it
  wrong means a 19" server can be mounted in a 10" rack, or a 10" switch
  cannot go in one.
- Prefer a sensible *typical* configuration in `defaultSpecs` over a maxed-out
  one. Users edit from there, and most people's R730xd is not fully populated.
- Different physical devices get different entries. A Raspberry Compute Module 5 with 4gb RAM and 16gb EMMC is a separate device from one with 8gb RAM and no EMMC, and as such deserves a separate entry.
- A run of identical ports is one entry with a `count`, not twenty entries.
- One vendor per file. HP and HPE are different companies.
- **Never rename a slug.** Catalogue values are copied into a device when it is
  created, so a renamed slug orphans itself in every lab already built on it.

Adding a whole new *kind* of device means a new entry in
`lib/specs/deviceTypes.ts` and a faceplate case in
`components/floor/Faceplate.tsx`. Both files are short and the existing entries
are the documentation. Its `group` decides which category directory it belongs
in, so add it there too.

**Things that carry other things.** A device type's `hosting` field says
whether it can — `"shelf"` for something held on a surface, `"attached"` for a
board bolted to another board, `null` for everything else. A carried device
claims no rack unit of its own whichever it is, and the `HOSTING` table beside
it supplies the wording and the drawing mode, so nothing else needs a special
case for shelves. That is how a Raspberry Pi takes HATs and a carrier board
takes a compute module. The rules about what may go where — no loops, nothing
stacked deeper than `MAX_ATTACH_DEPTH` — live with the other placement rules in
`lib/editor/occupancy.ts` and run on both the form and the server action.

## Adding software

[`catalog/software/`](catalog/software/) follows the same idea, filed by kind,
then OS family, then what the thing does:

```
software/os/linux/server.json       debian, ubuntu-server, rocky-linux, …
software/os/appliance/firewall.json opnsense, pfsense
software/hypervisor/bare-metal.json proxmox-ve, esxi, xcp-ng
software/service/media.json         jellyfin, plex, immich
```

An entry's `kind` has to match the directory it sits in. Purpose-built
distributions go under `os/appliance/` rather than the kernel they are built
on, because that is where people look for them.

## Code

```bash
npm install
npm run seed:dev
npm run dev
```

Before opening a pull request:

```bash
npm run typecheck && npm run lint && npm test && npm run catalog:validate
```

**Things worth knowing.**

- **Masking is a chokepoint, not a sprinkling.** Every public route loads the
  lab through `publicLab()` in `lib/lab/serializePublic.ts`. If you add a field
  that could identify someone or their hardware, mask it there and add it to
  `lib/lab/policy.ts`. There is a test that asserts no hidden value appears
  anywhere in the serialised payload.
- **Every mutation goes through `adminAction`.** It checks the session, parses
  input with zod and writes an audit entry. A server action that does not use it
  is a security hole.
- **Placement rules live in one place.** `lib/editor/occupancy.ts` is used by
  the renderer, the drag interaction *and* the server action, so the preview can
  never promise something the save will reject.
- **Keyboard support is not optional.** Anything draggable must also be movable
  with the arrow keys, because placing hardware is the core interaction and it
  should not require a mouse.

## Reporting bugs

Include what you ran it on (Docker or bare metal, and the Node version), what
you expected, and what happened. If it is a rendering problem, a screenshot
saves a lot of back and forth.
