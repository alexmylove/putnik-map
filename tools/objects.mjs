import {readFileSync,writeFileSync} from 'node:fs'
import {compact} from '../discover.mjs'
for(const name of ['irk','alps']){
  const data=JSON.parse(readFileSync('checks/'+name+'-geo.json'))
  const result=compact(data.elements)
  console.log(name,result.length)
  writeFileSync('places/'+name+'-geo.json',JSON.stringify(result))
}
