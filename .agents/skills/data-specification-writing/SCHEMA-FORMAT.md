# SCHEMA Format

SCHEMAs live in `docs/schema/` and use sequential numbering: `0001-slug.md`, `0002-slug.md`, etc.

Create the `docs/schema/` directory lazily: only when the first SCHEMA is needed.

## Template

```md
# {Short title of the data schema}

{1-3 sentences: what's the context, what did we decide, and why.}

```

That's it. A SCHEMA can be a single paragraph. The value is in recording *that* an entity is needed and *why*, not in filling out all fields.

## Optional fields

Only include these when they add genuine value. Most SCHEMA won't need them.

- **Considered Options**: only when the rejected alternatives are worth remembering
- **Consequences**: only when non-obvious downstream effects need to be called out
- **Fields or Attributs**: only when the attributes are not obvious. Do describe the field, it's purpose, intent, data type and whether it's optional or not
- **Relationships**: only when a relationship to a different data model or SCHEMA exists

## When a decision changes

The code says _what_ the app does, and stays the source of truth for it. A SCHEMA adds _why_ and _what_. When the code moves on from an SCHEMA, write a new SCHEMA for the new data model and delete the old SCHEMA. Git keeps it. 

## Numbering

Scan `docs/SCHEMA/` for the highest existing number and increment by one.

## When to offer a SCHEMA

All three of these must be true:

1. **Hard to reverse**: the cost of changing your mind later is meaningful
2. **Surprising without context**: a future reader will look at the code and wonder "why on earth did they do it this way?" or "why on earth do these fields exist?"
3. **The result of a real trade-off**: there were genuine alternatives and you picked one for specific reasons
