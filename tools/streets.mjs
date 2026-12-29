// Build the browser routing graph from an Overpass "out body geom" response.
import {readFileSync,writeFileSync} from 'node:fs'
import {gzipSync} from 'node:zlib'
const data=JSON.parse(readFileSync(process.argv[2]))
const ids=new Map(),vertices=[],edges=[]
function node(id,p){
  if(!ids.has(id)){
    ids.set(id,ids.size)
    vertices.push(Math.round(p.lat*1e7),Math.round(p.lon*1e7))
  }
  return ids.get(id)
}
for(const {nodes,geometry,tags:t} of data.elements){
  const allowed=/^(yes|designated|permissive)$/.test(t.foot)
  if(!allowed&&['cycleway','trunk','trunk_link'].includes(t.highway))continue
  if(!allowed&&t.sidewalk==='no'&&['primary','secondary'].includes(t.highway))continue
  const cost=({footway:100,pedestrian:100,steps:135,path:110,living_street:110,residential:115,service:120,primary:190,secondary:170,tertiary:150,track:140})[t.highway]||145
  let prev
  nodes.forEach((id,i)=>{
    const cur=node(id,geometry[i])
    if(i>0&&prev!==cur)edges.push(prev,cur,cost)
    prev=cur
  })
}
const bytes=new Uint32Array([ids.size,...vertices,...edges])
writeFileSync('irkutsk.bin.gz',gzipSync(bytes,{level:9}))
console.log(ids.size,'nodes',edges.length/3,'edges',data.osm3s.timestamp_osm_base)
