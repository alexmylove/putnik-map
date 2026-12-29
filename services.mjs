import {meters,measure} from './walk.mjs'
const pair=p=>[p[1],p[0]].map(n=>n.toFixed(6)).join(',')
async function json(url,signal,timeout=14000){
  const r=await fetch(url,{signal:AbortSignal.any([signal,AbortSignal.timeout(timeout)])})
  if(!r.ok)throw Error('HTTP '+r.status)
  return r.json()
}
export async function route(a,b,signal){
  if(meters(a,b)<10)throw Error('Выберите цель хотя бы в 10 м от старта')
  const providers=[
    ['BRouter',async()=>{
      const q=new URLSearchParams({lonlats:pair(a)+'|'+pair(b),profile:'hiking-beta',alternativeidx:'0',format:'geojson'})
      return (await json('https://brouter.de/brouter?'+q,signal,25000)).features[0].geometry.coordinates
    }],
    ['OSRM Foot',async()=>{
      const url='https://routing.openstreetmap.de/routed-foot/route/v1/driving/'+pair(a)+';'+pair(b)+'?overview=full&geometries=geojson&steps=false'
      return (await json(url,signal,20000)).routes[0].geometry.coordinates
    }]
  ]
  let far=false
  for(const [provider,get] of providers){
    try{
      const path=(await get()).map(([x,y])=>[y,x])
      const track=measure(path)
      if(meters(a,path[0])>350||meters(b,path.at(-1))>350){far=true;continue}
      return {...track,provider}
    }catch{signal.throwIfAborted()}
  }
  throw Error(far?'Слишком далеко от дороги. Поставьте точку ближе к тропе.':'Пеший путь не найден или сервис недоступен. Попробуйте более близкую точку на дороге.')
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
