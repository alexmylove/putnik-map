const rad = Math.PI / 180
export function meters([a,b],[c,d]) {
  const h = Math.sin((c-a)*rad/2)**2 + Math.cos(a*rad)*Math.cos(c*rad)*Math.sin((d-b)*rad/2)**2
  return 12742000*Math.asin(Math.sqrt(Math.min(1,h)))
}
export const point = p => Array.isArray(p) && p.length===2 && p.every(Number.isFinite) && Math.abs(p[0])<=90 && Math.abs(p[1])<=180
export function measure(path) {
  if(!Array.isArray(path)||path.length<2||!path.every(point)) throw Error('Некорректная геометрия маршрута')
  const distances=[0]
  for(let i=1;i<path.length;i++) distances.push(distances[i-1]+meters(path[i-1],path[i]))
  const total=distances.at(-1)
  if(total<0.01) throw Error('Точки слишком близко друг к другу')
  return {path, distances, total}
}
export function locate({path,distances,total},distance){
  const done=Math.min(total,Math.max(0,distance))
  let low=0, high=path.length-1
  while(high-low>1){
    const mid=(low+high)>>1
    if(distances[mid]<=done) low=mid
    else high=mid
  }
  const f=(done-distances[low])/(distances[high]-distances[low]||1)
  const pos=done===total?path.at(-1):path[low].map((x,i)=>x+(path[high][i]-x)*f)
  return {pos,low,done,remaining:total-done}
}
export function progress(state,track,now){
  const elapsed=state.running?Math.max(0,now-state.time):0
  return locate(track,state.offset+elapsed*state.speed/3600)
}
export function change(state,track,now,patch) {
  const {done,remaining}=progress(state,track,now)
  return {...state,time:now,offset:done,...patch,...(remaining?{}:{running:false})}
}
export function archive(state,track,now){
  const {done,low,pos,remaining}=progress(state,track,now)
  if(done<0.01)return state.history
  const path=remaining?[...track.path.slice(0,low+1),pos]:track.path
  return [...state.history,{path,from:state.from,to:remaining?'Смена цели':state.to,
    end:remaining?now:state.time+Math.max(0,track.total-state.offset)*3600/state.speed}]
}
export function validate(state){
  if(state?.version!==1||!Array.isArray(state.history)||typeof state.running!=='boolean'||
    !Number.isFinite(state.time)||state.time<0||state.time>8e15||
    !Number.isFinite(state.offset)||state.offset<0||!(state.speed>=1&&state.speed<=15&&Number.isInteger(state.speed)))throw Error('Неверные данные')
  for(const leg of [...state.history,state]){
    if(typeof leg.from!=='string'||typeof leg.to!=='string'||leg.from.length>300||leg.to.length>300) throw Error('Неверные названия')
    if(leg!==state&&(!Number.isFinite(leg.end)||Math.abs(leg.end)>8e15))throw Error('Неверная дата')
    measure(leg.path)
  }
  return state
}
