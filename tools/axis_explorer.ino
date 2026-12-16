// Axis Explorer: streams raw accelerometer (g) and gyroscope (deg/s) data
// for recording with rep_logger.py. ~50 samples per second.
#include <Wire.h>
const int MPU = 0x68;

void setup() {
  Serial.begin(115200);
  Wire.begin(21, 22);
  Wire.beginTransmission(MPU);
  Wire.write(0x6B);
  Wire.write(0);          // wake up sensor
  Wire.endTransmission();
}

void loop() {
  Wire.beginTransmission(MPU);
  Wire.write(0x3B);       // start of accel data
  Wire.endTransmission(false);
  Wire.requestFrom(MPU, 14);   // accel (6) + temp (2) + gyro (6)
  int16_t raw[7];
  for (int i = 0; i < 7; i++) {
    raw[i] = (Wire.read() << 8) | Wire.read();
  }

  // accel in g, gyro in degrees per second
  Serial.print("ax:"); Serial.print(raw[0] / 16384.0, 3);
  Serial.print("\tay:"); Serial.print(raw[1] / 16384.0, 3);
  Serial.print("\taz:"); Serial.print(raw[2] / 16384.0, 3);
  Serial.print("\tgx:"); Serial.print(raw[4] / 131.0, 1);
  Serial.print("\tgy:"); Serial.print(raw[5] / 131.0, 1);
  Serial.print("\tgz:"); Serial.println(raw[6] / 131.0, 1);
  delay(20);
}
