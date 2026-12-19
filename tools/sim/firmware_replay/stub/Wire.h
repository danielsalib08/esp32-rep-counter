#pragma once
#include "Arduino.h"
void simSample(int16_t out[3]);
struct TwoWire { int16_t v[3]; int idx=0;
  void begin(int,int){} void beginTransmission(int){} void write(int){} int endTransmission(bool=true){return 0;}
  void requestFrom(int,int){ simSample(v); idx=0; }
  int read(){ int i=idx/2; int r = (idx%2==0) ? ((uint16_t)v[i]>>8) : ((uint16_t)v[i]&0xff); idx++; return r; } };
extern TwoWire Wire;
