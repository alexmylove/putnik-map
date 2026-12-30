import test from 'node:test'
import assert from 'node:assert/strict'
import {compact,along} from '../discover.mjs'
import {itinerary,checkExtras,journal,capacity} from '../journey.mjs'
import {trackFor,archive,progress,measure,validate} from '../walk.mjs'

const path=[[0,0],[0,.02],[0,.04]],track=measure(path)
const state={version:1,history:[],speed:5,offset:0,time:0,from:'A',to:'B',running:true,path}
const spot=(id,at,leg)=>({town:[0,0,'Имя',0,'RU',id],at,leg})

test('сначала новые места, без дублей и будущих точек',()=>{
  const records=journal({history:[spot(1,50,0),spot(2,10,1)],current:[spot(3,20),spot(1,30),spot(4,31)]},30)
  assert.deepEqual(records.map(r=>r.town[5]),[1,3,2])
})
test('при переполнении все старые места остаются в архиве',()=>{
  const rows=journal({history:[],current:Array.from({length:50},(_,i)=>spot(i,i))},49)
  assert.equal(rows.slice(0,capacity).length,30)
  assert.equal(rows.slice(capacity).length,20)
  assert.equal(rows.at(-1).town[5],0)
})
test('граница километра, ближайший контур реки и новые места после возвращения',()=>{
  const items=compact([
    {tags:{name:'Парк',leisure:'park'},id:1,type:'node',lat:.0089,lon:0},
    {tags:{name:'Пик',natural:'peak'},id:2,type:'node',lat:.0091,lon:0},
    {tags:{name:'Река',waterway:'river'},id:3,type:'way',geometry:[{lat:.02,lon:.03},{lat:-.02,lon:.03}]}
  ])
  const hits=along(track,items)
  assert.deepEqual(hits.map(h=>h.town[2]),['Парк','Река'])
  assert.ok(hits[1].at>2300&&hits[1].at<2400)
  assert.equal(journal({current:hits,history:[]},progress(state,track,3600000).done).length,2)
})
test('маршрут из трёх участков, кеш и промежуточная остановка в истории',async()=>{
  const points=[...path,[0,.06]].map((pos,i)=>({pos,name:String(i)}))
  let calls=0
  const get=async(a,b)=>{calls++;return measure([a,b])}
  const {signal}=new AbortController(),cache=new Map()
  const plan=await itinerary(points,signal,get,undefined,cache)
  await itinerary(points,signal,get,undefined,cache)
  assert.equal(calls,3)
  assert.deepEqual(plan.path,points.map(p=>p.pos))
  assert.deepEqual(plan.stops.map(s=>s.index),[1,2])
  const [leg]=archive({...state,path:plan.path,stops:plan.stops},plan,1800000)
  assert.equal(leg.stops.length,1)
  assert.ok(checkExtras(validate({...state,history:[leg]})))
})
test('если один участок не найден, маршрут не перескакивает через него',async()=>{
  await assert.rejects(itinerary(path.map(pos=>({pos})),new AbortController().signal,async (a,b)=>{
    if(b===path.at(-1))throw Error('нет дороги')
    return measure([a,b])
  }),/Участок 2/)
})
test('старый файл пути и копия с текстом и снимками',()=>{
  assert.ok(checkExtras(validate(state)))
  const note={pos:path[0],id:'id',time:100,text:'Первый день',name:'Точка',images:['data:image/jpeg;base64,YQ==']}
  const copy=JSON.parse(JSON.stringify({...state,notes:[note]}))
  assert.equal(checkExtras(validate(copy)).notes.length,1)
  assert.throws(()=>checkExtras({...state,notes:[{...note,images:['https://example.org/1.jpg']}]}))
})
