import {locate,measure,meters,trackFor} from './walk.mjs?v=4'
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
      const radius=town[3]>200000?2300:town[3]>20000?1400:850
      const row=Math.floor(y*20),col=Math.floor(x*20)
      const span=Math.min(3,Math.ceil(radius/(5500*Math.cos(y*Math.PI/180))))
      for(let i=row-1;i<=row+1;i++)for(let j=col-span;j<=col+span;j++){
        for(const p of buckets.get(i+','+j)||[]){
          if(meters(p,town)<=radius&&(!found.has(id)||found.get(id).at>p[2]))found.set(id,{at:p[2],town})
        }
      }
    }
  }
  return [...found.values()].sort((a,b)=>a.at-b.at)
}
if(typeof WorkerGlobalScope!=='undefined'){
  self.onmessage=async({data})=>{
    try{
      const history=[]
      for(const path of data.history)history.push(...await settlements(measure(path)))
      postMessage({history,current:await settlements(trackFor(data.path))})
    }catch{postMessage({error:true})}
  }
}
