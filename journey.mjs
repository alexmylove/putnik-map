import {meters,measure,point} from './walk.mjs?v=5'
export async function itinerary(points,signal,route,notify=()=>{},cache=new Map()){
  const path=[],stops=[],sources=new Set()
  let gap=0
  for(let i=1;i<points.length;i++){
    signal.throwIfAborted()
    notify(i,points.length-1)
    const a=path.at(-1)||points[0].pos,b=points[i].pos,key=JSON.stringify([a,b])
    let leg=cache.get(key)
    if(!leg){
      try{leg=await route(a,b,signal)}
      catch(e){throw Error((points.length>2?'Участок '+i+'. ':'')+e.message)}
      signal.throwIfAborted()
      cache.set(key,leg)
    }
    if(i>1&&meters(a,leg.path[0])>15)throw Error('Участки не соединяются. Передвиньте остановку '+(i-1)+' ближе к дороге.')
    gap=Math.max(gap,meters(a,leg.path[0]),meters(b,leg.path.at(-1)))
    for(const p of leg.path)if(!path.length||meters(path.at(-1),p)>.001)path.push(p)
    if(i<points.length-1)stops.push({name:points[i].name,pos:path.at(-1),index:path.length-1})
    sources.add(leg.provider)
  }
  return {...measure(path),stops,gap,provider:[...sources].join(' / ')}
}
export const capacity=30
export function journal(towns,done){
  const seen=new Set()
  const items=[...towns.history,...towns.current.filter(t=>t.at<=done)]
  items.sort((a,b)=>(b.leg??Infinity)-(a.leg??Infinity)||b.at-a.at||a.proximity-b.proximity||a.town[2].localeCompare(b.town[2]))
  return items.filter(({town})=>{
    if(seen.has(town[5]))return false
    seen.add(town[5])
    return true
  })
}
export function checkExtras(data){
  const notes=data.notes??[]
  if(!Array.isArray(notes))throw Error('Неверные заметки')
  const ids=new Set()
  for(const n of notes){
    if(!n||!point(n.pos)||typeof n.id!=='string'||ids.has(n.id)||!Number.isFinite(n.time)||Math.abs(n.time)>8e15||
       typeof n.text!=='string'||n.text.length>5000||typeof n.name!=='string'||!Array.isArray(n.images)||
       (!n.text.trim()&&!n.images.length)||n.images.length>6||n.images.some(url=>typeof url!=='string'||!/^data:image\/(jpeg|png|webp);base64,[a-z0-9+/]+=*$/i.test(url)))throw Error('Неверная заметка')
    ids.add(n.id)
  }
  for(const leg of [data,...data.history]){
    if(leg.stops!==undefined&&(!Array.isArray(leg.stops)||leg.stops.some(s=>!point(s.pos)||typeof s.name!=='string'||!Number.isInteger(s.index)||s.index<0||s.index>=leg.path.length)))throw Error('Неверные остановки')
  }
  return data
}
