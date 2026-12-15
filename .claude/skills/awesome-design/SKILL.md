---
name: awesome-design
description: "Reference design systems (colours, type scale, spacing, radii, components, tone) for 134 well-known brands and products, in DESIGN.md format. Use when the user wants a page, screen or component to look or feel like a named product or site (\"make it feel like Linear\", \"Stripe-style pricing page\", \"Apple-like\"), asks for a design direction, or wants to compare styles."
argument-hint: "<brand> [what to build]"
---

# Awesome Design

A library of DESIGN.md files, one per brand, from [VoltAgent/awesome-design-md](https://github.com/VoltAgent/awesome-design-md) (MIT, see `LICENSE`). Each file holds the brand's design tokens in YAML front matter (colours, typography scale, spacing, radii, shadows) followed by prose on layout, components, motion and voice.

## Files

- `INDEX.md`: every available brand with a one-line summary. Read this first to pick.
- `designs/<brand>.md`: the full design system for one brand (about 20–30 KB each).

## How to use

1. **Pick the reference.** If the user named a brand, open `designs/<brand>.md` (check `INDEX.md` for the exact slug, e.g. `linear.app`, `mistral.ai`). If they described a mood instead ("calm fintech", "dark dev tool", "luxury car"), read `INDEX.md` and propose two or three matching brands with one line each on why, then let the user choose.
2. **Read the whole file** before writing code. The prose matters as much as the tokens: it says where the accent colour is allowed, how dense the layout is, and what to avoid.
3. **Translate tokens into the project's system.** Declare them once as CSS custom properties (or Tailwind theme variables in this repo's Tailwind 4 setup via `@theme`), then reference only the variables. Never scatter raw hex values.
4. **Fonts:** brand-proprietary faces (e.g. "Linear Display", "Airbnb Cereal") are not licensed for reuse. Use the fallback the file names, or the closest free font (Inter, Geist, IBM Plex, etc.), and say which substitute you used.
5. **Inspired by, not a copy.** Use the system's *language* (palette logic, type rhythm, spacing, component shapes) for the user's own product. Never reproduce a brand's logo, name, wordmark, trademarked illustrations or copy, and never build something that could pass as that company's site.
6. **Mixing:** when the user wants a blend ("Linear's darkness with Airbnb's warmth"), state which tokens come from which file before building.

Works well alongside the `hallmark` skill (its craft floor still applies) and `react-bits` (for motion that fits the chosen system).
