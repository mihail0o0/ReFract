# Figma test cases

Each folder here is one comparison between Figma's Glass effect and ReFract.
Run them all with `pnpm --filter @remenex/refract-bench figma` (add `--fallback`
for the fallback tier, or case names to run only those). Strips showing
Figma | ours | difference land in `bench/report/figma/`.

```
bench/figma/<case-name>/
  background.png   the frame exported with the glass layer hidden
  glass.png        the same frame exported with the glass layer visible
  settings.json    Figma's settings (the Figma comparison page can download it)
```

Export both PNGs from the **same frame at the same scale** (2× by default).

`settings.json`:

```json
{
  "title": "Blue card, default glass",
  "scale": 2,
  "glass": {
    "lightAngle": -45,
    "lightIntensity": 80,
    "refraction": 80,
    "depth": 20,
    "dispersion": 50,
    "frost": 4,
    "splay": 0,
    "fill": "#FFFFFF",
    "fillOpacity": 20,
    "cornerRadius": 32,
    "cornerSmoothing": 60
  }
}
```

Percentages may be written as Figma shows them (`80`) or as 0–1 (`0.8`).
`box` (`{ "x", "y", "width", "height" }` in Figma units) is optional: without
it the glass is found from the difference between the two images.
The mapping from Figma's numbers to ours is `bench/src/figma.ts` (`FIGMA_MAP`).
