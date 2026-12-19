#pragma once
#include "Arduino.h"
#define SSD1306_SWITCHCAPVCC 2
#define SSD1306_WHITE 1
void onDisplay(const std::string&);
struct Adafruit_SSD1306 : Printer {
  Adafruit_SSD1306(int,int,TwoWire*,int){ cap=true; }
  bool begin(int,int){ return true; }
  void clearDisplay(){ buf.clear(); }
  void setTextColor(int){} void setTextSize(int){} void setCursor(int,int y){ if(!buf.empty()) buf+=" | "; }
  void display(){ onDisplay(buf); }
};
