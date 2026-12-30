import {meters} from './walk.mjs'
import {json} from './services.mjs?v=4'

export const coord=p=>p.map(n=>n.toFixed(5)).join(', ')
export const isCoord=name=>/^[-+\d.,;\s]+$/.test(name)
const pending=new Map(),names=new Map()
const nameKey=p=>'putnik-place:'+coord(p)
const localFiles=new Map()
async function localFile(file){
  if(!localFiles.has(file))localFiles.set(file,fetch('places/'+file+'.json').then(r=>r.json()))
  return localFiles.get(file)
}
export async function localObject([y,x]){
  const irk=y>52.19&&y<52.41&&x>104.08&&x<104.48
  const alps=y>46.66&&y<46.79&&x>7.82&&x<8.07
  if(!irk&&!alps)return
  const [objects,streets]=await Promise.all([localFile(irk?'irk-geo':'alps-geo'),irk?localFile('irk-streets'):[]])
  let best=50,result
  const scale=111195*Math.cos(y*Math.PI/180)
  for(const [name,,type,id,points] of objects){
    for(const [lat,lon] of points){
      const d=Math.hypot((lat-y)*111195,(lon-x)*scale)
      if(d<best){best=d;result={name,type,id}}
    }
  }
  for(const [name,id,path] of streets){
    for(let i=1;i<path.length;i++){
      const a=path[i-1],b=path[i]
      const ax=(a[1]-x)*scale,ay=(a[0]-y)*111195
      const dx=(b[1]-a[1])*scale,dy=(b[0]-a[0])*111195
      const f=Math.min(1,Math.max(0,-(ax*dx+ay*dy)/(dx*dx+dy*dy||1)))
      const d=Math.hypot(ax+f*dx,ay+f*dy)
      if(d<best&&d<32&&!(result?.type==='bridge'&&best<25)){
        best=d;result={name:name+', Иркутск',id:'w'+id,path}
      }
    }
  }
  return result
}
export function label(p,name){
  if(name&&!isCoord(name))return name
  const key=nameKey(p)
  if(names.has(key))return names.get(key)
  try{return localStorage.getItem(key)||''}catch{return ''}
}
async function closestTown([lat,lon]){
  const candidates=[]
  const index=await (await fetch('places/index.json')).json()
  const keys=new Set()
  for(const y of [lat-.8,lat+.8])for(const x of [lon-2,lon+2]){
    keys.add(Math.floor(y/10)+'_'+Math.floor(x/10))
  }
  await Promise.all([...keys].filter(k=>index.includes(k)).map(async k=>{
    const rows=await (await fetch('places/'+k+'.json')).json()
    for(const town of rows){
      const d=meters([lat,lon],town)
      if(d<80000)candidates.push({d,town})
    }
  }))
  const closest=candidates.sort((a,b)=>a.d-b.d)[0]
  if(!closest)return ''
  return closest.town[2]+(closest.d>5000?' · '+Math.round(closest.d/1000)+' км':'')
}
async function resolveName([lat,lon]){
  const local=await localObject([lat,lon]).catch(()=>null)
  if(local)return local.name
  try{
    const url='https://photon.komoot.io/reverse?'+new URLSearchParams({lat,lon,limit:10})
    const {features}=await json(url,new AbortController().signal,6500)
    const options=features.map(f=>f.properties)
    const item=options.find(p=>p.name&&!['railway','route','boundary'].includes(p.osm_key))||options.find(p=>p.name||p.street||p.city)
    if(item){
      const first=item.name||item.street||item.city
      return [first,item.city!==first?item.city:null].filter(Boolean).join(', ').slice(0,160)
    }
  }catch{}
  return await closestTown([lat,lon]).catch(()=>'')
}
export async function nearby(p){
  const key=nameKey(p)
  if(label(p))return label(p)
  if(!pending.has(key)){
    pending.set(key,resolveName(p).then(name=>{
      if(name){
        names.set(key,name)
        try{localStorage.setItem(key,name)}catch{}
      }
      return name
    }).finally(()=>pending.delete(key)))
  }
  return pending.get(key)
}

const preferred=['ru','en','de','fr','it','es','pl','pt','uk','nl','ja','zh']
const cache=new Map()
const normalize=s=>s.toLowerCase().split(/ [(]|, /)[0].replaceAll('ё','е').trim()
const langNames=new Intl.DisplayNames(['ru'],{type:'language'})
async function wiki(lang,params,signal){
  signal.throwIfAborted()
  const query=new URLSearchParams({action:'query',format:'json',formatversion:2,origin:'*',...params})
  const response=await json('https://'+lang+'.wikipedia.org/w/api.php?'+query,signal,7000)
  return response.query?.pages||[]
}
async function identify(town,lang,signal){
  const names=[town[2],town[6]].map(normalize)
  const pages=await wiki(lang,{generator:'geosearch',ggscoord:town[0]+'|'+town[1],ggsradius:5000,ggslimit:50,prop:'coordinates|pageprops',ppprop:'wikibase_item|disambiguation'},signal)
  const matches=pages.filter(p=>p.coordinates&&names.includes(normalize(p.title))&&p.pageprops?.disambiguation===undefined)
  const dist=p=>meters(town,[p.coordinates[0].lat,p.coordinates[0].lon])
  const match=matches.sort((a,b)=>dist(a)-dist(b))[0]
  if(!match)throw Error('Нет статьи')
  return {lang,match}
}
export function rank(pages){
  return pages.filter(p=>p?.length>0&&p.title).sort((a,b)=>b.length-a.length)
}
export async function articles(town,signal){
  if(cache.has(town[5]))return cache.get(town[5])
  let seed
  for(const group of [['ru','en'],['de','fr']]){
    try{
      seed=await Promise.any(group.map(lang=>identify(town,lang,signal)))
      break
    }catch{signal.throwIfAborted()}
  }
  if(!seed)return []
  const {lang,match}=seed
  const [base]=await wiki(lang,{pageids:match.pageid,prop:'info|langlinks|extracts',lllimit:500,explaintext:1,exintro:1,exchars:700},signal)
  const titles=new Map((base.langlinks||[]).map(l=>[l.lang,l.title]))
  const langs=preferred.filter(k=>titles.has(k))
  const pages=[{...base,lang}]
  async function load(){
    while(langs.length){
      signal.throwIfAborted()
      const code=langs.shift()
      try{
        const [p]=await wiki(code,{titles:titles.get(code),redirects:1,prop:'info|extracts|pageprops',ppprop:'wikibase_item',explaintext:1,exintro:1,exchars:700},signal)
        if(p?.length&&(!match.pageprops?.wikibase_item||p.pageprops?.wikibase_item===match.pageprops.wikibase_item))pages.push({...p,lang:code})
      }catch{signal.throwIfAborted()}
    }
  }
  await Promise.all([load(),load(),load(),load()])
  const result=rank(pages).map(p=>({
    extract:p.extract,title:p.title,lang:p.lang,size:p.length,language:langNames.of(p.lang),
    url:'https://'+p.lang+'.wikipedia.org/wiki/'+encodeURIComponent(p.title.replaceAll(' ','_'))
  }))
  if(result.length)cache.set(town[5],result)
  return result
}
