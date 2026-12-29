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
- The Catalonia pace ranking (`data/ranking_base.json`, 207 drivers) is updated at the end of each event with the data collected. The header always shows "Eres el top XX de Cataluña" and the gap to the next driver up.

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
