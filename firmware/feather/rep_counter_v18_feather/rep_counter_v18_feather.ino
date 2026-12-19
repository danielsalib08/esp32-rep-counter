// Feather V2 build: same logic as v18, pins changed for the
// Adafruit ESP32 Feather V2 (Tools > Board > "Adafruit Feather ESP32 V2").
// SDA = GPIO 22, SCL = GPIO 20, button = A5 (GPIO 4), rep flash LED = GPIO 13.
// GPIO 2 is left alone: on this board it powers the NeoPixel/STEMMA port.
//
// Rep Counter v18: hands-free workouts from the phone app
// - build a plan in the app (exercises, sets, rest, weight), hit Start: the app
//   sends the plan to the watch and the watch runs the whole workout by itself
// - screen shows the exercise, set X of Y, weight, live reps, then a rest countdown
// - the watch switches mode for each exercise by itself (no more holding the button)
// - a set ends 8 s after your last rep; rest counts down from that last rep
//   (rest length comes from the app: longer for compounds, shorter for curls etc.)
// - a set only starts when you actually lift: it waits until you stand still in
//   your start position, then the first real rep starts the set. Moving around
//   between sets (walking, picking up DBs) re-arms it wherever you stop.
//   A single stray "rep" with nothing after it is thrown away.
// - after the planned sets it moves to the next exercise; after the last one it
//   shows WORKOUT DONE
// - LED flashes (and a vibration motor buzzes, once VIBE_PIN is set) when rest is
//   over and the first time you get TIRED in a set
// - the watch keeps every set in memory, so the phone can be locked in your
//   pocket; open the app after and it pulls the sets it missed
// - buttons during a workout: tap = end the set now / skip the rest / "set done"
//   for exercises the watch can't count yet; hold = skip to the next exercise;
//   tap on WORKOUT DONE = back to normal mode
// - no plan running = works exactly like v17 (tap start, hold to change mode)
// - counting logic is EXACTLY v16/v17
// - Bluetooth: same service + notify characteristic as v17, messages now
//     state,set,mode,reps,tired,lastRepSec,slowdownPct,rejected,ms,ex,setInEx,restLeft,planId
//   plus a new write characteristic 7a1e0003 the app sends the plan to
//
// (from v17) sends the set to your phone over Bluetooth (BLE)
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

// ===== PINS (Adafruit ESP32 Feather V2) =====
const int SDA_PIN = 22;     // header pin labeled SDA
const int SCL_PIN = 20;     // header pin labeled SCL
const int BUTTON_PIN = 4;   // header pin labeled A5
const int LED_PIN = 13;     // red LED on the board
const int VIBE_PIN = -1;    // vibration motor pin once it's soldered in (-1 = none)

// ===== BLUETOOTH =====
static const BLEUUID SVC_UUID("7a1e0001-5e9c-4b8a-9d3f-2c6b8e4f1a01");
static const BLEUUID CHR_UUID("7a1e0002-5e9c-4b8a-9d3f-2c6b8e4f1a01");  // watch -> phone
static const BLEUUID CMD_UUID("7a1e0003-5e9c-4b8a-9d3f-2c6b8e4f1a01");  // phone -> watch
BLECharacteristic repChr, cmdChr;
bool bleOk = false;
int setNum = 0;                   // sets started since power on
QueueHandle_t cmdQueue;           // commands from the phone, handled in loop()
const int CMD_LEN = 48;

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

// ===== HANDS-FREE WORKOUT SETTINGS =====
const unsigned long ARM_DELAY = 20000; // after a set, wait this long before watching for the next one (ms)
const unsigned long REARM_STILL = 400; // before the first rep: still this long = new start position (ms)
const float REARM_MOVE = 0.10;         // ...if you moved at least this far (g) since the last one
const int MIN_SET_REPS = 2;            // a "set" of 1 rep with nothing after it is ignored

// Exercise modes: allowed TOTAL movement from rest per rep (g), measured:
//   curls 0.79-1.41, extensions 0.73-1.27, raises 0.71-0.80, rows 0.24-0.62, presses 0.24-0.52
const int NUM_MODES = 5;
const char* MODE_NAMES[NUM_MODES] = {"CURL", "EXTEND", "RAISE", "ROW", "PRESS"};
const char MODE_CODES[NUM_MODES + 1] = "CXRWP";  // letters the app uses (H = by hand)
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
bool tiredBuzzed = false;

// ===== THE WORKOUT PLAN (sent by the app) =====
const int MAX_EX = 15;
struct PlanEx {
  char name[22];                  // shown at the top of the screen
  int8_t mode;                    // 0-4 = watch mode, -1 = watch can't count it (by hand)
  uint8_t sets;                   // planned working sets
  uint16_t rest;                  // rest after each set (s)
  uint8_t goal;                   // top of the rep range
  char weight[8];                 // suggested weight, as text ("" = none)
};
PlanEx plan[MAX_EX];
int planN = 0;
char planId[12] = "";
enum WPhase { W_OFF, W_RUN, W_DONE };
WPhase wPhase = W_OFF;
int exIdx = 0, setInEx = 0;       // current exercise, sets done in it
unsigned long restUntil = 0;      // rest is over at this time (0 = no rest running)
unsigned long armAt = 0;          // start watching for the next set at this time
unsigned long prevSetEnd = 0;     // last rep of the previous set (to measure rest taken)
bool restBuzzed = true;
unsigned long lastDraw = 0;

// every set done in this workout, so the phone can catch up after being in a pocket
const int MAX_LOG = 80;
struct LogSet { uint8_t ex; uint8_t reps; int16_t slow; uint16_t restTaken; unsigned long endMs; };
LogSet wlog[MAX_LOG];
int logN = 0;

// ---------- small helpers ----------
void buzz(int times) {
  for (int i = 0; i < times; i++) {
    digitalWrite(LED_PIN, HIGH);
    if (VIBE_PIN >= 0) digitalWrite(VIBE_PIN, HIGH);
    delay(150);
    digitalWrite(LED_PIN, LOW);
    if (VIBE_PIN >= 0) digitalWrite(VIBE_PIN, LOW);
    if (i < times - 1) delay(120);
  }
}

long restLeftSec() {
  if (restUntil == 0 || millis() >= restUntil) return 0;
  return (restUntil - millis() + 999) / 1000;
}

bool byHand() { return wPhase == W_RUN && plan[exIdx].mode < 0; }

// send the current state to the phone (if one is listening)
void bleSend(const char* state) {
  if (!bleOk) return;
  int setField = wPhase == W_OFF ? setNum : logN;
  String msg = String(state) + "," + setField + "," + MODE_NAMES[mode] + "," + reps + ","
             + ((firstDur > 0 && slowdown >= FATIGUE_LIMIT) ? 1 : 0) + ","
             + String(lastDur, 2) + "," + slowdown + "," + rejected + "," + millis();
  if (wPhase != W_OFF) msg += String(",") + exIdx + "," + setInEx + "," + restLeftSec() + "," + planId;
  repChr.setValue(msg);
  if (repChr.getSubscribedCount() > 0) repChr.notify();
}

void sendLine(const String &msg) {
  if (!bleOk || repChr.getSubscribedCount() == 0) return;
  repChr.setValue(msg);
  repChr.notify();
  delay(15);                      // give the phone time to take each line
}

void setupBLE() {
  cmdQueue = xQueueCreate(24, CMD_LEN);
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
  cmdChr = svc.createCharacteristic(CMD_UUID, BLEProperty::Write | BLEProperty::WriteNR, BLEPermission::WriteOpen);
  if (!cmdChr) { Serial.println("BLE FAILED"); return; }
  cmdChr.onWrite([](BLECharacteristic c, const BLEConnInfo &conn) {
    // runs on the Bluetooth task: just queue it, loop() does the work
    char buf[CMD_LEN];
    String v = c.getStringValue();
    strlcpy(buf, v.c_str(), CMD_LEN);
    xQueueSend(cmdQueue, buf, 0);
  });
  if (!server.start()) { Serial.println("BLE FAILED"); return; }
  BLEAdvertising adv = BLE.getAdvertising();
  adv.addServiceUUID(SVC_UUID);
  if (!adv.start()) { Serial.println("BLE FAILED"); return; }
  bleOk = true;
}

// ---------- screens ----------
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

// the hands-free workout screen
void drawWorkout() {
  lastDraw = millis();
  display.clearDisplay();
  display.setTextColor(SSD1306_WHITE);
  display.setTextSize(1);
  if (wPhase == W_DONE) {
    display.setCursor(0, 0);
    display.print("WORKOUT");
    display.setTextSize(3);
    display.setCursor(0, 14);
    display.print("DONE!");
    display.setTextSize(1);
    display.setCursor(0, 44);
    display.print(logN);
    display.print(" sets. Open the app");
    display.setCursor(0, 56);
    display.print("tap = normal mode");
    display.display();
    return;
  }
  PlanEx &e = plan[exIdx];
  display.setCursor(0, 0);
  display.print(e.name);
  display.setCursor(0, 10);
  display.print("SET ");
  display.print(min(setInEx + 1, (int)e.sets));
  display.print("/");
  display.print(e.sets);
  if (e.weight[0]) {
    display.print("  ");
    display.print(e.weight);
  }
  if (e.mode >= 0) {
    display.setCursor(128 - 6 * strlen(MODE_NAMES[e.mode]), 10);
    display.print(MODE_NAMES[e.mode]);
  }
  bool tired = firstDur > 0 && slowdown >= FATIGUE_LIMIT;
  if (counting && reps > 0) {
    // mid-set: big rep count
    display.setTextSize(4);
    display.setCursor(0, 22);
    display.print(reps);
    display.setTextSize(1);
    display.setCursor(64, 30);
    display.print("/ ");
    display.print(e.goal);
    if (tired) {
      display.setTextSize(2);
      display.setCursor(64, 42);
      display.print("TIRED");
    } else if (lastDur > 0) {
      display.setCursor(64, 42);
      display.print(lastDur, 1);
      display.print("s/rep");
    }
  } else if (e.mode < 0) {
    display.setTextSize(1);
    display.setCursor(0, 26);
    display.print("Watch can't count");
    display.setCursor(0, 36);
    display.print("this one yet.");
    long left = restLeftSec();
    display.setCursor(0, 50);
    if (left > 0) { display.print("REST "); display.print(left / 60); display.print(":"); if (left % 60 < 10) display.print("0"); display.print(left % 60); }
    else display.print("TAP when set is done");
  } else if (restLeftSec() > 0) {
    long left = restLeftSec();
    display.setTextSize(2);
    display.setCursor(0, 24);
    display.print("REST");
    display.setTextSize(3);
    display.setCursor(56, 22);
    display.print(left / 60);
    display.print(":");
    if (left % 60 < 10) display.print("0");
    display.print(left % 60);
    display.setTextSize(1);
    display.setCursor(0, 56);
    if (setInEx == 0 && logN > 0) display.print("NEXT EXERCISE");
    else display.print("tap = skip rest");
  } else {
    display.setTextSize(3);
    display.setCursor(0, 24);
    display.print("GO");
    display.setTextSize(1);
    display.setCursor(0, 48);
    display.print("get set, hold still,");
    display.setCursor(0, 56);
    display.print("then lift. goal ");
    display.print(e.goal);
  }
  display.display();
}

// ---------- set handling ----------
void clearMotion() {
  lo = 0; hi = 0; reachedTop = false; haveDir = false; locked = false; farthest = 0;
  segMin = 0; segMax = 0; segFar = 0; tiltSum = 0; tiltN = 0; repStart = 0;
}

void resetSet() {
  setNum++;
  reps = 0; lastDur = 0; firstDur = 0; slowdown = 0; tiredBuzzed = false;
  settled = false; haveDir = false; locked = false; farthest = 0;
  reachedTop = false; repStart = 0; segMin = 99; segMax = -99; segFar = 0; rejected = 0;
  tiltSum = 0; tiltN = 0; lastTilt = 0; segTopZ = 0; lastTopZ = 0;
  startTime = millis(); stillSince = millis();
  for (int i = 0; i < 3; i++) ref[i] = sm[i];
}

// hands-free: start watching for a set (no screen change, no set number yet)
void armSet() {
  counting = true;
  reps = 0; lastDur = 0; firstDur = 0; slowdown = 0; tiredBuzzed = false; rejected = 0;
  settled = false; lastTilt = 0; segTopZ = 0; lastTopZ = 0;
  clearMotion();
  startTime = millis(); stillSince = millis();
  for (int i = 0; i < 3; i++) ref[i] = sm[i];
}

// hands-free: you stopped somewhere new before the first rep -> that's the new start position
void rearmHere() {
  for (int i = 0; i < 3; i++) rest[i] = sm[i];
  clearMotion();
  reps = 0; rejected = 0;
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

void finishWorkout() {
  wPhase = W_DONE;
  counting = false;
  restUntil = 0;
  bleSend("END");
  buzz(3);
  drawWorkout();
}

// move on to exercise i (or finish if there is none)
void goToExercise(int i) {
  if (i >= planN) { finishWorkout(); return; }
  exIdx = i; setInEx = 0;
  if (plan[i].mode >= 0) mode = plan[i].mode;
  counting = false;
  reps = 0; lastDur = 0; firstDur = 0; slowdown = 0;
  if (armAt < millis()) armAt = millis();
  bleSend("NEXT");
  drawWorkout();
}

// hands-free: a set just finished -> log it, start the rest, move on if needed
void workoutSetDone() {
  unsigned long end = (plan[exIdx].mode >= 0 && reps > 0) ? lastRepTime : millis();
  unsigned long first = (reps > 0 && plan[exIdx].mode >= 0) ? repTimes[0] : millis();
  if (logN < MAX_LOG) {
    LogSet &l = wlog[logN];
    l.ex = exIdx; l.reps = reps; l.slow = slowdown; l.endMs = end;
    l.restTaken = prevSetEnd > 0 && first > prevSetEnd ? (first - prevSetEnd) / 1000 : 0;
  }
  logN++;
  prevSetEnd = end;
  setInEx++;
  counting = false;
  restUntil = end + (unsigned long)plan[exIdx].rest * 1000;
  restBuzzed = false;
  armAt = millis() + ARM_DELAY;
  bleSend("DONE");                // the phone logs this set (exercise = exIdx)
  if (setInEx >= plan[exIdx].sets) goToExercise(exIdx + 1);
  else drawWorkout();
}

void endSet(bool manual) {
  counting = false;
  if (reps > 0 && lastRepBrokeRhythm()) {
    // manual stop: only a rep right before the press is suspicious
    if (!manual || millis() - lastRepTime < 1500) reps--;
  }
  if (wPhase == W_RUN) { workoutSetDone(); return; }
  showScreen("DONE");
}

void startWorkout() {
  if (planN == 0) return;
  wPhase = W_RUN;
  logN = 0; prevSetEnd = 0; restUntil = 0; restBuzzed = true;
  armAt = millis();
  goToExercise(0);
}

void stopWorkout() {
  wPhase = W_OFF;
  counting = false;
  restUntil = 0;
  showMode();
}

// ---------- commands from the phone ----------
//   P,<count>,<id>                         new plan (same id as the running one = keep progress)
//   E,<i>,<C/X/R/W/P/H>,<sets>,<rest s>,<goal reps>,<weight>
//   N,<i>,<name>
//   G          start the workout        J,<i>  jump to exercise i
//   X          stop the workout         L      send every logged set (LOG lines)
//   ?          send the current state
void handleCommand(char *c) {
  char *f[8]; int n = 0;
  char *p = c;
  f[n++] = p;
  while (*p && n < 8) { if (*p == ',') { *p = 0; f[n++] = p + 1; } p++; }
  char cmd = c[0];
  if (cmd == 'P' && n >= 3) {
    int cnt = constrain(atoi(f[1]), 0, MAX_EX);
    bool same = wPhase != W_OFF && strcmp(planId, f[2]) == 0;
    if (!same) {
      if (wPhase != W_OFF) { wPhase = W_OFF; counting = false; }
      strlcpy(planId, f[2], sizeof(planId));
      for (int i = 0; i < MAX_EX; i++) { plan[i].name[0] = 0; plan[i].mode = -1; plan[i].sets = 2; plan[i].rest = 120; plan[i].goal = 8; plan[i].weight[0] = 0; }
    }
    planN = cnt;
    if (exIdx >= planN && wPhase == W_RUN) exIdx = max(planN - 1, 0);
  } else if (cmd == 'E' && n >= 7) {
    int i = atoi(f[1]);
    if (i < 0 || i >= MAX_EX) return;
    const char *m = strchr(MODE_CODES, f[2][0]);
    plan[i].mode = (f[2][0] && m) ? (m - MODE_CODES) : -1;
    plan[i].sets = constrain(atoi(f[3]), 1, 20);
    plan[i].rest = constrain(atoi(f[4]), 0, 900);
    plan[i].goal = constrain(atoi(f[5]), 1, 99);
    strlcpy(plan[i].weight, f[6], sizeof(plan[i].weight));
    if (wPhase == W_RUN && i == exIdx) { if (plan[i].mode >= 0) mode = plan[i].mode; drawWorkout(); }
  } else if (cmd == 'N' && n >= 3) {
    int i = atoi(f[1]);
    if (i < 0 || i >= MAX_EX) return;
    strlcpy(plan[i].name, f[2], sizeof(plan[i].name));
    if (wPhase == W_RUN && i == exIdx) drawWorkout();
  } else if (cmd == 'G') {
    if (wPhase != W_RUN) startWorkout();
    else bleSend(counting && reps > 0 ? "REPS" : "WAIT");
  } else if (cmd == 'J' && n >= 2) {
    if (wPhase == W_RUN) goToExercise(constrain(atoi(f[1]), 0, max(planN - 1, 0)));
  } else if (cmd == 'X') {
    if (wPhase != W_OFF) stopWorkout();
  } else if (cmd == 'L') {
    for (int i = 0; i < min(logN, MAX_LOG); i++) {
      LogSet &l = wlog[i];
      sendLine(String("LOG,") + planId + "," + i + "," + l.ex + "," + l.reps + "," + l.slow + "," + l.restTaken + "," + l.endMs + "," + millis());
    }
    sendLine(String("LOGEND,") + planId + "," + logN);
    if (wPhase == W_DONE) bleSend("END"); else if (wPhase == W_RUN) bleSend("WAIT"); else bleSend("READY");
  } else if (cmd == '?') {
    if (wPhase == W_DONE) bleSend("END"); else if (wPhase == W_RUN) bleSend(counting && reps > 0 ? "REPS" : "WAIT"); else bleSend("READY");
  }
}

void setup() {
  Serial.begin(115200);
  pinMode(LED_PIN, OUTPUT);
  if (VIBE_PIN >= 0) pinMode(VIBE_PIN, OUTPUT);
  pinMode(BUTTON_PIN, INPUT_PULLUP);
  Wire.begin(SDA_PIN, SCL_PIN);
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
  // 0. COMMANDS from the phone
  char cmdBuf[CMD_LEN];
  while (cmdQueue && xQueueReceive(cmdQueue, cmdBuf, 0) == pdTRUE) handleCommand(cmdBuf);

  // BUTTON
  //  normal: tap = start/stop, hold = change mode (when not counting)
  //  workout: tap = end set now / skip rest / "set done" (by hand), hold = next exercise
  if (digitalRead(BUTTON_PIN) == LOW) {
    unsigned long pressed = millis();
    bool held = false;
    while (digitalRead(BUTTON_PIN) == LOW) {
      if (!held && millis() - pressed > LONG_PRESS) {
        held = true;
        if (wPhase == W_RUN) {
          goToExercise(exIdx + 1);
        } else if (wPhase == W_OFF && !counting) {
          mode = (mode + 1) % NUM_MODES;
          showMode();
        }
      }
      delay(10);
    }
    if (!held) {
      if (wPhase == W_DONE) {
        stopWorkout();
      } else if (wPhase == W_RUN) {
        if (byHand()) {
          if (restLeftSec() > 0) { restUntil = millis(); restBuzzed = true; drawWorkout(); }
          else { reps = 0; slowdown = 0; workoutSetDone(); }
        } else if (counting && reps > 0) {
          endSet(true);
        } else {
          restUntil = millis(); restBuzzed = true;  // skip the rest, watch for the set now
          if (!counting) armSet();
          drawWorkout();
        }
      } else if (!counting) {
        counting = true;
        resetSet();
        showScreen("HOLD");
      } else {
        endSet(true);
      }
    }
    delay(150);
  }

  // HANDS-FREE TIMERS
  if (wPhase == W_RUN) {
    if (!counting && !byHand() && millis() >= armAt) armSet();
    if (!restBuzzed && restUntil > 0 && millis() >= restUntil) {
      restBuzzed = true;
      buzz(2);                    // rest is over
      bleSend("WAIT");
      drawWorkout();
    }
    if (restLeftSec() > 0 && !(counting && reps > 0) && millis() - lastDraw > 1000) drawWorkout();  // rest countdown
  }

  // AUTO-END: no rep for a while -> set is over
  if (counting && settled) {
    if (reps > 0 && millis() - lastRepTime > AUTO_END) {
      if (wPhase == W_RUN && reps < MIN_SET_REPS) { rearmHere(); drawWorkout(); bleSend("WAIT"); }  // stray rep, not a set
      else endSet(false);
    }
    else if (wPhase == W_OFF && reps == 0 && millis() - startTime > NO_START) { counting = false; showMode(); }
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

  // 4. STILLNESS (how long the arm has stayed in one spot)
  if (counting) {
    bool still = true;
    for (int i = 0; i < 3; i++) if (fabs(sm[i] - ref[i]) > 0.05) still = false;
    if (!still) {
      for (int i = 0; i < 3; i++) ref[i] = sm[i];
      stillSince = millis();
    }
  }

  // 4b. WAIT FOR STILLNESS after start (HOLD -> GO)
  if (counting && !settled) {
    if (millis() - startTime > GRACE && millis() - stillSince > 500) {
      settled = true;
      for (int i = 0; i < 3; i++) rest[i] = sm[i];
      lo = 0; hi = 0; reachedTop = false; haveDir = false; farthest = 0;
      segMin = 0; segMax = 0; segFar = 0; tiltSum = 0; tiltN = 0;
      if (wPhase == W_OFF) showScreen("GO");
    }
  }

  // 4c. HANDS-FREE: moved around and stopped somewhere new before the first rep?
  //     -> that's your new start position (walking over, picking up DBs, sitting down)
  if (wPhase == W_RUN && counting && settled && reps == 0 &&
      millis() - stillSince > REARM_STILL && farthest > REARM_MOVE) {
    rearmHere();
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
              if (wPhase == W_RUN) {
                if (reps == MIN_SET_REPS) { restUntil = 0; restBuzzed = true; }  // you really started: rest is over
                bleSend(tired ? "TIRED" : "REPS");
                drawWorkout();
                if (tired && !tiredBuzzed) { tiredBuzzed = true; buzz(1); }
                else { digitalWrite(LED_PIN, HIGH); delay(150); digitalWrite(LED_PIN, LOW); }
              } else {
                showScreen(tired ? "TIRED" : "REPS");
                digitalWrite(LED_PIN, HIGH);
                delay(150);
                digitalWrite(LED_PIN, LOW);
              }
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
