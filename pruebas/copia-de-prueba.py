"""Crea una copia de marcas inventada para probar el diario (no son datos reales)."""
import json,random,datetime as dt,sys,math
R=random.Random(4); M=[]; d=dt.datetime(2026,10,5,11)
for i in range(34):
    d+=dt.timedelta(days=R.choice([1,2,3])); t=d.replace(hour=R.choice([9,10,12,15]))
    if t>dt.datetime(2026,12,30): break
    ola=round(R.uniform(.3,3),1); sub=i%1==0
    M.append({'id':f'p{i}','k':'captura','name':f'Prueba {i+1}','lat':42.2+R.uniform(0,.03),'lon':-8.87+R.uniform(0,.02),'t':int(t.timestamp()*1000),'mod':'sub','h':2,'c':[['Sargo',max(0,round(6-2*ola+R.uniform(-1,1)))]] ,'val':3,'prof':10})
M.append({'id':'vieja','k':'captura','name':'Antigua <img src=x onerror=alert(1)>','lat':42.2,'lon':-8.88,'t':int(dt.datetime(2024,7,14,11).timestamp()*1000),'mod':'cana','c':[['Dorada',2]],'dia':{'h':{'ws':'malo'}},'raro':1})
json.dump({'app':'marea-evolution','v':1,'marcas':M},open(sys.argv[1],'w'))
