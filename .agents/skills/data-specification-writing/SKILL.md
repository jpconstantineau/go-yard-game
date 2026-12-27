---
name: data-specification-writing
description: Build and sharpen data specifications. Use when discussing data models, writing or editing a DATA-SPECIFICATION.md, or recording or editing a DATA-ADR.
---

# Data Specification Writing

Actively build and sharpen the project's data model as you design. This is the *active* discipline: challenging terms, entities, attributes, inventing edge-case scenarios, and writing the attributes, and decisions down the moment they crystallise. (Merely *reading* `GLOSSARY.md` for vocabulary is not this skill: that's a one-line habit any skill can do. This skill is for when you're changing the model, not just consuming it.)  This skill is for documenting the technical data dictionary, which extends the business glossary with technical details about the data model, including attributes, relationships, and constraints.

## File structure

Most repos have a single [bounded context](https://martinfowler.com/bliki/BoundedContext.html), in the DDD sense:

```
/
├── GLOSSARY.md
├── docs/
│   └── schema/
│       ├── 0001-event-sourced-orders.md
│       └── 0002-postgres-for-write-model.md
└── src/
```

If a `GLOSSARY-MAP.md` exists at the root, the repo has multiple contexts. The map points to where each one lives:

```
/
├── GLOSSARY-MAP.md
├── docs/
│   └── schema/                       ← data specifications
├── src/
│   ├── ordering/
│   │   ├── GLOSSARY.md
│   │   └── docs/schema/              ← context-specific data specifications
│   └── billing/
│       ├── GLOSSARY.md
│       └── docs/schema/
```

Create files lazily: only when you have something to write. If no `GLOSSARY.md` exists, create one when the first term is resolved. If no `docs/schema/` exists, create it when the first data specification is needed.

## During the session

### Challenge against the glossary

When the user uses a term that conflicts with the existing language in `GLOSSARY.md`, call it out immediately. "Your glossary defines 'cancellation' as X, but you seem to mean Y. Which is it?"

### Sharpen fuzzy language

When the user uses vague or overloaded terms, propose a precise canonical term. "You're saying 'account': do you mean the Customer or the User? Those are different things."

### Discuss concrete scenarios

When data relationships are being discussed, stress-test them with specific scenarios. Invent scenarios that probe edge cases and force the user to be precise about the boundaries between concepts.

### Cross-reference with code

When the user states how something works, check whether the code agrees. If you find a contradiction, surface it: "Your code cancels entire Orders, but you just said partial cancellation is possible. Which is right?"
