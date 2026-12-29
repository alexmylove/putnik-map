// OpenStreetMap walking network. Distances use a local tangent plane near Irkutsk.
const inside=([y,x])=>y>=52.20&&y<=52.39&&x>=104.10&&x<=104.45
export const covered=(a,b)=>inside(a)&&inside(b)
const X=68100,Y=111200
export function graph(buffer){
  const raw=new Uint32Array(buffer),n=raw[0],base=1+2*n,m=(raw.length-base)/3
  if(!Number.isInteger(m)||!n)throw Error('Повреждены данные дорог')
  const lat=i=>raw[1+2*i]/1e7,lon=i=>raw[2+2*i]/1e7
  const head=new Int32Array(n).fill(-1),next=new Int32Array(2*m),dest=new Uint32Array(2*m),cost=new Float32Array(2*m)
  function add(i,u,v,w){next[i]=head[u];head[u]=i;dest[i]=v;cost[i]=w}
  for(let i=0;i<m;i++){
    const j=base+3*i,u=raw[j],v=raw[j+1]
    const w=Math.hypot((lat(u)-lat(v))*Y,(lon(u)-lon(v))*X)*raw[j+2]/100
    add(i*2,u,v,w)
    add(i*2+1,v,u,w)
  }
  // Reject isolated driveways when snapping to the pedestrian network.
  const seen=new Uint8Array(n),stack=new Uint32Array(n)
  let largest=0,main=new Uint8Array(n)
  for(let s=0;s<n;s++){
    if(seen[s])continue
    stack[0]=s;seen[s]=1
    let size=1
    for(let i=0;i<size;i++){
      for(let j=head[stack[i]];j!==-1;j=next[j]){
        const v=dest[j]
        if(!seen[v]){seen[v]=1;stack[size++]=v}
      }
    }
    if(size>largest){
      largest=size;main.fill(0)
      for(let k=0;k<size;k++)main[stack[k]]=1
    }
  }
  function snap([y,x]){
    let best=125**2,hit
    for(let i=0;i<m;i++){
      const u=dest[2*i+1],v=dest[2*i]
      if(!main[u])continue
      const ay=(lat(u)-y)*Y,ax=(lon(u)-x)*X,by=(lat(v)-y)*Y,bx=(lon(v)-x)*X
      const dx=bx-ax,dy=by-ay
      const f=Math.max(0,Math.min(1,-(ax*dx+ay*dy)/(dx*dx+dy*dy||1)))
      const d=(ax+dx*f)**2+(ay+dy*f)**2
      if(d<best){best=d;hit={u,v,f,i,p:[lat(u)+dy*f/Y,lon(u)+dx*f/X]}}
    }
    if(!hit)throw Error('Нет близкой дороги')
    return hit
  }
  return function find(a,b){
    const s=snap(a),t=snap(b)
    if(s.i===t.i)return [s.p,t.p]
    const dist=new Float64Array(n).fill(Infinity),prev=new Int32Array(n).fill(-1)
    const heap=[]
    function push(u,d,parent){
      if(dist[u]<=d)return
      dist[u]=d;prev[u]=parent
      const score=d+Math.hypot((lat(u)-t.p[0])*Y,(lon(u)-t.p[1])*X)
      let k=heap.length
      while(k>0&&heap[(k-1)>>1][0]>score){heap[k]=heap[(k-1)>>1];k=(k-1)>>1}
      heap[k]=[score,u,d]
    }
    push(s.u,s.f*cost[s.i*2],-1)
    push(s.v,(1-s.f)*cost[s.i*2],-1)
    let end=-1,best=Infinity
    while(heap.length){
      const [score,u,d]=heap[0],last=heap.pop()
      if(score>=best)break
      if(heap.length){
        let k=0
        while(2*k+1<heap.length){
          let c=2*k+1
          if(c+1<heap.length&&heap[c+1][0]<heap[c][0])c++
          if(last[0]<=heap[c][0])break
          heap[k]=heap[c];k=c
        }
        heap[k]=last
      }
      if(d!==dist[u])continue
      if(u===t.u||u===t.v){
        const full=d+(u===t.u?t.f:1-t.f)*cost[t.i*2]
        if(full<best){end=u;best=full}
      }
      for(let j=head[u];j!==-1;j=next[j])push(dest[j],d+cost[j],u)
    }
    if(end<0)throw Error('Нет пути')
    const result=[t.p]
    for(let v=end;v!==-1;v=prev[v])result.push([lat(v),lon(v)])
    result.push(s.p)
    return result.reverse()
  }
}
let loading
export async function localPath(a,b){
  loading??=fetch(new URL('irkutsk.bin.gz',import.meta.url)).then(async r=>{
    if(!r.ok)throw Error()
    const stream=r.body.pipeThrough(new DecompressionStream('gzip'))
    return graph(await new Response(stream).arrayBuffer())
  }).catch(e=>{loading=null;throw e})
  return (await loading)(a,b)
}
