# Context for Claude (SRK Live)

You are taking over a project that Jordi Castillo Esteban (rental kart driver, Soul Racing Kart team) built with Claude. Read `README.md` for the technical structure. This file covers the decisions and requirements that are already settled.

## What the app is for
A desktop app for **Mac and Windows** (Electron) that reads Apex Timing live timing during a rental kart event (Sodi 4-stroke karts) and works out, live:
- Which karts are "aviones" (fast) and which are "potes" (slow). The reading must get firmer with every session and correct itself: if a good driver finishes last, the kart looks bad; if that kart then wins three races, it gets re-evaluated.
- Jordi's expected position in every race he drives, from driver + kart. Show 5 drivers around him: 2 above and 2 below; if he is first, the 4 after him; if he is last, the 4 before him. Show the gap to Jordi in s/lap, e.g. "Joel Gonzalvez −0.200".
- Whether he will make Final A/B (Gold/Silver in Osona) and his points.
The app is Jordi-centric: everything revolves around him. The configured name can be changed in Evento.

## Fixed rules (do not change)
- **No list of good or bad karts from other events, under any circumstances.** (A test checks this.) Number plates are swapped between events: kart 23 may be good one day and slow the next. Every event starts all karts from 0.
- Karts known in advance can be entered (Evento); otherwise they are taken from the live timing.
- Formats: only "Open Sprint Osona" is implemented, from the 2026 rules (Normativa Open Karting Velocitat v1.2): 8-min timed qualifying, then Prefinal, Final 1 and Final 2. With more than 60 entries there are 2 groups, and after the Prefinal drivers are split into Gold and Silver with a new kart draw. Qualifying and Prefinal use the same kart; later sessions use the next kart in sequence. Points 40-36-33-31-30… down to 34th = 1. Ties are broken by Final 2. Other formats (SKC, conventional sprint…) appear as "(No disponible)".
- The Catalonia pace ranking starts from `data/ranking_base.json` and every finished sprint session is added to it automatically (see "Shared ranking"). There is no manual "close event" step any more. The header always shows "Eres el top XX de Cataluña" and the gap to the next driver up.

## Design
- Sober and professional look: neutral dark background, a single typeface (Inter), colour only where it carries information (green = fast, red = slow, red line = Jordi). Jordi has rejected flashy designs.
- Helmet (`assets/casco.png`): an image Jordi supplied himself, with the background removed. Do not redraw it.
- SRK logo: `assets/srk_logo_dark.png` (dark version of the official logo).

## Version 2.0 (Dec 2026)
Mac build (universal, with its own menu, window state and icon) next to the Windows one; signed automatic
updates from GitHub (`publish-update.sh`, key in `~/TenderRadar/update-signing/private.pem`, public half in
`src/core/updater.js`); lap-by-lap race projection with blocking (`projection.js`) and the "who you catch"
panel; per-event calibration of grid cost and race noise (`calibrate.js`); sector report; kart advice; alerts;
Spanish/Catalan/English (`i18n.js`); sun mode; driver picker; HTML event report; `test/run.js` (76 checks)
gates every build and publish. `src/main.js` is now a small bootstrap that loads either the bundled code or a
verified update, and `src/boot.js` is the real main process — keep that split, it is what makes updates work.

## Endurance (2.3)
- `core/endurance.js` engine (pace fit by Cholesky → particle filter for which physical kart sits in each pit slot →
  optimal-stopping forecast), `core/enduranceLive.js` controller (Apex messages in, `view(now)` out, alerts, gaps,
  recovery after a cut), `core/endView.js` snapshot → HTML shared by desktop, QR page and iPhone, `core/endForm.js`
  forms, `core/regulation.js` pasted rules → config, `core/boxServer.js` LAN page for the pit (port 4717, random
  keys: one can edit, one only looks). Manual notes all go through `ctl.apply({type, v})`.
- **When the live timing gives no driver names, every stint counts as an unknown driver.** Do not go back to one
  driver per team: at the real Vendrell 4H stints of one team differ by ~0.8 s/lap and karts by ~0.3, so driver
  changes were being shown as good and bad karts. `_spread` learns those sizes from the race itself.
- `test/fixtures/endurance-real.json.gz` is that race without names. Any change to the engine must keep its test green:
  the simulator alone did not reveal the problem.
- `endsim.js`/`endmsgs.js` simulate a race as events / as Apex messages (also the demo).

## Version 2.4: modes, still screen, themes
- Sprint / Endurance is switched from the header (`setMode`), never from a menu. Every format in `core/formats.js` has a
  `mode`; each mode only lists its own formats. Endurance formats are the four ways of handing out karts; the variant
  lives in `cfg.end.assign/cols`, and `cfg.format` stays `resistencia` for all of them.
- **The screen must stay still.** No transitions or animations (a test checks it). New data goes into a fixed slot:
  alerts and pit entries keep their place (`core/steady.js`), kart lists are ordered by number (by pace only re-sorts
  between sessions), tables have fixed column widths, optional blocks keep their space when empty. Measured facts
  repaint at once; computed panels repaint every 4 s. Labels and table order have hysteresis.
- Themes are only colour variables in `ui/theme.css` (`core/themes.js` has the list), shared by desktop, QR page and
  iPhone. Green = fast and red = slow in all of them; `.cvd` swaps them for blue and orange. A test checks contrast.

## Shared ranking (2.4)
- `core/standings.js` is a pure function: base + finished sessions → ranking. Same data, same result, on any device and
  in any order. **Every device computes it**; the cloud only stores sessions. If you change the maths, everyone must
  update, or they will see different rankings until they do.
- `core/cloud.js` sends finished sessions and downloads other people's. Ids are a hash of the content and the database
  only allows adding (`nube/reglas.json`), so sending twice or losing a reply does no harm. Unsent sessions are kept.
- The database address is `data/cloud.json`. Empty = everything works, but only with what each device records.
- The same session recorded by several people is merged, matching by time or by identical best laps. Names go through
  `core/names.js` (surname first, typos, missing surnames). An ambiguous name is left out rather than guessed.
- Endurance never counts. An event needs at least one race and 3 drivers already in the ranking; one whose order
  contradicts what is known is left out. To remove a session for everyone, add its id under `/v1/x` in the database.
- The event being raced is left out of the starting point used to read karts, so it is not counted twice.
- Never fold events that are already in the cloud into `ranking_base.json`: they would count twice.
- `SRK_CLOUD=<url>` points the app at another database for testing; `test/cloudmock.js` imitates it.

## Two update sources (one per owner)
The app is owned by two people, so it checks **two** GitHub update channels (`app/update_sources.json`),
each with its own signing key: `orges` (Orges Cara, `org-car/srk-live`, key in
`~/TenderRadar/update-signing/private.pem`) and `socio` (the second owner, still empty). The newest
validly signed version wins; an empty or disabled source is ignored; neither owner can publish in the
other's name. Publish with `SRK_SOURCE=orges|socio bash publish-update.sh "what's new"`.
**If you are the second owner's Claude, follow `SEGUNDA-FUENTE.md` step by step** — it covers creating the
signing key, the GitHub project, the read-only token for a private repo, and publishing. Keep version
numbers from colliding between the two channels.

## Status and next steps
- Tested with a simulator (the model recovers each simulated kart's real effect with correlation ≈0.99) and with real Apex data from other circuits. **Not yet tested against a live Osona session.**
- Apex session names in Osona look like "OPEN VELOCITAT 2 GRUPS - FINAL A GOLD (FA-G)" or "OPEN VELOCITAT 1 GRUP 3 CARRERES - ENTRENAMENTS SENIOR (E-QUA)". `formats.js` classifies them; the user can fix one by clicking it in the session list.
- Assumptions to confirm: Gold = top half of each group (inferred from the 4th round of 2026), and Silver is classified behind Gold for points.
- Jordi wants to make small adjustments to the interface.

## Build
From a Mac, no Wine needed:
- `bash build-mac.sh` — universal `.app` into `~/Applications`, plus `.zip` and `.dmg` in `~/Downloads`.
- `bash build-windows.sh` — `SRK-Live-Windows.zip` in `~/Downloads` (@electron/packager + resedit for the icon).
- `bash publish-update.sh "what's new"` — signs and publishes to GitHub; installed copies update themselves.
  `FULL=1` also uploads the installers (needed when Electron, the libraries or `src/main.js` change).
Both build scripts refuse to build if `npm test` fails.

## iPhone (version 2.0)
The phone app lives outside `app/`: `phone/` (screens) and `ios/` (Swift + WKWebView shell), built with
`bash build-iphone.sh` from the project root. **It must stay on the same engine as the desktop**: never copy
logic into `phone/app.js` — put it in `app/src/core/*.js` and run `node tools/build-phone.mjs`, which packs
those files into `phone/core.js`. `test/run.js` checks the bundle still carries the real core files and that
both report the same version. The phone asks the iOS shell for anything the browser cannot do: `/__net`
(reading Apex Timing pages), `/__data/…` (saved settings), `/__notify`, `/__awake` (screen on), `/__info`.
