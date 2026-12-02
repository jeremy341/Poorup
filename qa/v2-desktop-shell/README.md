# Desktop shell equivalence

Build and serve the original release and the candidate on **separate disposable loopback servers**, with separate empty data directories. Build the client bundle in the candidate first. From the candidate checkout run:

```sh
POORUP_SHELL_LEGACY_URL=http://127.0.0.1:3101 POORUP_SHELL_REACT_URL=http://127.0.0.1:3102 node qa/v2-desktop-shell/compare.mjs
```

This checks the six page headers and two room headers in Chromium at 1920×1080 and 2560×1440. It uses actual room creation, saved appearance, navigation, About/back focus restoration, shortcut persistence, public-room copy restrictions and observable leave/cancel events. Each release gets its own guest and its own room IDs. Every control must have identical geometry, computed colors, typography, labels and accessible state. The decoded images must match outside the rounded control corners; at most 12 antialiased corner pixels may vary by at most two of 255 channel levels. The original build shows this Chromium variation across independent captures. The test also checks the clipboard write requested by the private-room button with a local stub, the sole active view on the unauthenticated analytics route, and fails on page errors. Set `POORUP_QA_BROWSER` for an installed Chromium binary and `POORUP_SHELL_OUT` for the PNG pairs and JSON report.
