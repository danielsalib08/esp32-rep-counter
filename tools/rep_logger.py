"""
rep_logger.py - records sensor data from the ESP32 into a CSV file.

Usage:
    python rep_logger.py <exercise_name> [seconds] [port]

Examples:
    python rep_logger.py bicep_curl
    python rep_logger.py shoulder_press 25
    python rep_logger.py lateral_raise 20 COM9

Close the Arduino Serial Monitor and Serial Plotter first (only one
program can use the port at a time).
"""
import csv
import os
import sys
import time

import serial  # pip install pyserial

name = sys.argv[1] if len(sys.argv) > 1 else "recording"
seconds = float(sys.argv[2]) if len(sys.argv) > 2 else 20
port = sys.argv[3] if len(sys.argv) > 3 else "COM9"

out_dir = os.path.join(os.path.dirname(os.path.abspath(__file__)), "recordings")
os.makedirs(out_dir, exist_ok=True)
stamp = time.strftime("%Y%m%d_%H%M%S")
path = os.path.join(out_dir, f"{name}_{stamp}.csv")

ser = serial.Serial(port, 115200, timeout=1)
time.sleep(2)              # board resets when the port opens
ser.reset_input_buffer()

for n in (3, 2, 1):
    print(f"Starting in {n}...")
    time.sleep(1)
print(f"GO! Recording '{name}' for {seconds:.0f} seconds. Do 5 slow reps, then hold still.")

rows = 0
start = time.time()
with open(path, "w", newline="") as f:
    writer = None
    while time.time() - start < seconds:
        line = ser.readline().decode(errors="ignore").strip()
        if not line or ":" not in line:
            continue
        try:
            pairs = dict(p.split(":", 1) for p in line.split("\t"))
            values = {k: float(v) for k, v in pairs.items()}
        except ValueError:
            continue
        if len(values) < 3:
            continue                      # partial line (cut off mid-send)
        if writer is None:
            keys = list(values.keys())
            writer = csv.writer(f)
            writer.writerow(["t"] + keys)
        if list(values.keys()) != keys:
            continue                      # skip any line that doesn't match
        writer.writerow([round(time.time() - start, 3)] + list(values.values()))
        rows += 1

ser.close()
print(f"Done. Saved {rows} samples to:\n{path}")
