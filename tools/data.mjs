// Usage: node tools/data.mjs cities500.txt brouter.geojson
import {mkdirSync,readFileSync,writeFileSync} from 'node:fs'
const cells = new Map()
for(const line of readFileSync(process.argv[2],'utf8').split('\n')){
  const [id,name,,aliases,y,x,,type,country,,,,,,pop]=line.split('\t')
  if(!id || ['PPLX','PPLH','PPLQ','PPLW'].includes(type)) continue
  const key=Math.floor(y/10)+'_'+Math.floor(x/10)
  if(!cells.has(key)) cells.set(key,[])
  const ru=aliases.split(',').find(n=>/^[А-ЯЁ][а-яёА-ЯЁ -]+$/.test(n))
  cells.get(key).push([+y,+x,ru||name,+pop,country,+id,name])
}
mkdirSync('places',{recursive:true})
for(const [key,items] of cells) writeFileSync('places/'+key+'.json',JSON.stringify(items))
writeFileSync('places/index.json',JSON.stringify([...cells.keys()]))
const route=JSON.parse(readFileSync(process.argv[3])).features[0].geometry.coordinates
writeFileSync('alps.json',JSON.stringify(route.map(([x,y])=>[y,x])))
