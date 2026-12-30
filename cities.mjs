import {locate,measure,meters,trackFor} from './walk.mjs?v=4'
import {scan} from './discover.mjs'
const index=fetch('places/index.json').then(r=>r.json()).then(keys=>new Set(keys))
const cache=new Map()
async function cell(key){
  if(!(await index).has(key))return []
  if(!cache.has(key))cache.set(key,fetch('places/'+key+'.json').then(r=>r.json()))
  return cache.get(key)
}
export async function settlements(track){
  const cells=new Set(), buckets=new Map(), found=new Map()
  // Sample the line, including sparse segments. Use a 0.05 degree grid.
  for(let d=0;d<track.total+200;d+=200){
    const {pos:[y,x],done}=locate(track,d)
    const row=Math.floor(y*20),col=Math.floor(x*20)
    const key=row+','+col
    if(!buckets.has(key)){
      buckets.set(key,[])
      for(const i of [-1,1])for(const j of [-3,3])cells.add(Math.floor((row+i)/200)+'_'+Math.floor((col+j)/200))
    }
    buckets.get(key).push([y,x,done])
  }
  for(const key of cells){
    for(const town of await cell(key)){
      const [y,x,,,country,id]=town
      const radius=town[3]>200000?2300:town[3]>20000?1400:1005
      const row=Math.floor(y*20),col=Math.floor(x*20)
      const span=Math.min(3,Math.ceil(radius/(5500*Math.cos(y*Math.PI/180))))
      for(let i=row-1;i<=row+1;i++)for(let j=col-span;j<=col+span;j++){
        for(const p of buckets.get(i+','+j)||[]){
          const proximity=meters(p,town)
          if(proximity<=radius&&(!found.has(id)||found.get(id).at>p[2]))found.set(id,{at:p[2],town,proximity})
        }
      }
    }
  }
  return [...found.values()].sort((a,b)=>a.at-b.at)
}
if(typeof WorkerGlobalScope!=='undefined'){
  let current,covered=0,scanning=false,target=0
  async function advance(){
    if(scanning||!current)return
    scanning=true
    try{
      while(covered<=target){
        covered=await scan(current,target,covered,rows=>postMessage({rows,current:true}))
      }
    }catch{postMessage({partial:true});covered=Infinity}
    finally{scanning=false}
  }
  self.onmessage=async({data})=>{
    target=data.done
    if(!data.path)return advance()
    current=data.path
    const history=[]
    try{
      for(const [leg,path] of data.history.entries()){
        for(const t of await settlements(measure(path)))history.push({...t,leg})
      }
      postMessage({history,settlements:await settlements(trackFor(data.path))})
    }catch{postMessage({partial:true})}
    await advance()
    for(let leg=data.history.length-1;leg>=0;leg--){
      const path=data.history[leg]
      try{await scan(path,measure(path).total,0,rows=>postMessage({rows,leg}))}
      catch{postMessage({partial:true})}
    }
  }
}
