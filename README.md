# ESP32 Wearable Rep Counter

A wearable device that counts exercise reps across five exercise types, rejects movements that don't match the selected exercise, ends sets on its own, and tracks fatigue by how much each rep slows down. Built from scratch on an ESP32 by an engineering student with zero prior microcontroller experience, then redesigned from recorded sensor data.

![ESP32 rep counter prototype running on a power bank](IMG_8199.jpeg)

> **Follow the build on TikTok:** https://www.tiktok.com/@salib.sculpts

## Features (v10)

- **Five exercise modes:** curl, tricep extension, lateral raise, row, shoulder press (hold the button to switch)
- **Movement-direction detection:** combines all three accelerometer axes into one signal along the direction the arm actually moves, so no axis has to be chosen and it works whether the rest position is at the start, end, or middle of a rep
- **Exercise signatures:** each mode only accepts reps whose total 3D movement fits that exercise; a curl-like drop (1.9 g) during a press set (0.4 to 0.5 g reps) is rejected
- **Curl vs. tricep extension (v10):** each rep's average forearm tilt must fit the mode (curls point the forearm down, extensions point it up), so doing the wrong exercise is rejected
- **Auto-end:** the set closes 8 seconds after the last rep, no stop button needed
- **Smart start:** waits until the arm is held still (HOLD, then GO) and learns the rest position
- **Shake rejection (gravity gating)** and **rhythm check** that removes a final "rep" that came much sooner or later than the set's pace
- **Fatigue detection:** times each rep against the first rep and shows TIRED at 20% slower

## Results

| Test | Result |
|---|---|
| Curls, tricep extensions, lateral raises, rows, presses (5 reps each, simulated on recordings) | All counted correctly on 19 clean recordings |
| Press set ending with a curl-like weight drop (on device) | 5/5, drop rejected, set auto-ended |
| Curls, rest, then stop (on device) | 5/5 |
| Rows with auto-end (on device) | 5/5 |
| Tricep extensions in CURL mode / curls in EXTEND mode (v10, on device) | 0 counted, 5/5 rejected each |
| Curls in CURL mode / extensions in EXTEND mode (v10, on device) | 5/5 each |
| Hard shaking in every direction | 0 false reps |
| Curling a weighted jug to real fatigue (v5) | Flagged TIRED at rep 10 of 13 |

## How it was designed: data first

Early versions only watched one axis and were tuned by hand. To support more exercises, I built a recording pipeline and let the data drive each change:

1. **Record:** `tools/axis_explorer.ino` streams raw accelerometer and gyroscope data; `tools/rep_logger.py` saves it to CSV on the computer.
2. **Analyze:** `tools/analyze.py` reports each signal's swing and how many reps a detector would find.
3. **Simulate:** each new detection idea was run against every recording before being flashed to the board.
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

## How it works

1. **Sense:** reads the MPU-6500 accelerometer over I2C at about 50 Hz and converts to g.
2. **Shake check:** during real reps total acceleration stays near 1 g; if it differs by more than 0.9 g, counting pauses for 0.5 s.
3. **Filter:** exponential moving average (factor 0.1) on all three axes.
4. **Start:** after the button is tapped, waits for stillness, then stores the rest position.
5. **Project:** finds the direction from rest to the farthest point of the first rep and projects the motion onto it, giving one signal.
6. **Detect:** adaptive high/low lines (70% / 40% of the learned range, minimum 0.18 g) with hysteresis and timing checks (0.8 s between reps, 0.3 s top to bottom).
7. **Classify:** accepts a rep only if its total 3D movement from rest and its average forearm tilt both fit the selected exercise.
8. **End and display:** auto-ends 8 s after the last rep; OLED shows mode, count, rep time, and slowdown.

## Hardware

- ESP32 dev board
- GY-6500 accelerometer/gyroscope module (MPU-6500)
- 0.96" 128x64 I2C OLED (SSD1306)
- Push button
- Breadboard and jumper wires
- USB power bank (a USB **data** cable is needed for uploading code)

## Wiring

| Component pin | ESP32 pin |
|---|---|
| Sensor + screen VCC | 3V3 |
| Sensor + screen GND | GND |
| Sensor + screen SDA (shared I2C bus) | GPIO 21 |
| Sensor + screen SCL (shared I2C bus) | GPIO 22 |
| Button | GPIO 4 and GND (internal pull-up) |

## Setup

1. Install the [Arduino IDE](https://www.arduino.cc/en/software) and the **esp32 by Espressif Systems** board package.
2. In Library Manager, install **Adafruit SSD1306** and **Adafruit GFX Library**.
3. Open `rep_counter_v10/rep_counter_v10.ino`, select **ESP32 Dev Module** and your COM port, and upload.
4. Hold the button to pick an exercise, tap to start, hold still until GO, and lift.

## Version history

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

## Limitations

- Tilt checks assume the sensor is worn the same way each time (x-axis along the forearm); the raise band is based on one recording.
- Measures rep time, not true bar velocity.
- Breadboard wiring loosens during exercise; a soldered build is next.

## Roadmap

- More recordings per exercise, and gyroscope features for exercises that tilt the same way
- Bluetooth connection to a phone app and workout logger
- Bar-velocity estimation for velocity-based training
- Soldered prototype units for outside testers, then a custom PCB
