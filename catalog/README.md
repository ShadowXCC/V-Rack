# The hardware catalogue

Plain JSON describing real equipment, so that picking "PowerEdge R730xd" fills
in 2U, the power figures, the rear ports and a sensible starting specification
instead of making everyone retype them.

## The path is the taxonomy

A file's location says what is inside it, and `npm run catalog:validate` proves
the two agree. There is no index to update and nothing to register — the app
reads whatever is on disk.

```
catalog/
  devices/<category>/<vendor>.json
  software/<kind>/<family>/<group>.json
```

**Devices** are filed by what they are, then who makes them:

```
devices/
  compute/     dell.json, hpe.json, raspberry-pi.json, …
  network/     aruba.json, ubiquiti.json, mikrotik.json, …
  storage/     synology.json, netapp.json, …
  power/       apc.json, generic.json
  passive/     generic.json
  peripheral/  pikvm.json, generic.json
  cloud/       amazon-web-services.json, microsoft-azure.json, google-cloud.json, …
```

The categories are exactly the sections in the catalogue palette, and a
model's category is its `typeSlug`'s group — a `switch` is `network/`, a `nas`
is `storage/`, an EC2 instance is `cloud/`. A category with nothing in it yet,
like `other/`, simply has no directory.

Cloud services are only offered in a cloud location, and hardware never is. The
only port a cloud service can have is a `tunnel`. **One vendor per file**: the file name is the vendor, lower-cased
and hyphenated. HP and HPE are different companies and get different files.

Parts that bolt onto other parts are filed by who makes them like anything
else: a HAT is an `expansion-board`, a Compute Module is a `compute-module`,
and the board either plugs into is a `carrier-board` — all three are `compute`,
so they sit in `compute/<vendor>.json` beside the boards they belong to.

A vendor that sells into more than one category gets a file in each, so Dell
appears as both `compute/dell.json` and `storage/dell.json`. That is the point:
you never have to decide which category a vendor "really" belongs to.

**Software** is filed by kind, then — for operating systems — by family, then by
what it does:

```
software/
  os/windows/server.json      os/linux/server.json    os/bsd/server.json
  os/windows/desktop.json     os/linux/desktop.json   os/macos/desktop.json
  os/appliance/storage.json   os/appliance/firewall.json
  hypervisor/bare-metal.json
  container/runtime.json      container/orchestrator.json
  service/media.json          service/network.json    service/monitoring.json
  service/storage.json        service/security.json   service/automation.json
```

Hardware is browsed by brand and software by job, so device files are vendors
and software files are functions. Purpose-built distributions live under
`os/appliance/` rather than the kernel they are built on: pfSense is FreeBSD
underneath, but nobody goes looking for it there.

## Two rules that matter

**Catalogue values are copied, never referenced.** When a device is created from
a model, the values are written into that device's own row. Correcting an entry
here improves it for the next person; it never reaches back and rewrites a lab
somebody already documented. The corollary is that **slugs are permanent** —
renaming one orphans it in every lab already built on it, so the validator
checks that the demo lab's slugs still resolve.

**Width is inferred, not typed out.** An entry's U height and width fraction
say what rails it needs — 0U has no ears, a fraction-width 1U unit is a 10"
desktop box, everything else on rails is 19". `mountWidth` is only written down
for the exceptions, and it is what stops a PowerEdge being mounted in a 10"
rack. See [CONTRIBUTING.md](../CONTRIBUTING.md).

**Every entry is validated.** `npm run catalog:validate` runs in CI and checks
the schema, the category and vendor a file's path claims, duplicate slugs,
impossible power figures and mismatched specification kinds.

## Adding a model

See [CONTRIBUTING.md](../CONTRIBUTING.md) for the full field reference. The
short version: copy a neighbouring entry into the right
`<category>/<vendor>.json`, change the values, cite a `sourceUrl`, and run the
validator. There is no code to touch.

Missing vendors, unusual rack form factors and non-standard "racks" are all
welcome — the LackRack is in here for a reason.
