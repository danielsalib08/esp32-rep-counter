import csv, math, sys, collections
from collections import defaultdict
import os
P=sys.argv[1] if len(sys.argv)>1 and sys.argv[1].endswith('.csv') else os.path.join(os.path.dirname(os.path.abspath(__file__)),'..','..','data','all_recordings.csv')
data=defaultdict(list)
for r in csv.DictReader(open(P)):
    data[r['file']].append(r)

def get(r,k1,k2):
    v=r.get(k1) or r.get(k2)
    return float(v) if v not in (None,'') else None

def label(f):
    for k,v in [('curl','CURL'),('tricep','EXTEND'),('extend','EXTEND'),('lateral','RAISE'),('row','ROW'),('press','PRESS'),('shake','SHAKE')]:
        if k in f: return v
    return '?'

def simulate(rows, mmin, mmax, tmin, tmax, start_idx=0, force=False, zmin=-9, zmax=9):
    sm=None; out=[]; reps=0
    samples=[]
    for r in rows:
        a=[get(r,'ax','x'),get(r,'ay','y'),get(r,'az','z')]
        if None in a: continue
        samples.append((float(r['t']),a))
    t0=samples[start_idx][0]
    lastShake=-9; sm=list(samples[0][1])
    ref=list(sm); settled=False; stillSince=t0
    lo=hi=0; reachedTop=False; topTime=0; repStart=None; segFar=0; tiltSum=0; tiltN=0
    topv=[0,0,0]; haveDir=False; locked=False; far=0; dirv=[0,0,0]; lastRep=-99; repTimes=[]; events=[]
    for i,(t,a) in enumerate(samples):
        mag=math.sqrt(sum(x*x for x in a))
        if abs(mag-1)>0.9: lastShake=t
        shaking=t-lastShake<0.5
        for k in range(3): sm[k]+=0.1*(a[k]-sm[k])
        if i<start_idx: continue
        if i==start_idx: ref=list(sm); stillSince=t
        if not settled:
            if any(abs(sm[k]-ref[k])>0.05 for k in range(3)): ref=list(sm); stillSince=t
            if t-t0>1.0 and (force or t-stillSince>0.5):
                settled=True; rest=list(sm); segFar=0; tiltSum=0; tiltN=0; events.append(('GO',round(t,1)))
            continue
        if reps>0 and t-lastRep>8: break
        if reps==0 and t-t0>30: break
        if shaking: reachedTop=False; repStart=None; continue
        d=[sm[k]-rest[k] for k in range(3)]; dist=math.sqrt(sum(x*x for x in d))
        if dist>segFar: topv=list(sm)
        segFar=max(segFar,dist); tiltSum+=sm[0]; tiltN+=1
        if not locked and dist>far and dist>0.05:
            far=dist; dirv=[x/dist for x in d]; haveDir=True
        if not haveDir: continue
        s=sum(d[k]*dirv[k] for k in range(3))
        lo=min(s,lo+0.0005); hi=max(s,hi-0.0005); rng=hi-lo
        if rng<0.18: continue
        top=lo+0.7*rng; bot=lo+0.4*rng
        if not reachedTop and repStart is None and s>bot: repStart=t
        if not reachedTop and repStart is not None and s<bot: repStart=None
        if not reachedTop and s>top: reachedTop=True; topTime=t
        if reachedTop and s<bot:
            reachedTop=False
            if t-lastRep>0.8 and t-topTime>0.3:
                tilt=tiltSum/tiltN
                ok=mmin<=segFar<=mmax and tmin<=tilt<=tmax and zmin<=topv[2]<=zmax
                events.append((round(t,1),round(segFar,2),round(tilt,2),ok,tuple(round(x,2) for x in rest),tuple(round(x,2) for x in dirv),tuple(round(x,2) for x in topv)))
                if ok:
                    reps+=1; lastRep=t; repTimes.append(t); locked=True
                segFar=0; tiltSum=0; tiltN=0
            repStart=None
    # rhythm undo
    if len(repTimes)>=3:
        gaps=sorted(repTimes[i]-repTimes[i-1] for i in range(1,len(repTimes)-1))
        g=len(gaps); typ=gaps[g//2] if g%2 else (gaps[g//2-1]+gaps[g//2])/2
        lg=repTimes[-1]-repTimes[-2]
        if lg<0.8*typ or lg>1.75*typ: reps-=1
    return reps, events

def start_of(rows):
    # index where device counting first becomes 1 (v-era logs), else 0
    idx=0
    for i,r in enumerate(rows):
        if r.get('counting') not in (None,''):
            if float(r['counting'])==1:
                return i
        else: return 0
    return 0

if __name__=='__main__':
    for f,rows in sorted(data.items()):
        if len(rows)<10: continue
        reps,ev=simulate(rows,0,9,-9,9,start_of(rows))
        print(label(f),f,'reps',reps, 'dev', rows[-1].get('reps'))
        for e in ev: print('   ',e)
