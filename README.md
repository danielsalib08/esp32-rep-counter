# ESP32 Wearable Rep Counter

A wearable device that counts exercise reps, rejects fake movements, and detects fatigue by tracking how much each rep slows down. Built from scratch on an ESP32 by an engineering student with zero prior microcontroller experience.

![ESP32 rep counter prototype running on a power bank](IMG_8199.jpeg)

> **Follow the build on TikTok:** https://www.tiktok.com/@salib.sculpts

## Features

- **Automatic rep counting** from a forearm-mounted motion sensor
- **Fatigue detection:** times every rep, compares it to the first rep of the set, and flags **TIRED** at 20% slower
- **Shake rejection (gravity gating):** ignores jerks and shakes in any direction
- **Auto-calibration:** learns its own thresholds, so it adapts to different users and mounting positions
- **Start/stop sessions** with a 1.5 s grace period, shown on a built-in OLED screen (READY, REPS, TIRED, DONE)
- **Runs on battery** from a USB power bank, no computer needed

## Results

| Test | Result |
|---|---|
| 10 controlled curls, no weight | 10/10 |
| 10 curls with a gallon jug | 10/10 |
| Side-to-side and up-and-down shaking | 0 false reps |
| Steady-pace set | 10/10, rep time within 2% of baseline |
| 5 normal reps, then 5 deliberately slow | Flagged TIRED as reps slowed; final rep 68% slower |
| Curling the jug to real fatigue | Flagged TIRED at rep 10 of 13; final rep 44% slower |

## How it works

The firmware runs a signal processing loop at about 50 Hz:

1. **Sense:** reads acceleration from an MPU-6500 over I2C and converts it to units of gravity (g).
2. **Shake check:** during a real curl the arm rotates, so total acceleration stays near 1 g. If it differs from 1 g by more than 0.9 g, counting pauses for 0.5 s. The 0.9 g limit was chosen from measured data: fast real curls peaked near 0.8 g, shakes near 1.2 g.
3. **Filter:** an exponential moving average (factor 0.1) smooths out noise.
4. **Auto-calibrate:** tracks the signal's low and high points (old extremes fade over time) and sets detection lines at 40% and 70% of that range.
5. **Detect:** a rep counts when the signal rises above the upper line and falls back below the lower line (hysteresis), with a minimum 0.5 g range, 0.8 s between reps, and 0.3 s from top to bottom.
6. **Time and display:** each rep is timed from when the arm leaves the bottom until it returns. Slowdown = (rep time − first rep time) / first rep time.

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
3. Open `rep_counter_v5/rep_counter_v5.ino`, select **ESP32 Dev Module** and your COM port, and upload.
4. Strap the sensor to your forearm, press the button to start, and curl.

## Version history

| Version | What changed |
|---|---|
| v1 | Threshold detection with hysteresis and a minimum rep time |
| v2 | Live count on the OLED screen |
| v3 | Auto-calibrating thresholds |
| v4 | Start/stop sessions and gravity-gated shake rejection |
| v5 | Rep timing and fatigue detection |

## Limitations

- Measures rep **time**, not true bar velocity.
- Tuned for bicep curls with the sensor on the forearm.
- Breadboard wiring can loosen when worn; a soldered build is next.

## Roadmap

- Selectable exercise modes (press, row, and more)
- Bluetooth connection to a phone app
- Soldered prototype units for outside testers
- Custom PCB and enclosure
