# Admin Desk fonts

Self-hosted typefaces for the Admin Desk. `styles/index.css` loads them with
`@font-face` and a relative URL, so Vite bundles them into `admin/dist/assets/`
and the game server serves them from `/admin/assets/` under its
`font-src 'self'` policy. Nothing is fetched from a font host.

| Family | File | Axis | Licence file |
| --- | --- | --- | --- |
| Plus Jakarta Sans (UI) | `plus-jakarta-sans-latin-wght.woff2` | `wght` 200 to 800; the Desk uses 450, 550 and 650 | `OFL-plus-jakarta-sans.txt` |
| JetBrains Mono (IDs and code) | `jetbrains-mono-latin-wght.woff2` | `wght` 400 to 800; the Desk uses 450 and 550 | `OFL-jetbrains-mono.txt` |

## Source

- Both files are the `latin` subset that Google Fonts serves from
  `fonts.gstatic.com` (the same files the Google Fonts CSS API returns for the
  family). Each is a variable WOFF2 with a single `wght` axis, checked with
  fontTools: the `wght` axis and `woff2` flavour were read from the file.
- Licence text: `OFL-plus-jakarta-sans.txt` from
  `github.com/google/fonts` (`ofl/plusjakartasans/OFL.txt`) and
  `OFL-jetbrains-mono.txt` from `ofl/jetbrainsmono/OFL.txt`. Copyright lines:
  "Copyright 2020 The Plus Jakarta Sans Project Authors
  (https://github.com/tokotype/PlusJakartaSans)" and "Copyright 2020 The
  JetBrains Mono Project Authors (https://github.com/JetBrains/JetBrainsMono)".
- Both licences are SIL Open Font License 1.1 with no Reserved Font Name.

## Licence obligations

The OFL requires the licence text to travel with the font files. Keep the two
`OFL-*.txt` files beside the fonts whenever the fonts are redistributed.

## Not used here

The game's own fonts (IBM Plex Mono, Jersey 15, Pixelify Sans, Silkscreen)
live in the game's `public/assets/fonts/`. The Admin Desk no longer loads them.
