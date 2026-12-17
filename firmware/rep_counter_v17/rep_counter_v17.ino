// Rep Counter v17: sends the set to your phone over Bluetooth (BLE)
// - counting logic is EXACTLY v16; nothing about what counts as a rep changed
// - shows up as "RepCounter" on the phone (nRF Connect app, or the web app)
// - one service, one notify characteristic. Each message is one line of text:
//     state,set,mode,reps,tired,lastRepSec,slowdownPct,rejected,ms
//   e.g. "REPS,3,CURL,7,0,1.42,12,0,183250"
//   state = READY / HOLD / GO / REPS / TIRED / DONE, sent only when it changes
//   (a new rep, a mode change, set start/end), never 50 times a second
// - set number counts up each time you start a set (resets on power off)
// - Serial output is unchanged, so rep_logger.py still works
// - needs esp32 core 4.0 (uses its new BLE library, nothing to install)
// - if upload says "Sketch too big": Tools > Partition Scheme > "Huge APP (3MB No OTA)"
//
// Rep Counter v16: PRESS no longer counts tricep extensions
// - PRESS maximum movement 0.80 -> 0.65 g (same line as EXTEND's minimum).
//   Presses are 0.24-0.57 g, extensions 0.73+ g. Replay: extensions in PRESS 1 -> 0,
//   every press recording unchanged.
// (from v15) watch-side fixes for RAISE and ROW
// - RAISE minimum movement 0.60 -> 0.50 g (watch-side raises were 0.56-0.79 g)
// - ROW no longer uses the palm (top z) check: watch side, rows read -0.57..+0.12
//   and wrist rotation moves it around. Tilt + size still keep curls/raises out.
// - ROW maximum movement 0.70 -> 0.80 g (watch-side rows reached 0.76 g)
// - Replay: v14+v15 watch-side raises 5/5, rows 5/5; no new false counts in any saved recording.
// (from v14) can be worn on the watch side of the wrist
// - WATCH_SIDE = true flips y and z right after reading, so all v13 settings
//   (measured palm side) still apply. Set false to wear it palm side again.
// - Serial output is the flipped (palm-side-equivalent) data.
// (from v13) RAISE accepts bigger raises
// - RAISE maximum movement 1.10 -> 1.35 g. On-device v12 raises were 0.93-1.14 g
//   (old recordings 0.71-0.80); one 1.14 g raise was rejected. Replay: that
//   recording 5/5, every other saved result unchanged.
// (from v12) EXTEND no longer counts shoulder presses
// - EXTEND minimum movement 0.50 -> 0.65 g. Presses that slipped into EXTEND
//   were 0.51-0.57 g; extensions are 0.73-1.29 g. Replay of all saved
//   recordings: presses in EXTEND 8 -> 0, every other result unchanged.
// (from v11) CURL / RAISE / ROW no longer count each other
// - NEW: each rep's "palm-face" check: the z-axis reading at the TOP of the rep.
//   Measured (36 recordings replayed): curls + hammer curls -0.12 to +0.61,
//   lateral raises -0.43 to -0.86, rows +0.06 to +0.41
//   -> CURL needs top z above -0.28, RAISE needs it below -0.28, ROW above -0.20
// - tightened bands: RAISE size 0.60-1.10 + tilt -0.75..0.20,
//   ROW size 0.15-0.70 + tilt -1.2..-0.60, CURL tilt -0.60..0.28
// - replayed on all saved recordings: each of these 3 modes counts its own
//   exercise and 0 of the other two (v10 counted raises as curls)
// - Serial also streams topz (z at the top of the last checked rep)
// (from v10)
// - each rep's average forearm tilt (x-axis, gravity) must fit the mode.
//   -> CURL only accepts forearm-down reps, EXTEND only forearm-up reps
// - wear the sensor the same way as in the recordings (x-axis along the forearm)
// (everything below is from v9.1)
// - HOLD the button (~1 s) while READY/DONE to change exercise mode:
//   CURL, EXTEND (tricep extension), RAISE (lateral raise), ROW, PRESS
// - each mode only accepts reps whose TOTAL 3D movement from rest fits that
//   exercise family (bands measured from 22 recordings), so the wrong kind of
//   movement is rejected - e.g. a curl-like drop (1.9 g) during PRESS (0.4-0.5 g)
// - set ends automatically 8 s after the last rep (no stop button needed);
//   a short press still stops the set early
// - on stop, the last rep is removed only if it broke the set's rhythm
//   (much sooner OR much later than the usual gap)
// - movement-direction detection, HOLD -> GO start, shake rejection, fatigue (from v8)
#include <Wire.h>
#include <Adafruit_GFX.h>
#include <Adafruit_SSD1306.h>
#include <BLE.h>

// ===== BLUETOOTH =====
static const BLEUUID SVC_UUID("7a1e0001-5e9c-4b8a-9d3f-2c6b8e4f1a01");
static const BLEUUID CHR_UUID("7a1e0002-5e9c-4b8a-9d3f-2c6b8e4f1a01");
BLECharacteristic repChr;
bool bleOk = false;
int setNum = 0;                   // sets started since power on

Adafruit_SSD1306 display(128, 64, &Wire, -1);
const int MPU = 0x68;

// ===== SETTINGS (from recorded data) =====
const float MIN_RANGE = 0.18;     // smallest movement that counts (g)
const float SHAKE_LIMIT = 0.9;    // gravity gating threshold (g)
const float FADE = 0.0005f;       // how fast old highs/lows fade per sample
const unsigned long GRACE = 1000; // minimum ms after start before learning begins
const int FATIGUE_LIMIT = 20;     // % slower than first rep = TIRED
const int MAX_REPS = 60;          // rep times remembered per set (for the rhythm check)
const unsigned long AUTO_END = 8000;   // set ends this long after the last rep (ms)
const unsigned long NO_START = 30000;  // give up if no rep this long after GO (ms)
const unsigned long LONG_PRESS = 800;  // hold this long to change mode (ms)

// Exercise modes: allowed TOTAL movement from rest per rep (g), measured:
//   curls 0.79-1.41, extensions 0.73-1.27, raises 0.71-0.80, rows 0.24-0.62, presses 0.24-0.52
const int NUM_MODES = 5;
const char* MODE_NAMES[NUM_MODES] = {"CURL", "EXTEND", "RAISE", "ROW", "PRESS"};
const float MOVE_MIN[NUM_MODES]   = {0.55, 0.65, 0.50, 0.15, 0.15};
const float MOVE_MAX[NUM_MODES]   = {1.80, 1.60, 1.35, 0.80, 0.65};
// Average forearm tilt (x-axis, g) allowed per rep, for each mode
//                                  CURL  EXTEND RAISE  ROW   PRESS
// (curls -0.36..+0.22, extensions +0.47..+0.90, raises -0.61..-0.02, rows -0.72..-0.94)
const float TILT_MIN[NUM_MODES] = {-0.60, 0.28, -0.75, -1.2,  0.30};
const float TILT_MAX[NUM_MODES] = { 0.28, 1.2,   0.20, -0.60, 1.3};
// z-axis (g) at the TOP of each rep (which way the palm faces), for each mode
// (curls -0.12..+0.61, raises -0.43..-0.86, rows +0.06..+0.41; EXTEND/PRESS: no check)
const float TOPZ_MIN[NUM_MODES] = {-0.28, -9.0, -9.0, -9.0,  -9.0};
const float TOPZ_MAX[NUM_MODES] = { 9.0,   9.0, -0.28, 9.0,  9.0};
// WHERE THE SENSOR IS WORN. All settings were measured with the sensor on the
// PALM side of the wrist. Watch side = same board turned over around the forearm
// line, which flips the y and z readings. true = watch side (flip them back).
const bool WATCH_SIDE = true;
int mode = 0;
// =========================================

float sm[3] = {0, 0, 0};          // smoothed x, y, z
float ref[3] = {0, 0, 0};         // used to detect stillness
float rest[3] = {0, 0, 0};        // position when the screen showed GO
float dirv[3] = {0, 0, 0};        // unit vector: direction the arm moves
float farthest = 0;               // farthest distance from rest seen before locking
bool haveDir = false, locked = false;

float lo = 0, hi = 0;             // learned range of the projected signal
bool reachedTop = false;
unsigned long topTime = 0, repStart = 0;
float segMin = 99, segMax = -99;  // lowest/highest signal since the last rep
float segFar = 0;                 // farthest 3D distance from rest since the last rep
float segTopZ = 0;                // z reading at that farthest point (top of the rep)
float lastTopZ = 0;               // top z of the last checked movement
float tiltSum = 0; int tiltN = 0; // running average of forearm tilt since the last rep
float lastTilt = 0;               // average tilt of the last checked movement
int rejected = 0;                 // movements rejected for not matching the mode

bool counting = false, settled = false;
unsigned long startTime = 0, stillSince = 0, lastRepTime = 0, lastShakeTime = 0;
int reps = 0;
unsigned long repTimes[MAX_REPS];
float lastDur = 0, firstDur = 0;
int slowdown = 0;

// send the current state to the phone (if one is listening)
void bleSend(const char* state) {
  if (!bleOk) return;
  String msg = String(state) + "," + setNum + "," + MODE_NAMES[mode] + "," + reps + ","
             + ((firstDur > 0 && slowdown >= FATIGUE_LIMIT) ? 1 : 0) + ","
             + String(lastDur, 2) + "," + slowdown + "," + rejected + "," + millis();
  repChr.setValue(msg);
  if (repChr.getSubscribedCount() > 0) repChr.notify();
}

void setupBLE() {
  if (!BLE.begin("RepCounter")) { Serial.println("BLE FAILED"); return; }
  BLEServer server = BLE.createServer();
  if (!server) { Serial.println("BLE FAILED"); return; }
  server.onDisconnect([](BLEServer s, const BLEConnInfo &conn, uint8_t reason) {
    BLE.startAdvertising();       // let the phone reconnect
  });
  BLEService svc = server.createService(SVC_UUID);
  if (!svc) { Serial.println("BLE FAILED"); return; }
  repChr = svc.createCharacteristic(CHR_UUID, BLEProperty::Read | BLEProperty::Notify, BLEPermission::ReadOpen);
  if (!repChr) { Serial.println("BLE FAILED"); return; }
  if (!server.start()) { Serial.println("BLE FAILED"); return; }
  BLEAdvertising adv = BLE.getAdvertising();
  adv.addServiceUUID(SVC_UUID);
  if (!adv.start()) { Serial.println("BLE FAILED"); return; }
  bleOk = true;
}

void showScreen(const char* label) {
  bleSend(label);
  display.clearDisplay();
  display.setTextColor(SSD1306_WHITE);
  display.setTextSize(2);
  display.setCursor(0, 0);
  display.print(label);
  display.setTextSize(1);
  display.setCursor(128 - 6 * strlen(MODE_NAMES[mode]), 4);
  display.print(MODE_NAMES[mode]);
  display.setTextSize(4);
  display.setCursor(0, 20);
  display.print(reps);
  if (lastDur > 0) {
    display.setTextSize(1);
    display.setCursor(0, 56);
    display.print(lastDur, 1);
    display.print("s  ");
    if (slowdown >= 0) {
      display.print(slowdown);
      display.print("% slower");
    } else {
      display.print(-slowdown);
      display.print("% faster");
    }
  }
  display.display();
}

void showMode() {
  bleSend("READY");
  display.clearDisplay();
  display.setTextColor(SSD1306_WHITE);
  display.setTextSize(2);
  display.setCursor(0, 0);
  display.print("READY");
  display.setTextSize(3);
  display.setCursor(0, 24);
  display.print(MODE_NAMES[mode]);
  display.setTextSize(1);
  display.setCursor(0, 56);
  display.print("tap=start hold=mode");
  display.display();
}

void resetSet() {
  setNum++;
  reps = 0; lastDur = 0; firstDur = 0; slowdown = 0;
  settled = false; haveDir = false; locked = false; farthest = 0;
  reachedTop = false; repStart = 0; segMin = 99; segMax = -99; segFar = 0; rejected = 0;
  tiltSum = 0; tiltN = 0; lastTilt = 0; segTopZ = 0; lastTopZ = 0;
  startTime = millis(); stillSince = millis();
  for (int i = 0; i < 3; i++) ref[i] = sm[i];
}

// true if the last rep came much sooner or much later than the set's usual rhythm
bool lastRepBrokeRhythm() {
  int n = min(reps, MAX_REPS);
  if (n < 3) return false;                 // need at least 2 earlier gaps
  float gaps[MAX_REPS];
  int g = 0;
  for (int i = 1; i < n - 1; i++) gaps[g++] = repTimes[i] - repTimes[i - 1];
  for (int i = 1; i < g; i++) {            // sort to find the median gap
    float k = gaps[i]; int j = i - 1;
    while (j >= 0 && gaps[j] > k) { gaps[j + 1] = gaps[j]; j--; }
    gaps[j + 1] = k;
  }
  float typical = (g % 2) ? gaps[g / 2] : (gaps[g / 2 - 1] + gaps[g / 2]) / 2;
  float lastGap = repTimes[n - 1] - repTimes[n - 2];
  return lastGap < 0.8 * typical || lastGap > 1.75 * typical;
}

void endSet(bool manual) {
  counting = false;
  if (reps > 0 && lastRepBrokeRhythm()) {
    // manual stop: only a rep right before the press is suspicious
    if (!manual || millis() - lastRepTime < 1500) reps--;
  }
  showScreen("DONE");
}

void setup() {
  Serial.begin(115200);
  pinMode(2, OUTPUT);
  pinMode(4, INPUT_PULLUP);
  Wire.begin(21, 22);
  Wire.beginTransmission(MPU);
  Wire.write(0x6B);
  Wire.write(0);
  Wire.endTransmission();
  if (!display.begin(SSD1306_SWITCHCAPVCC, 0x3C)) {
    Serial.println("SCREEN NOT FOUND");
  }
  setupBLE();
  showMode();
}

void loop() {
  // BUTTON: tap = start/stop, hold = change mode (when not counting)
  if (digitalRead(4) == LOW) {
    unsigned long pressed = millis();
    bool changedMode = false;
    while (digitalRead(4) == LOW) {
      if (!counting && !changedMode && millis() - pressed > LONG_PRESS) {
        mode = (mode + 1) % NUM_MODES;
        changedMode = true;
        showMode();
      }
      delay(10);
    }
    if (!changedMode) {
      if (!counting) {
        counting = true;
        resetSet();
        showScreen("HOLD");
      } else {
        endSet(true);
      }
    }
    delay(150);
  }

  // AUTO-END: no rep for a while -> set is over
  if (counting && settled) {
    if (reps > 0 && millis() - lastRepTime > AUTO_END) endSet(false);
    else if (reps == 0 && millis() - startTime > NO_START) { counting = false; showMode(); }
  }

  // 1. READ accelerometer
  Wire.beginTransmission(MPU);
  Wire.write(0x3B);
  Wire.endTransmission(false);
  Wire.requestFrom(MPU, 6);
  float a[3];
  for (int i = 0; i < 3; i++) {
    int16_t v = (Wire.read() << 8) | Wire.read();
    a[i] = v / 16384.0;
  }
  if (WATCH_SIDE) { a[1] = -a[1]; a[2] = -a[2]; } // make it read like palm side

  // 2. SHAKE CHECK (gravity gating)
  float mag = sqrt(a[0]*a[0] + a[1]*a[1] + a[2]*a[2]);
  if (fabs(mag - 1.0) > SHAKE_LIMIT) lastShakeTime = millis();
  bool shaking = millis() - lastShakeTime < 500;

  // 3. FILTER all three axes
  for (int i = 0; i < 3; i++) sm[i] += 0.1 * (a[i] - sm[i]);

  // 4. WAIT FOR STILLNESS after pressing start (HOLD -> GO)
  if (counting && !settled) {
    bool still = true;
    for (int i = 0; i < 3; i++) if (fabs(sm[i] - ref[i]) > 0.05) still = false;
    if (!still) {
      for (int i = 0; i < 3; i++) ref[i] = sm[i];
      stillSince = millis();
    }
    if (millis() - startTime > GRACE && millis() - stillSince > 500) {
      settled = true;
      for (int i = 0; i < 3; i++) rest[i] = sm[i];
      lo = 0; hi = 0; reachedTop = false; haveDir = false; farthest = 0;
      segMin = 0; segMax = 0; segFar = 0; tiltSum = 0; tiltN = 0;
      showScreen("GO");
    }
  }

  float s = 0;                    // position along the movement direction
  if (counting && settled) {
    if (shaking) {
      reachedTop = false; repStart = 0;
    } else {
      // 5. FIND THE MOVEMENT DIRECTION (farthest point from rest, until the first rep)
      float d[3], dist = 0;
      for (int i = 0; i < 3; i++) { d[i] = sm[i] - rest[i]; dist += d[i] * d[i]; }
      dist = sqrt(dist);
      if (dist > segFar) { segFar = dist; segTopZ = sm[2]; }
      tiltSum += sm[0]; tiltN++;
      if (!locked && dist > farthest && dist > 0.05) {
        farthest = dist;
        for (int i = 0; i < 3; i++) dirv[i] = d[i] / dist;
        haveDir = true;
      }

      if (haveDir) {
        // 6. PROJECT onto that direction -> one signal
        for (int i = 0; i < 3; i++) s += d[i] * dirv[i];
        segMin = min(segMin, s);
        segMax = max(segMax, s);

        // 7. LEARN the range (old extremes slowly fade)
        lo = min(s, lo + FADE);
        hi = max(s, hi - FADE);
        float range = hi - lo;

        // 8. DETECT reps with hysteresis + timing checks
        if (range >= MIN_RANGE) {
          float topLine = lo + 0.7 * range;
          float bottomLine = lo + 0.4 * range;
          if (!reachedTop && repStart == 0 && s > bottomLine) repStart = millis();
          if (!reachedTop && repStart != 0 && s < bottomLine) repStart = 0;
          if (!reachedTop && s > topLine) { reachedTop = true; topTime = millis(); }

          if (reachedTop && s < bottomLine) {
            reachedTop = false;
            bool notTooSoon = millis() - lastRepTime > 800;
            bool notTooFast = millis() - topTime > 300;
            float tilt = tiltN > 0 ? tiltSum / tiltN : 0;
            bool fitsSize = segFar >= MOVE_MIN[mode] && segFar <= MOVE_MAX[mode];
            bool fitsTilt = tilt >= TILT_MIN[mode] && tilt <= TILT_MAX[mode];
            bool fitsTopZ = segTopZ >= TOPZ_MIN[mode] && segTopZ <= TOPZ_MAX[mode];
            bool fitsMode = fitsSize && fitsTilt && fitsTopZ;
            if (notTooSoon && notTooFast) { lastTilt = tilt; lastTopZ = segTopZ; }
            if (notTooSoon && notTooFast && !fitsMode) {
              rejected++;               // wrong kind of movement for this exercise
              segMin = s; segMax = s; segFar = 0; tiltSum = 0; tiltN = 0;
            }
            if (notTooSoon && notTooFast && fitsMode) {
              if (reps < MAX_REPS) repTimes[reps] = millis();
              reps++;
              lastRepTime = millis();
              locked = true;     // movement direction is fixed after the first rep
              segMin = s; segMax = s; segFar = 0; tiltSum = 0; tiltN = 0;
              if (repStart != 0) {
                lastDur = (millis() - repStart) / 1000.0;
                if (firstDur == 0) firstDur = lastDur;
                slowdown = round((lastDur - firstDur) / firstDur * 100);
              }
              bool tired = (firstDur > 0) && (slowdown >= FATIGUE_LIMIT);
              showScreen(tired ? "TIRED" : "REPS");
              digitalWrite(2, HIGH);
              delay(150);
              digitalWrite(2, LOW);
            }
            repStart = 0;
          }
        }
      }
    }
  }

  // 9. SEND to computer (raw data + device state, for rep_logger.py)
  Serial.print("ax:"); Serial.print(a[0], 3);
  Serial.print("\tay:"); Serial.print(a[1], 3);
  Serial.print("\taz:"); Serial.print(a[2], 3);
  Serial.print("\tcounting:"); Serial.print(counting ? 1 : 0);
  Serial.print("\tsettled:"); Serial.print(settled ? 1 : 0);
  Serial.print("\tsignal:"); Serial.print(s, 3);
  Serial.print("\tmode:"); Serial.print(mode);
  Serial.print("\trejected:"); Serial.print(rejected);
  Serial.print("\ttilt:"); Serial.print(lastTilt, 2);
  Serial.print("\ttopz:"); Serial.print(lastTopZ, 2);
  Serial.print("\treps:"); Serial.println(reps);
  delay(20);
}
