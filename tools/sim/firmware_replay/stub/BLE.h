#pragma once
#include "Arduino.h"
struct BLEUUID { BLEUUID(const char*){} };
struct BLEConnInfo {};
enum class BLEProperty : int { Read=2, WriteNR=4, Write=8, Notify=16 };
inline BLEProperty operator|(BLEProperty a, BLEProperty b){ return (BLEProperty)((int)a|(int)b); }
enum class BLEPermission : int { ReadOpen=1, WriteOpen=16 };
struct BLECharacteristic;
struct ChrState { std::string val; std::function<void(BLECharacteristic&, const BLEConnInfo&)> onW; int subs=1; bool isNotify=false; };
void onNotify(const std::string&);
struct BLECharacteristic { std::shared_ptr<ChrState> st;
  explicit operator bool() const { return (bool)st; }
  void setValue(const String&v){ st->val=v.s; }
  String getStringValue() const { return String(st->val); }
  void notify(){ onNotify(st->val); }
  size_t getSubscribedCount() const { return st->subs; }
  void onWrite(std::function<void(BLECharacteristic&, const BLEConnInfo&)> f){ st->onW=f; } };
extern BLECharacteristic* simCmdChr;
struct BLEService { bool ok=true; explicit operator bool() const {return ok;}
  BLECharacteristic createCharacteristic(BLEUUID, BLEProperty p, BLEPermission){ BLECharacteristic c; c.st=std::make_shared<ChrState>(); return c; } };
struct BLEServer { explicit operator bool() const {return true;}
  void onDisconnect(std::function<void(BLEServer, const BLEConnInfo&, uint8_t)>){}
  BLEService createService(BLEUUID){ return BLEService(); } bool start(){ return true; } };
struct BLEAdvertising { void addServiceUUID(BLEUUID){} bool start(){ return true; } };
struct BLEClass { bool begin(const char*){ return true; } BLEServer createServer(){ return BLEServer(); } BLEAdvertising getAdvertising(){ return BLEAdvertising(); } void startAdvertising(){} };
extern BLEClass BLE;
