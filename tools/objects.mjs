import {readFileSync,writeFileSync} from 'node:fs'
import {compact} from '../discover.mjs'
for(const name of ['irk','alps']){
  const data=JSON.parse(readFileSync('checks/'+name+'-geo.json'))
  const result=compact(data.elements)
  console.log(name,result.length)
  writeFileSync('places/'+name+'-geo.json',JSON.stringify(result))
}
const streets=JSON.parse(readFileSync('checks/irk-osm.json')).elements
  .filter(e=>e.tags?.name&&e.geometry)
  .map(e=>[e.tags['name:ru']||e.tags.name,e.id,e.geometry.map(p=>[p.lat,p.lon])])
writeFileSync('places/irk-streets.json',JSON.stringify(streets))
