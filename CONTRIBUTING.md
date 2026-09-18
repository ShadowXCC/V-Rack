# Contributing to V-Rack

## Adding hardware to the catalogue

This is the most useful thing you can contribute, and it needs no TypeScript.

The catalogue is plain JSON under [`catalog/devices/`](catalog/devices/). Find
the file for the vendor (or add one), append a model, and open a pull request.
CI validates every entry, so a mistake is caught in review rather than at
somebody's runtime.

```jsonc
{
  "slug": "dell-poweredge-r640",       // unique, lower-case, hyphenated
  "vendor": "Dell",
  "model": "PowerEdge R640",
  "aliases": ["R640"],                 // what people actually search for
  "typeSlug": "server",                // see lib/specs/deviceTypes.ts
  "uHeight": 1,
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
- Prefer a sensible *typical* configuration in `defaultSpecs` over a maxed-out
  one. Users edit from there, and most people's R730xd is not fully populated.
- A run of identical ports is one entry with a `count`, not twenty entries.
- If you added a new file, add one import line to `lib/catalog/index.ts`. That
  is the only code change a catalogue contribution needs.

Adding a whole new *kind* of device means a new entry in
`lib/specs/deviceTypes.ts` and a faceplate case in
`components/floor/Faceplate.tsx`. Both files are short and the existing entries
are the documentation.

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
