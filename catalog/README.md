# The hardware catalogue

Plain JSON describing real equipment, so that picking "PowerEdge R730xd" fills
in 2U, the power figures, the rear ports and a sensible starting specification
instead of making everyone retype them.

## Layout

```
catalog/
  devices/
    dell.json                # one file per vendor or theme
    ubiquiti.json
    networking.json
    …
  software.json              # operating systems, hypervisors, services
```

## Two rules that matter

**Catalogue values are copied, never referenced.** When a device is created from
a model, the values are written into that device's own row. Correcting an entry
here improves it for the next person; it never reaches back and rewrites a lab
somebody already documented.

**Every entry is validated.** `npm run catalog:validate` runs in CI and checks
the schema, duplicate slugs, impossible power figures and mismatched
specification kinds.

## Adding a model

See [CONTRIBUTING.md](../CONTRIBUTING.md) for the full field reference. The
short version: copy a neighbouring entry, change the values, cite a
`sourceUrl`, and run the validator.

Missing vendors, unusual rack form factors and non-standard "racks" are all
welcome — the LackRack is in here for a reason.
