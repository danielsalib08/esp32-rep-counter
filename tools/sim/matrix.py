import sys; sys.path.insert(0,__import__('os').path.dirname(__file__))
from sim import *
MODES=['CURL','EXTEND','RAISE','ROW','PRESS']
V10=dict(mn=[0.55,0.50,0.45,0.15,0.15],mx=[1.80,1.60,1.10,0.85,0.80],tn=[-1.2,0.28,-1.2,-1.2,0.30],tx=[0.28,1.2,0.20,-0.40,1.3],zn=[-9]*5,zx=[9]*5)
V11=dict(mn=[0.55,0.50,0.60,0.15,0.15],mx=[1.80,1.60,1.10,0.70,0.80],tn=[-0.60,0.28,-0.75,-1.2,0.30],tx=[0.28,1.2,0.20,-0.60,1.3],zn=[-0.28,-9,-9,-0.20,-9],zx=[9,9,-0.28,9,9])
def actual(f):
    if 'wrong_curl' in f: return 'EXTEND'
    if 'wrong_extend' in f: return 'CURL'
    return label(f)
skip=('lateral_raise_20261215_175649','tricep_extension_20261215_180024','lateral_raise_20261215_175908')
def run(P):
    res={}
    for f,rows in sorted(data.items()):
        if len(rows)<10 or f.startswith(skip): continue
        raw = not rows[0].get('counting')
        si=start_of(rows)
        truth=simulate(rows,0,9,-9,9,si,force=raw)[0]
        row=[simulate(rows,P['mn'][m],P['mx'][m],P['tn'][m],P['tx'][m],si,raw,P['zn'][m],P['zx'][m])[0] for m in range(5)]
        res[f]=(actual(f),truth,row)
    return res
if __name__=='__main__':
    a=run(V10); b=run(V11)
    print(f"{'actual':7}{'file':28}{'all':>4}  v10 C E Ra Ro P   |  v11 C E Ra Ro P")
    for f in a:
        act,tr,r1=a[f]; r2=b[f][2]
        print(f"{act:7}{f[:27]:28}{tr:>4}   "+' '.join(f'{x:2}' for x in r1)+"   |   "+' '.join(f'{x:2}' for x in r2))
