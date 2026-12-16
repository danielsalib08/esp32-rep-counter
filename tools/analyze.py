"""
analyze.py - analyzes a rep_logger.py recording.

Usage:
    python analyze.py                      (analyzes the newest recording)
    python analyze.py recordings\file.csv  (analyzes a specific file)

For each signal it reports how much it swings, and how many reps the
v5 detection method (smoothing + 70%/40% hysteresis lines) would find.
The signal with the biggest swing and the right rep count is the best
one to detect that exercise with.
"""
import csv, glob, os, sys

here = os.path.dirname(os.path.abspath(__file__))
if len(sys.argv) > 1:
    path = sys.argv[1]
else:
    files = glob.glob(os.path.join(here, "recordings", "*.csv"))
    path = max(files, key=os.path.getmtime)

rows = list(csv.DictReader(open(path)))
t = [float(r["t"]) for r in rows]
print(f"File: {os.path.basename(path)}  ({len(rows)} samples, {t[-1]:.1f} s)\n")
print(f"{'signal':<7}{'min':>9}{'max':>9}{'swing':>9}{'reps':>6}   rep times (s)")

def detect(values, alpha=0.1, top_pct=0.7, bot_pct=0.4):
    s, smooth = values[0], []
    for v in values:
        s += alpha * (v - s)
        smooth.append(s)
    lo, hi = min(smooth), max(smooth)
    top, bot = lo + top_pct * (hi - lo), lo + bot_pct * (hi - lo)
    up, start, reps = False, 0, []
    for ti, v in zip(t, smooth):
        if not up and v > top:
            up, start = True, ti
        if up and v < bot:
            up = False
            reps.append((start, ti))
    return hi - lo, reps

for col in [c for c in rows[0] if c != "t"]:
    v = [float(r[col]) for r in rows]
    swing, reps = detect(v)
    times = ", ".join(f"{a:.1f}" for a, b in reps)
    unit = "g" if col.startswith("a") else "dps"
    print(f"{col:<7}{min(v):>9.2f}{max(v):>9.2f}{swing:>8.2f}{unit[0]}{len(reps):>6}   {times}")
