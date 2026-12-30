import {meters,locate,trackFor} from './walk.mjs?v=5'

const types={
  peak:'Вершина',ridge:'Хребет',valley:'Долина',cliff:'Скала',cave_entrance:'Пещера',spring:'Источник',water:'Водоём',bay:'Залив',beach:'Пляж',cape:'Мыс',wood:'Лес',glacier:'Ледник',volcano:'Вулкан',waterfall:'Водопад',river:'Река',stream:'Ручей',canal:'Канал',island:'Остров',islet:'Островок',viewpoint:'Смотровая площадка',museum:'Музей',attraction:'Достопримечательность',monument:'Памятник',memorial:'Мемориал',castle:'Замок',ruins:'Руины',archaeological_site:'Археологический объект',park:'Парк',nature_reserve:'Заповедник',lighthouse:'Маяк',bridge:'Мост',tower:'Башня',garden:'Сад'
}
const tags=['natural','waterway','historic','tourism','leisure','place','man_made']
export function compact(elements){
  const items=[]
  for(const el of elements){
    const t=el.tags||{}
    const type=tags.map(k=>t[k]).find(k=>Object.hasOwn(types,k))
    if(!type||!t.name)continue
    const name=t['name:ru']||t.name
    const id=t.wikidata||el.type[0]+el.id
    const paths=el.members?el.members.map(m=>m.geometry):[el.geometry||[el]]
    const points=[]
    for(const path of paths){
      let prev
      for(const p of path||[]){
        if(!p){prev=null;continue}
        const pos=[p.lat,p.lon]
        if(prev){
          const n=Math.min(300,Math.ceil(meters(prev,pos)/65))
          for(let i=1;i<n;i++)points.push(prev.map((x,j)=>+(x+(pos[j]-x)*i/n).toFixed(6)))
        }
        if(!prev||meters(prev,pos)>22){points.push(pos);prev=pos}
      }
    }
    if(points.length)items.push([name,t.name,type,id,points])
  }
  return items
}
// Project each nearby feature sample onto the walking line, then find the
// first metre at which it enters the 1 km circle around the traveller.
export function along(track,items,lo=0,hi=track.total){
  const grid=new Map(),found=new Map()
  const yScale=111195,xScale=yScale*Math.cos(locate(track,(lo+hi)/2).pos[0]*Math.PI/180)
  const cell=(v,s)=>Math.floor(v*s/1200)
  for(let d=lo;;d=Math.min(hi,d+150)){
    const p=locate(track,d).pos,key=cell(p[0],yScale)+','+cell(p[1],xScale)
    if(!grid.has(key))grid.set(key,[])
    grid.get(key).push({p,d})
    if(d>=hi)break
  }
  for(const [name,original,type,id,points] of items){
    const key=type+'|'+original.toLowerCase()
    for(const pos of points){
      const r=cell(pos[0],yScale),c=cell(pos[1],xScale)
      for(let i=r-1;i<=r+1;i++)for(let j=c-1;j<=c+1;j++){
        for(const {p,d} of grid.get(i+','+j)||[]){
          if(found.get(key)?.at<d-150)break
          if(meters(pos,p)>1150)continue
          let a=Math.max(lo,d-150),b=Math.min(hi,d+150)
          // Find the closest point in this short interval even for a tangent crossing.
          for(let k=0;k<10;k++){
            const u=a+(b-a)/3,v=b-(b-a)/3
            if(meters(pos,locate(track,u).pos)<meters(pos,locate(track,v).pos))b=v
            else a=u
          }
          let at=[a,b,d].find(x=>meters(pos,locate(track,x).pos)<=1000)
          if(at===undefined)continue
          a=Math.max(lo,d-150)
          if(meters(pos,locate(track,a).pos)<=1000)at=a
          else for(let k=0;k<10;k++){
            const mid=(a+at)/2
            if(meters(pos,locate(track,mid).pos)<=1000)at=mid
            else a=mid
          }
          const earlier=found.get(key)
          if(!earlier||at<=earlier.at){
            const proximity=meters(pos,locate(track,at).pos)
            if(!earlier||at<earlier.at||proximity<earlier.proximity){
              found.set(key,{at,proximity,town:[...pos,name,0,types[type],'osm:'+id,original],feature:true})
            }
          }
        }
      }
    }
  }
  return [...found.values()].sort((a,b)=>a.at-b.at)
}
const regions=[['irk',52.19,104.08,52.41,104.48],['alps',46.66,7.82,46.79,8.07]]
const bundles=new Map()
const chunk=20000
let lastRequest=0
async function objects(track,start,end){
  const samples=[]
  for(let d=start;;d=Math.min(end,d+500)){
    samples.push(locate(track,d).pos.map(x=>+x.toFixed(5)))
    if(d>=end)break
  }
  for(const [name,s,w,n,e] of regions){
    if(samples.every(([y,x])=>y>s+.01&&y<n-.01&&x>w+.016&&x<e-.016)){
      if(!bundles.has(name))bundles.set(name,fetch('places/'+name+'-geo.json').then(r=>r.json()))
      return bundles.get(name)
    }
  }
  const path=samples.flat().join(',')
  const cache=await self.caches?.open('putnik-objects-v1').catch(()=>null)
  const key=new URL('features/'+path,import.meta.url).href
  const cached=await cache?.match(key)
  if(cached)return cached.json()
  const ys=samples.map(p=>p[0]),xs=samples.map(p=>p[1])
  const bbox=[Math.min(...ys)-.02,Math.min(...xs)-.16,Math.max(...ys)+.02,Math.max(...xs)+.16]
  const q='[out:json][timeout:20];nwr["name"][~"^('+tags.join('|')+')$"~"^('+Object.keys(types).join('|')+')$"](around:1300,'+path+');out geom('+bbox.join(',')+') qt;'
  const wait=lastRequest+3000-Date.now()
  if(wait>0)await new Promise(r=>setTimeout(r,wait))
  lastRequest=Date.now()
  const res=await fetch('https://overpass-api.de/api/interpreter',{method:'POST',body:new URLSearchParams({data:q}),signal:AbortSignal.timeout(30000)})
  if(!res.ok)throw Error('Нет ответа')
  const data=await res.json()
  if(data.remark)throw Error('Неполный ответ')
  const result=compact(data.elements)
  await cache?.put(key,new Response(JSON.stringify(result))).catch(()=>{})
  return result
}
export async function scan(path,done,from,report){
  const track=trackFor(path)
  let start=from
  while(start<=done&&start<=track.total){
    const end=Math.min(start+chunk,track.total)
    const items=await objects(track,start,end)
    report(along(track,items,start,end))
    start+=chunk
  }
  return start
}
