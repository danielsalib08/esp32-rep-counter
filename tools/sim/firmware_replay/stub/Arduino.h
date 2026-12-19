#pragma once
#include <string>
#include <cstring>
#include <cstdio>
#include <cstdlib>
#include <cmath>
#include <cstdint>
#include <functional>
#include <memory>
#include <deque>
#include <vector>
#include <algorithm>
#include <type_traits>
using std::min; using std::max;
#define HIGH 1
#define LOW 0
#define OUTPUT 1
#define INPUT_PULLUP 2
extern unsigned long simMs;
inline unsigned long millis(){ return simMs; }
inline void delay(unsigned long d){ simMs += d; }
int digitalRead(int p);
void digitalWrite(int p, int v);
inline void pinMode(int, int){}
template<class T> T constrain(T x, T a, T b){ return x<a?a:(x>b?b:x); }
inline size_t my_strlcpy(char*d,const char*s,size_t n){ size_t l=strlen(s); if(n){ size_t c=l<n-1?l:n-1; memcpy(d,s,c); d[c]=0;} return l; }
class String {
public: std::string s;
  String(){} String(const char*c):s(c){} String(const std::string&x):s(x){}
  String(float f,int d){ char b[32]; snprintf(b,32,"%.*f",d,f); s=b; }
  String(double f,int d){ char b[32]; snprintf(b,32,"%.*f",d,f); s=b; }
  template<class T, typename std::enable_if<std::is_integral<T>::value,int>::type=0> String(T v){ s=std::to_string(v);} 
  const char* c_str() const { return s.c_str(); }
  String& operator+=(const String&o){ s+=o.s; return *this; }
};
inline String operator+(const String&a,const String&b){ return String(a.s+b.s); }
inline String operator+(const String&a,const char*b){ return String(a.s+std::string(b)); }
inline String operator+(const String&a,char*b){ return String(a.s+std::string(b)); }
template<class T, typename std::enable_if<std::is_integral<T>::value && !std::is_same<T,char>::value,int>::type=0>
inline String operator+(const String&a,T v){ return String(a.s+std::to_string(v)); }
struct Printer {
  std::string buf; bool cap=false;
  void print(const char*c){ if(cap) buf+=c; }
  void print(const String&c){ if(cap) buf+=c.s; }
  void print(char c){ if(cap) buf+=c; }
  template<class T, typename std::enable_if<std::is_integral<T>::value && !std::is_same<T,char>::value,int>::type=0> void print(T v){ if(cap) buf+=std::to_string(v); }
  void print(double f,int d=2){ char b[32]; snprintf(b,32,"%.*f",d,f); if(cap) buf+=b; }
  template<class T> void println(T v){ print(v); if(cap) buf+="\n"; }
  void println(){ if(cap) buf+="\n"; }
  void begin(long){}
};
extern Printer Serial;
// FreeRTOS queue
typedef std::deque<std::string>* QueueHandle_t;
#define pdTRUE 1
inline QueueHandle_t xQueueCreate(int, int){ return new std::deque<std::string>(); }
inline int xQueueSend(QueueHandle_t q, const void* b, int){ q->push_back(std::string((const char*)b)); return 1; }
inline int xQueueReceive(QueueHandle_t q, void* b, int){ if(q->empty()) return 0; strcpy((char*)b,q->front().c_str()); q->pop_front(); return 1; }
#define strlcpy my_strlcpy
