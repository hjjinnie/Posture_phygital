# EMA brand: Google Slides template brief

Use this to build a Google Slides template (master and layouts) for EMA. The logo files are in this same folder.

## About EMA

EMA (Embodied Mindful Aesthetics) is a calm desk companion that shows a person their posture as a living form and gently invites them to move. The brand should feel light, airy, quiet and alive: soft pastel fields, lots of white space, calm and never clinical.

## Logo files (in this folder)

| File | Use |
| --- | --- |
| `ema-logo-horizontal.png` | Primary logo: halo ring + "EMA". Title and closing slides, footers. |
| `ema-logo-stacked.png` | Ring above "EMA". Centred title slides and covers. |
| `ema-logo-mark.png` | Ring only. Small corner mark on content slides, favicon-style uses. |
| `ema-halo-mark.svg` | Vector source (Slides can't import SVG; use the PNGs). |

All PNGs have transparent backgrounds. Keep clear space around the logo of at least the ring's radius. Don't recolour, stretch or add effects to it.

## Colours

| Name | Hex | Role |
| --- | --- | --- |
| Paper | `#FBFAF7` | Default slide background |
| Ink | `#1F2528` | All main text |
| Ink muted | `#596266` | Secondary text, captions, slide numbers |
| Deep sky | `#3D6B8C` | Accent text, links, small labels, the logo's core |
| Mist | `#D3E3F0` | Primary pastel field |
| Aura mint | `#CFEEE8` | Pastel field for "live" or highlighted moments |
| Peach | `#F9DCC8` | Pastel field, warm accent |
| Sage | `#D9E5DD` | Supporting pastel field |
| Line | `#E2E5E1` | Hairline dividers and table rules |

Rules:
- Most slides are Paper with Ink text. Use a pastel as a full-bleed background or one large soft panel, never several pastels fighting on one slide.
- Pair one pastel with one ink colour (Ink or Deep sky).
- **No purple, no brown or copper, no red.** No sketched or hand-drawn lines, no heavy gradients, no drop shadows.
- An optional soft gradient for the cover only: Mist → Aura mint → Peach, diagonal.

## Type

The brand font is **Avenir Next**. Google Slides doesn't offer Avenir, so use **Nunito Sans** (add it via Fonts → More fonts), the closest free match. If the deck will only ever be presented from a Mac in Keynote or exported, Avenir Next can replace it.

| Style | Font and weight | Size |
| --- | --- | --- |
| Display (cover, statements) | Nunito Sans ExtraLight (200) | 44–60 pt |
| Slide title | Nunito Sans Regular | 28–32 pt |
| Subtitle / small title | Nunito Sans SemiBold | 16–18 pt |
| Body | Nunito Sans Regular | 14–16 pt, 1.4 line spacing |
| Label | Nunito Sans Medium, ALL CAPS, wide letter spacing | 9–10 pt, Deep sky or Ink muted |

Sentence case everywhere (labels may be caps). Keep lines short and leave generous space.

## Layout

- Calm, centred compositions: content stacked on a central axis, like a quiet poster.
- Wide margins (at least 0.6 inch on a 16:9 slide). Let things breathe.
- Small ring mark (`ema-logo-mark.png`, about 0.3 inch) bottom-left on content slides, with the slide number bottom-right in Ink muted.
- Rounded corners on panels and images (soft, not bubbly).

## Layouts to create in the master

1. **Cover:** the Mist → Aura mint → Peach gradient, the stacked logo centred, a small label above ("EMA · [Topic]"), and one line of subtitle below.
2. **Section divider:** a full-bleed pastel (rotate Mist, Aura mint, Peach, Sage), with a centred display title in ExtraLight.
3. **Title and body:** Paper background, title top-left or centred, body below.
4. **Two columns:** Paper, title, two text or image columns.
5. **Statement:** a pastel background with one large centred sentence in ExtraLight (for quotes or key messages).
6. **Image and caption:** a large rounded image and a short caption in Ink muted.
7. **Data:** Paper, title, a chart area. Chart colours in order: Deep sky, then Mist, Aura mint, Peach (no other colours).
8. **Closing:** Paper, the horizontal logo centred, with contact details below in Ink muted.

## Voice for any placeholder text

Warm, plain and encouraging. No exclamation marks, no blame. For example: "A good moment to stretch.", "EMA is responding.", "You moved 6 times this hour."

## Prompt to give Claude

> Using the EMA brand brief and logo files I've attached, build a Google Slides template for EMA (16:9). Set up the master and these layouts: cover, section divider, title and body, two columns, statement, image and caption, data, and closing. Follow the brief exactly: Paper (#FBFAF7) backgrounds with Ink (#1F2528) text, one pastel per slide from Mist #D3E3F0, Aura mint #CFEEE8, Peach #F9DCC8 and Sage #D9E5DD, Deep sky #3D6B8C for accents, Nunito Sans as the font (ExtraLight for display), calm centred layouts with wide margins, and the logo PNGs as described. No purple, brown, red, sketched lines, drop shadows or heavy gradients. Fill each layout with short sample placeholder text in the brand voice so I can see how it looks.
