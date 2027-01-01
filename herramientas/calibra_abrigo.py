"""Compara la ola que llega a cada punto según el abrigo con la de MeteoGalicia (SWAN). Solo para comprobar."""
import json,math,urllib.request,pathlib,statistics as st,itertools
B=pathlib.Path(__file__).parent.parent/'web'
OFF={'rias':(42.20,-9.0),'arousa':(42.47,-9.10),'muros':(42.78,-9.22),'morte':(43.10,-9.32),'laxe':(43.38,-9.10),'coruna':(43.50,-8.48),'ortegal':(43.80,-8.05),'marina':(43.68,-7.15)}
R=[]
for z,(la,lo) in OFF.items():
    d=B/'data' if z=='rias' else B/'zonas'/z
    m=json.load(open(d/'meta.json',encoding='utf8')); ms=json.load(open(d/'meteosix.json',encoding='utf8')); F=(d/'fetch.bin').read_bytes(); f=m['fetch'] if 'fetch' in m else None
    if z=='rias': print('meta.fetch',f,len(F))
    P=ms['points']; off=min(P,key=lambda p:(p['lat']-la)**2+(p['lon']-lo)**2); t=P[0]['t']
    u=f'https://marine-api.open-meteo.com/v1/marine?latitude={la}&longitude={lo}&hourly=wave_direction&timezone=Europe/Madrid&start_date={t[0][:10]}&end_date={t[-1][:10]}'
    h=json.load(urllib.request.urlopen(u,timeout=30))['hourly']; D=dict(zip(h['time'],h['wave_direction']))
    w,hh,s=f['w'],f['h'],f['stride']
    def cel(a,b):
        X=6378137*math.radians(b); Y=6378137*math.log(math.tan(math.pi/4+math.radians(a)/2)); x=int((X-m['xW'])/(m['xE']-m['xW'])*m['w']/s); y=int((m['yN']-Y)/(m['yN']-m['yS'])*m['h']/s)
        return y*w+x if 0<=x<w and 0<=y<hh else None
    for p in P:
        k=cel(p['lat'],p['lon'])
        if k is None: continue
        fe=[F[i*w*hh+k]*f['cellKm'] for i in range(16)]
        if max(fe)==0: continue
        for i in range(0,len(t),6):
            a,b,dr=p['hs'][i],off['hs'][i],D.get(t[i][:16])
            if a is None or not b or dr is None or b<1: continue
            R.append((z,p['lat'],p['lon'],fe,dr,a/b))
print('muestras',len(R),'puntos',len({r[:3] for r in R}))
def viejo(fe,d): return min(1,max(fe[round((d+x)%360/22.5)%16] for x in(-22.5,0,22.5))/15)**.8
def uno(fe,d): return min(1,fe[round(d%360/22.5)%16]/15)**.8
def espec(s,L,piso):
    def g(fe,d):
        n=q=0
        for i in range(16):
            a=math.radians(i*22.5-d); c=math.cos(a)
            if c<=0: continue
            w=c**(2*s); n+=w; q+=w*min(1,fe[i]/L)
        return max(piso,math.sqrt(q/n))
    return g
def mide(g):
    e=[g(r[3],r[4])-min(1.3,r[5]) for r in R]; return st.mean(map(abs,e)),st.mean(e)
print('actual(max)',mide(viejo)); print('app original',mide(uno)); 
L=sorted((mide(espec(s,l,p))+(s,l,p) for s in(1,2,4,8) for l in(10,15,25,40) for p in(0,.1,.2)))[:5]; print(*L,sep='\n')
s,l,p=L[0][2:]; g=espec(s,l,p); G={}
for r in R: G.setdefault(r[:3],[]).append((r[5],g(r[3],r[4]),viejo(r[3],r[4])))
for k,v in G.items(): print(k,*(round(st.mean(c),2) for c in zip(*v)))
# ¿acierta en zonas no usadas para elegir?
T=[]
for z in OFF:
    tr=[r for r in R if r[0]!=z]; te=[r for r in R if r[0]==z]
    b=min(((st.mean(abs(espec(*c)(r[3],r[4])-min(1.3,r[5])) for r in tr)),c) for c in itertools.product((1,2,4,8),(10,15,25,40),(0,.1,.2)))[1]
    T.append((z,b,round(st.mean(abs(espec(*b)(r[3],r[4])-min(1.3,r[5])) for r in te),3),round(st.mean(abs(viejo(r[3],r[4])-min(1.3,r[5])) for r in te),3)))
print(*T,sep='\n')
# corrección local: cuánto se desvía SWAN de la fórmula en los puntos cercanos, con menos peso cuanto más lejos
g=espec(4,25,0); Q={k:(st.mean(min(1.2,a) for a,_,_ in v),st.mean(b for _,b,_ in v)) for k,v in G.items()} if (s,l,p)==(4,25,0) else {}
def corr(la,lo,sig,peso0,fuera=None):
    n=q=0
    for (z,a,b),(re,es) in Q.items():
        if (z,a,b)==fuera or (fuera and abs(a-fuera[1])<1e-6 and abs(b-fuera[2])<1e-6): continue
        d=math.hypot((a-la)*111,(b-lo)*81); w=math.exp(-d*d/2/sig/sig); n+=w; q+=w*math.log(max(.03,re)/max(.03,es))
    return math.exp(q/(n+peso0))
base=st.mean(abs(re-es) for re,es in Q.values()); print('\nsin corregir',round(base,3))
for sig in(2,3,5,8):
    for p0 in(.2,.5,1): print(sig,p0,round(st.mean(abs(re-min(1,es*corr(k[1],k[2],sig,p0,k))) for k,(re,es) in Q.items()),3),'protegidos',round(st.mean(abs(re-min(1,es*corr(k[1],k[2],sig,p0,k))) for k,(re,es) in Q.items() if es<.6),3),round(st.mean(abs(re-es) for re,es in Q.values() if es<.6),3))
L=[[a,b,round(max(-1.5,min(1,math.log(max(.03,re)/max(.03,es)))),2)] for (z,a,b),(re,es) in Q.items()]
(B/'abrigo.json').write_text(json.dumps({'que':'Correccion local del abrigo frente a MeteoGalicia (SWAN)','sig':4,'peso0':0.3,'L':L}),encoding='utf8'); print('guardado',len(L))
