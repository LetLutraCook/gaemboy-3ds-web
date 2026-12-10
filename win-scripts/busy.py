# busy.py <processes> <seconds>: keeps that many processes busy, then ends
import sys,time,multiprocessing as M
def f(s):
    t=time.time()
    while time.time()-t<s: sum(range(10000))
if __name__=='__main__':
    P=[M.Process(target=f,args=(float(sys.argv[2]),)) for _ in range(int(sys.argv[1]))]
    [p.start() for p in P]; [p.join() for p in P]
