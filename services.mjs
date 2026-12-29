import {meters,measure} from './walk.mjs'
import {covered,localPath} from './local.mjs'
const pair=p=>[p[1],p[0]].map(n=>n.toFixed(6)).join(',')
async function json(url,signal,timeout=14000){
  const c=new AbortController()
  const cancel=()=>c.abort()
  signal.addEventListener('abort',cancel,{once:true})
  const timer=setTimeout(cancel,timeout)
  try{
    const r=await fetch(url,{signal:c.signal})
    if(!r.ok)throw Error('HTTP '+r.status)
    return await r.json()
  }finally{clearTimeout(timer);signal.removeEventListener('abort',cancel)}
}
export async function route(a,b,signal){
  if(meters(a,b)<10)throw Error('Выберите цель хотя бы в 10 м от старта')
  const controller=new AbortController()
  const cancel=()=>controller.abort()
  signal.addEventListener('abort',cancel,{once:true})
  const child=controller.signal
  const providers=[
    ['BRouter',async()=>{
      const q=new URLSearchParams({lonlats:pair(a)+'|'+pair(b),profile:'hiking-beta',alternativeidx:'0',format:'geojson'})
      return (await json('https://brouter.de/brouter?'+q,child,22000)).features[0].geometry.coordinates
    }],
    ['OSRM Foot',async()=>{
      const url='https://routing.openstreetmap.de/routed-foot/route/v1/driving/'+pair(a)+';'+pair(b)+'?overview=full&geometries=geojson&steps=false'
      return (await json(url,child,17000)).routes[0].geometry.coordinates
    }]
  ]
  if(covered(a,b))providers.unshift(['Иркутск · OSM',async()=>localPath(a,b),true])
  let far=false
  const tasks=providers.map(async ([provider,get,local],i)=>{
    if(i)await new Promise((resolve,reject)=>{
      const timer=setTimeout(resolve,i*2600)
      child.addEventListener('abort',()=>{clearTimeout(timer);reject(Error('Отмена'))},{once:true})
    })
    if(child.aborted)throw Error('Отмена')
    const coords=await get()
    const path=local?coords:coords.map(([x,y])=>[y,x])
    const track=measure(path)
    if(meters(a,path[0])>350||meters(b,path.at(-1))>350){far=true;throw Error('Далеко')}
    return {...track,provider}
  })
  const timeout=setTimeout(cancel,26500)
  try{
    return await Promise.race([Promise.any(tasks),new Promise((_,reject)=>child.addEventListener('abort',()=>reject(Error('Отмена')),{once:true}))])
  }catch{
    throw Error(far?'Слишком далеко от дороги. Поставьте точку ближе к тропе.':'Не удалось построить пеший путь. Повторите попытку или передвиньте точку ближе к дороге.')
  }finally{
    clearTimeout(timeout)
    signal.removeEventListener('abort',cancel)
    cancel()
  }
}
export async function search(q,signal){
  const coords=q.trim().split(/[,; ]+/).map(Number)
  if(coords.length===2&&Math.abs(coords[0])<=85&&Math.abs(coords[1])<=180)return [{name:q,info:'Координаты',pos:coords}]
  const data=await json('https://photon.komoot.io/api/?'+new URLSearchParams({q,limit:6}),signal)
  return data.features.map(f=>{
    const p=f.properties
    return {name:p.name||p.street||q,info:[p.city,p.state,p.country].filter(s=>s&&s!==p.name).join(', '),pos:f.geometry.coordinates.slice(0,2).reverse()}
  })
}
export async function article([y,x,ru,,country,,name],signal){
  for(const lang of ['ru','en']){
    try{
      const params=new URLSearchParams({action:'query',format:'json',origin:'*',generator:'geosearch',ggscoord:y+'|'+x,ggsradius:3500,ggslimit:24,prop:'extracts|info',inprop:'url',exintro:1,explaintext:1,exchars:700,exlimit:20})
      const r=await json('https://'+lang+'.wikipedia.org/w/api.php?'+params,signal,9000)
      const page=Object.values(r.query.pages).find(p=>[ru,name].some(n=>p.title.split(/ [(]|, /)[0].toLowerCase()===n.toLowerCase())&&p.extract)
      if(page)return page
    }catch{signal.throwIfAborted()}
  }
  return null
}
