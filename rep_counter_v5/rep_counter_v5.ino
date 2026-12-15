#include <Wire.h>
#include <Adafruit_GFX.h>
#include <Adafruit_SSD1306.h>

Adafruit_SSD1306 display(128, 64, &Wire, -1);
const int MPU = 0x68;
const int AXIS = 0;
const float MIN_RANGE = 0.5;
const float SHAKE_LIMIT = 0.9;
const int FATIGUE_LIMIT = 20;     // % slower than first rep = TIRED

float smooth = 0;
float low = 10, high = -10;
bool reachedTop = false;
int reps = 0;
unsigned long lastRepTime = 0;
unsigned long topTime = 0;
unsigned long repStart = 0;
unsigned long lastShakeTime = 0;
bool counting = false;
unsigned long startTime = 0;

float lastDur = 0;     // last rep time in seconds
float firstDur = 0;    // baseline rep time
int slowdown = 0;      // % slower than baseline

void showScreen(const char* label) {
  display.clearDisplay();
  display.setTextColor(SSD1306_WHITE);
  display.setTextSize(2);
  display.setCursor(0, 0);
  display.print(label);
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
  showScreen("READY");
}

void loop() {
  // START / STOP BUTTON
  if (digitalRead(4) == LOW) {
    counting = !counting;
    if (counting) {
      reps = 0;
      low = 10; high = -10;
      reachedTop = false;
      repStart = 0;
      lastDur = 0; firstDur = 0; slowdown = 0;
      startTime = millis();
      showScreen("REPS");
    } else {
      showScreen("DONE");
    }
    while (digitalRead(4) == LOW) delay(10);
    delay(200);
  }

  // 1. READ
  Wire.beginTransmission(MPU);
  Wire.write(0x3B);
  Wire.endTransmission(false);
  Wire.requestFrom(MPU, 6);
  float a[3];
  for (int i = 0; i < 3; i++) {
    int16_t v = (Wire.read() << 8) | Wire.read();
    a[i] = v / 16384.0;
  }

  // 2. SHAKE CHECK
  float mag = sqrt(a[0]*a[0] + a[1]*a[1] + a[2]*a[2]);
  if (fabs(mag - 1.0) > SHAKE_LIMIT) {
    lastShakeTime = millis();
  }
  bool shaking = millis() - lastShakeTime < 500;
  if (shaking) { reachedTop = false; repStart = 0; }

  // 3. FILTER
  smooth = smooth + 0.1 * (a[AXIS] - smooth);

  // 4. LEARN the range
  if (!shaking) {
    low  = min(smooth, low + 0.002f);
    high = max(smooth, high - 0.002f);
  }
  float range = high - low;
  float topLine    = low + 0.7 * range;
  float bottomLine = low + 0.4 * range;

  // 5. DETECT + TIME each rep
  bool active = counting && !shaking && (millis() - startTime > 1500);
  if (active && range > MIN_RANGE) {
    // rep starts when the arm leaves the bottom
    if (!reachedTop && repStart == 0 && smooth > bottomLine) {
      repStart = millis();
    }
    // dropped back down without reaching the top = not a rep
    if (!reachedTop && repStart != 0 && smooth < bottomLine) {
      repStart = 0;
    }
    if (!reachedTop && smooth > topLine) {
      reachedTop = true;
      topTime = millis();
    }
    if (reachedTop && smooth < bottomLine) {
      reachedTop = false;
      bool notTooSoon = millis() - lastRepTime > 800;
      bool notTooFast = millis() - topTime > 300;
      if (notTooSoon && notTooFast) {
        reps++;
        lastRepTime = millis();
        if (repStart != 0) {
          lastDur = (millis() - repStart) / 1000.0;
          if (firstDur == 0) firstDur = lastDur;      // baseline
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

  // 6. SEND to computer
  Serial.print("signal:"); Serial.print(smooth);
  Serial.print("\ttop:"); Serial.print(topLine);
  Serial.print("\tbottom:"); Serial.print(bottomLine);
  Serial.print("\treps:"); Serial.println(reps);
  delay(20);
}
