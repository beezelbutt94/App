# KoShiYam design tokens (from the MagicPath handoff, 11 November 2026)

Source: `KoShiYam_Design_System.md` and the HTML prototype supplied by the owner. The tokens live in
`web/app/globals.css` under `:root`.

| Token | Value | CSS variable | Role |
| --- | --- | --- | --- |
| paper / surface | #F7F4EB / #FFFCF6 | `--bg` / `--surface` | Canvas and cards |
| ink / muted | #222E24 / #526052 | `--text` / `--muted` | Content and supporting labels |
| green / lime | #233D2C / #DDEB9D | `--brand` / `--lime` | Primary actions; selected states |
| soft / amber | #E8EEE0 / #F4E0B6 | `--surface-2` / `--amber` | Neutral information; incomplete-cost warnings |
| line | #DEDED1 | `--line` | Dividers |
| focus | #9F531F | `--focus` | 3px focus outline |
| display type | Georgia, PT Serif | `--display` | h1, h2 |
| radius | 12px controls, 20px surfaces | `--radius-control` / `--radius` | Hierarchy |
| touch | 44px minimum | `.btn` | Primary actions |

## Applied so far

Tokens, serif titles, focus colour, 44px buttons, 20px cards, lime selected state, amber warnings, across every page
that uses the shared variables. The Brochures page is built with them from the start.

## Not yet applied

- The signed-in shell uses the green side navigation from 1100px; below that it keeps the top bar and the phone bottom bar.
- The landing page keeps its own teal and orange palette and hero.
- Cost card (confirmed / estimated / unknown bar), day strip and swap dialog from the prototype are not built.
- Dark mode keeps its previous palette; the handoff defines no dark tokens.
