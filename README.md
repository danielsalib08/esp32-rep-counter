# ESP32 Wearable Rep Counter + SalibSculpts phone app

A wrist-worn device that counts exercise reps across five exercise types, rejects movements that don't match the selected exercise, ends sets on its own, tracks fatigue by how much each rep slows down, and streams every set to a phone app over Bluetooth. Built from scratch on an ESP32 by an engineering student with zero prior microcontroller experience, then redesigned from recorded sensor data.

![ESP32 rep counter prototype running on a power bank](IMG_8199.jpeg)

> **Follow the build on TikTok:** https://www.tiktok.com/@salib.sculpts
>
> **Phone app (live):** https://danielsalib08.github.io/esp32-rep-counter/app/ (iPhone: open it in the free **Bluefy** browser, since Safari has no Web Bluetooth)

## Where things stand (Dec 2026)

| Part | Status |
|---|---|
| Counting firmware | **v16**: all 5 modes count their own exercise 5/5 and reject the wrong ones, worn on the watch side of the wrist |
| Bluetooth firmware | **v17** = v16 + BLE. Confirmed on device: reps show up live on the phone |
| Hands-free workouts | **v18** + app: hit Start and the watch runs the whole plan (exercise, reps, rest, next exercise, end). Replay-tested on the saved recordings; on-device test next |
| Phone app v1 | Live reps, rest timer, set log. Confirmed working on iPhone in Bluefy |
| Phone app v2 | Full app (setup, 82-exercise library, splits, workout flow, progress). Built and tested in a desktop browser, phone test next |
| Soldered build | Moving from breadboard to an Adafruit ESP32 Feather V2 with a LiPo battery (`firmware/feather/`) |

## Repo layout

| Folder | What's in it |
|---|---|
| `firmware/rep_counter_vNN/` | Every firmware version for the breadboard ESP32 dev board (v5, v9.1, v10 to v18). **Latest: `rep_counter_v18`** |
| `firmware/feather/` | Same firmware with pins changed for the Adafruit ESP32 Feather V2 (soldered build). **Latest: `rep_counter_v18_feather`** |
| `app/` | The phone web app (`index.html`, `style.css`, `exercises.js`, `app.js`), hosted with GitHub Pages |
| `tools/` | `axis_explorer.ino` (raw data streamer), `rep_logger.py` (saves serial data to CSV), `analyze.py` (signal stats) |
| `tools/sim/` | `sim.py` replays any firmware setting on the saved recordings; `matrix.py` prints the count for every recording in every mode |
| `tools/sim/firmware_replay/` | Compiles the real `.ino` on a computer with fake hardware and plays recordings through it (whole hands-free workouts, false-set checks) |
| `data/` | `all_recordings.csv` (every recorded set, about 52k samples) and `recordings_summary.csv` |

## Device features (v18)

- **Five exercise modes:** curl, tricep extension, lateral raise, row, shoulder press (hold the button to switch)
- **Movement-direction detection:** combines all three accelerometer axes into one signal along the direction the arm actually moves, so no axis has to be chosen
- **Exercise signatures:** each mode only accepts reps whose total 3D movement, average forearm tilt and (for curls vs. raises) palm direction at the top of the rep fit that exercise
- **Watch-side wear (v14+):** a `WATCH_SIDE` flag flips the y and z axes so the device can be worn like a watch while using the bands measured palm side
- **Auto-end:** the set closes 8 seconds after the last rep, no stop button needed
- **Smart start:** waits until the arm is held still (HOLD, then GO) and learns the rest position
- **Shake rejection (gravity gating)** and a **rhythm check** that removes a final "rep" that came much sooner or later than the set's pace
- **Fatigue detection:** times each rep against the first rep and shows TIRED at 20% slower
- **Bluetooth (v17):** shows up as `RepCounter` and sends one short text line whenever something changes (see below)
- **Hands-free workouts (v18):** the app sends the plan, then the watch shows the exercise, set X of Y, weight and live reps; ends the set 8 s after the last rep; counts down rest from that last rep (longer for compounds); waits until you hold still in your start position and actually lift before the next set starts (moving around between sets just re-arms it, a single stray "rep" is thrown away); switches mode for the next exercise by itself; shows WORKOUT DONE at the end. It remembers every set, so the phone can stay locked in a pocket and catch up after. Buttons are optional: tap = end set / skip rest, hold = next exercise

## Results

All on-device tests are 5-rep sets, sensor on the watch side unless noted.

| Mode | Right exercise | Wrong exercises tried |
|---|---|---|
| CURL | curls 5/5 | lateral raises 0, rows 0 (v11, palm side), raises 0 (v14) |
| EXTEND | extensions 5/5 | presses 0 (v12+) |
| RAISE | raises 5/5 (v15) | curls 0 |
| ROW | rows 5/5 (v15) | curls 0 |
| PRESS | presses 5/5 (v16) | curls 0, extensions 0 |

Earlier tests that still hold:

| Test | Result |
|---|---|
| Press set ending with a curl-like weight drop | 5/5, drop rejected, set auto-ended |
| Hard shaking in every direction | 0 false reps |
| Curling a weighted jug to real fatigue (v5) | Flagged TIRED at rep 10 of 13 |
| Replay of every saved recording after each change (v11 to v16) | Each mode counts its own exercise, no new false counts |

## How it was designed: data first

Early versions only watched one axis and were tuned by hand. To support more exercises, I built a recording pipeline and let the data drive each change:

1. **Record:** `tools/axis_explorer.ino` streams raw accelerometer and gyroscope data; `tools/rep_logger.py` saves it to CSV on the computer.
2. **Analyze:** `tools/analyze.py` reports each signal's swing and how many reps a detector would find.
3. **Simulate:** each new detection idea was run against every recording before being flashed to the board (`tools/sim/sim.py`, `tools/sim/matrix.py`, recordings in `data/`).
4. **Verify on device:** later firmware streams its own state (reps, rejections) so wrong counts can be replayed and traced.

What the data showed across six exercises:

| Exercise | Main signal | Swing per rep | Total movement per rep | Avg forearm tilt per rep |
|---|---|---|---|---|
| Bicep / hammer curl | x-axis tilt | 0.8 to 1.45 g | 0.79 to 1.41 g | -0.58 to +0.09 |
| Tricep extension | y-axis tilt | 1.27 to 1.57 g | 0.73 to 1.27 g | +0.47 to +0.75 |
| Lateral raise | x-axis tilt | 0.60 to 0.71 g | 0.71 to 0.80 g | about -0.57 |
| Bent-over row | x-axis | 0.30 to 0.59 g | 0.24 to 0.62 g | -0.75 to -0.91 |
| Shoulder press | y-axis | 0.25 to 0.67 g | 0.24 to 0.52 g | +0.64 to +1.10 |

Bugs found by replaying recordings, and their fixes:

- **Double count on the first rep:** a small axis finished a "rep" halfway through a curl. Fix: only the dominant movement may count, later replaced by movement-direction projection.
- **Missed first rep on presses and rows:** the detector assumed reps start by moving "up". Fix: the rep direction is learned from the first real movement away from rest.
- **Extra rep when reaching for the stop button:** fixed with auto-end plus a two-way rhythm check.
- **Curl-like drop counted during a press set:** the drop looked press-sized along the press direction (0.65 g) but was 1.94 g of total movement. Fix: exercise signatures use total 3D movement.

What the data showed later (v11 to v16):

- **Curls vs. lateral raises** move about the same amount with the same forearm tilt. The difference is which way the palm faces at the top: z at the top of the rep is -0.12 to +0.61 for curls and -0.43 to -0.86 for raises (v11).
- **Presses slipping into EXTEND** were 0.51 to 0.57 g reps, while extensions are 0.73 g and up, so EXTEND's minimum went to 0.65 g (v12) and PRESS's maximum to 0.65 g (v16).
- **Every recording through v13 was made with the sensor on the palm side.** Wearing it like a watch is a 180 degree turn around the forearm, so y and z flip (v14). Watch-side raises were smaller (0.56 to 0.79 g) and rows rotated more, which v15 adjusted for.
- **Raise size varies a lot between sessions** (0.56 to 1.14 g), so the raise band is wide.

## How it works

1. **Sense:** reads the MPU-6500 accelerometer over I2C at about 50 Hz and converts to g. With `WATCH_SIDE` on, y and z are flipped right away.
2. **Shake check:** during real reps total acceleration stays near 1 g; if it differs by more than 0.9 g, counting pauses for 0.5 s.
3. **Filter:** exponential moving average (factor 0.1) on all three axes.
4. **Start:** after the button is tapped, waits for stillness, then stores the rest position.
5. **Project:** finds the direction from rest to the farthest point of the first rep and projects the motion onto it, giving one signal.
6. **Detect:** adaptive high/low lines (70% / 40% of the learned range, minimum 0.18 g) with hysteresis and timing checks.
7. **Classify:** accepts a rep only if its total 3D movement, average forearm tilt and top-of-rep palm direction fit the selected exercise.
8. **End, display, send:** auto-ends 8 s after the last rep; the OLED shows mode, count, rep time and slowdown; the same info goes out over Bluetooth.

### Current mode settings (v16/v17)

| Mode | Movement (g) | Avg forearm tilt (x) | Palm at top (z) |
|---|---|---|---|
| CURL | 0.55 to 1.80 | -0.60 to 0.28 | above -0.28 |
| EXTEND | 0.65 to 1.60 | 0.28 to 1.2 | any |
| RAISE | 0.50 to 1.35 | -0.75 to 0.20 | below -0.28 |
| ROW | 0.15 to 0.80 | -1.2 to -0.60 | any |
| PRESS | 0.15 to 0.65 | 0.30 to 1.3 | any |

### Bluetooth format (v17, v18)

- Device name `RepCounter`, service `7a1e0001-5e9c-4b8a-9d3f-2c6b8e4f1a01`, notify characteristic `7a1e0002-5e9c-4b8a-9d3f-2c6b8e4f1a01`
- Each message is one line: `state,set,mode,reps,tired,lastRepSec,slowdownPct,rejected,ms`, for example `REPS,3,CURL,7,0,1.42,12,0,183250`
- `state` is READY, HOLD, GO, REPS, TIRED or DONE. Messages are only sent when something changes (new rep, mode change, set start or end)
- v18, during a hands-free workout: 4 more fields `,ex,setInEx,restLeft,planId`, `set` = sets done in the workout, and states WAIT (waiting for your set), NEXT (moved to the next exercise), END (workout over)
- v18 write characteristic `7a1e0003-5e9c-4b8a-9d3f-2c6b8e4f1a01` (phone to watch), one command per write:
  - `P,<count>,<planId>` new plan (same id as the running one keeps progress), `E,<i>,<C/X/R/W/P/H>,<sets>,<restSec>,<goalReps>,<weight>`, `N,<i>,<name>`
  - `G` start, `J,<i>` jump to exercise i, `X` stop, `L` send every saved set as `LOG,planId,k,ex,reps,slow,restTaken,endMs,nowMs` then `LOGEND,planId,count`, `?` send the state
- Test it without the app: nRF Connect, connect to RepCounter, tap the subscribe icon on the characteristic

## Phone app

A single web page that talks to the device with Web Bluetooth. All data stays on the phone (localStorage) for now, with JSON backup and restore.

**v2 features**

- **Setup (13 steps):** name, body stats and units, experience, main goal, 1/6/12-month goals with guiding prompts, training style, split and training days, equipment, injuries, priority muscles, colors, pair the watch
- **Exercise library:** 82 exercises, each mapped to a muscle region (22 regions, e.g. upper vs. lower chest, front/side/rear delts, lats vs. upper back), the watch mode that counts it (or logged by hand), equipment, helper muscles and a short how-to. Swap suggestions per exercise
- **Splits:** presets (Daniel's 6-day split, push/pull/legs, upper/lower, Arnold, full body, bro split) or build your own
- **Workout flow:** pick the exercise and the app tells you which watch mode to use, live reps and TIRED from the watch, optional warm-ups when starting a new muscle (50% x 8, 75% x 4), failure / reps-in-reserve check after each set, rest timer (defaults based on research, adjustable), PR detection, post-workout "how are you feeling", summary and a share card
- **Progression rules:** double progression (hit the top of the range on all sets, add weight, go back to the bottom), first-set-only, or manual. Each exercise can have its own rep range
- **Progress:** weight (or estimated 1-rep max) over time per exercise, goal tracking, hard sets per muscle region per week (helper muscles count as half a set), streaks, badges, optional body weight log, full history
- **Look:** "Tech HUD" style (Chakra Petch + JetBrains Mono), SalibSculpts red/black by default, color presets plus a full custom primary/secondary picker, dark or light

**Research behind the defaults**

- Sets taken close to failure (0 to 5 reps left) work best for muscle growth (Robinson et al., 2024)
- Weekly sets per muscle have diminishing returns, and counting helper muscles as half a set fits the data best (Pelland et al., 2024)
- Rep range matters little for growth when sets go near failure (Schoenfeld et al., 2021)
- Resting more than 60 s helps a little; past about 90 s adds little more (Singer et al., 2024)
- Wrist heart-rate sensors are accurate at rest but poor during movement, so heart rate will be read between sets (Moghaddam et al., 2025)

**Version history**

| Version | What changed |
|---|---|
| v1 | Connect to the watch, live reps / state / TIRED, rest timer, today's set log, copy as CSV |
| Phase 2 | Weight + goal reps per exercise, edit sets, progress table, "go heavier" tip, full history export |
| v2 | Setup flow, exercise library, splits, full workout flow, progress dashboard, themes |
| v2.1 | Hands-free: Start sends the plan to the watch (v18), sets save themselves, the phone follows the watch, missed sets sync after a reconnect |

## Hardware

**Breadboard prototype (current)**

- ESP32 dev board
- GY-6500 accelerometer/gyroscope module (MPU-6500)
- 0.96" 128x64 I2C OLED (SSD1306)
- Push button
- Breadboard and jumper wires
- USB power bank (a USB **data** cable is needed for uploading code)

| Component pin | ESP32 pin |
|---|---|
| Sensor + screen VCC | 3V3 |
| Sensor + screen GND | GND |
| Sensor + screen SDA (shared I2C bus) | GPIO 21 |
| Sensor + screen SCL (shared I2C bus) | GPIO 22 |
| Button | GPIO 4 and GND (internal pull-up) |

**Soldered build (next): Adafruit ESP32 Feather V2**

Built-in LiPo charging, so it runs off a small battery. Use the files in `firmware/feather/`.

| Component pin | Feather V2 pin |
|---|---|
| Sensor + screen VCC / GND | 3V / GND |
| SDA | SDA (GPIO 22) |
| SCL | SCL (GPIO 20) |
| Button | A5 (GPIO 4) and GND |
| Rep flash LED | built-in LED (GPIO 13) |

GPIO 2 is avoided on the Feather because it powers the NeoPixel / STEMMA port.

## Setup

1. Install the [Arduino IDE](https://www.arduino.cc/en/software) and the **esp32 by Espressif Systems** board package (version 4.0 or newer for v17's Bluetooth).
2. In Library Manager, install **Adafruit SSD1306** and **Adafruit GFX Library**.
3. Open `firmware/rep_counter_v18/rep_counter_v18.ino` (or `firmware/feather/rep_counter_v18_feather/` for the Feather), select your board and COM port, and upload. If it says "Sketch too big", pick Tools > Partition Scheme > Huge APP.
4. Wear it like a watch (or set `WATCH_SIDE = false` for palm side). Hold the button to pick an exercise, get in the start position, tap to start, hold still until GO, and lift.
5. On the phone, open the app link in Bluefy, tap Connect, and pick RepCounter.

## Firmware version history

| Version | What changed |
|---|---|
| v1 | Threshold detection with hysteresis and a minimum rep time |
| v2 | Live count on the OLED screen |
| v3 | Auto-calibrating thresholds |
| v4 | Start/stop sessions and gravity-gated shake rejection |
| v5 | Rep timing and fatigue detection |
| v6 | Auto-axis selection, tuned from recordings of six exercises |
| v7 | Wait-for-stillness start, direction-independent detection |
| v8 | Movement-direction projection (all three axes as one signal) |
| v9.1 | Exercise modes with total-movement signatures, auto-end, two-way rhythm check |
| v10 | Forearm-tilt check separates curls from tricep extensions |
| v11 | Palm-direction check (z at the top of the rep) separates curls, raises and rows |
| v12 | EXTEND minimum 0.65 g, so presses no longer count as extensions |
| v13 | RAISE maximum 1.35 g for bigger live raises |
| v14 | `WATCH_SIDE` flag: wear it like a watch |
| v15 | Watch-side fixes: RAISE minimum 0.50 g, ROW maximum 0.80 g, ROW palm check removed |
| v16 | PRESS maximum 0.65 g, so extensions no longer count as presses |
| v17 | Bluetooth (BLE) to the phone app, counting unchanged from v16 |
| v18 | Hands-free workouts: plan from the app, auto set end, rest countdown, wait-for-lift start, auto next exercise and mode, workout end, set memory for catch-up |

## Limitations

- Tilt and palm checks assume the device sits the same way on the wrist each time (x-axis along the forearm).
- Measures rep time, not true bar velocity.
- The watch can only count the five movement families; other exercises are logged by hand in the app.
- Breadboard wiring loosens during exercise; the soldered Feather build fixes this.
- App data lives on one phone until accounts and sync are added.

## Roadmap

1. ~~Firmware v18: the phone sets the watch's mode~~ Done in v18 (whole workout runs hands-free)
2. Record and add new modes (e.g. single-arm downward extensions, flies, hammer curls as their own signature)
3. Accounts and cloud sync, then open testing to friends and the waitlist
4. Vibration motor: buzz at GO, TIRED and when rest is over (each can be turned off)
5. Wrist heart rate between sets for smarter rest times and fatigue (no chest strap)
6. Per-rep form feedback, rep speed trends
7. Soldered units for testers, then a custom PCB and a real iPhone/Android app
