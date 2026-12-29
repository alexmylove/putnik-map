import test from 'node:test'
import assert from 'node:assert/strict'
import {archive,change,progress,trackFor,validate} from '../walk.mjs'
import {rank} from '../geography.mjs'

const journey={version:1,path:[[0,0],[0,2]],start:100,time:100,from:'А',to:'Б',offset:0,history:[],speed:200,running:true}
const track=trackFor(journey.path)
test('плавный разгон и торможение с сохранением пройденных метров',()=>{
  let data=journey
  for(let i=1;i<=12;i++)data=change(data,track,100+i*100,{speed:200+i*400})
  assert.equal(validate(data).speed,5000)
  const before=progress(data,track,2300)
  const slow=change(data,track,2300,{speed:5})
  assert.deepEqual(progress(slow,track,2300),before)
  assert.ok(Math.abs(before.done-(2400*1.2+5000)/3.6)<1e-6)
})
test('стоянка без цели, независимая от скорости и времени',()=>{
  const parked=validate({...journey,running:false,path:[[48.8584,2.2945]],to:'',speed:5000})
  const point=trackFor(parked.path)
  assert.deepEqual(progress(parked,point,86400000).pos,parked.path[0])
  assert.deepEqual(archive(parked,point,86400000),[])
})
test('история хранит фактический след, цель и причину остановки',()=>{
  const [leg]=archive(journey,track,3700,'Перенос')
  assert.equal(leg.reason,'Перенос')
  assert.equal(leg.start,100)
  assert.equal(leg.end,3700)
  assert.deepEqual(leg.goal,[0,2])
  assert.ok(Math.abs(trackFor(leg.path).total-200)<1e-5)
  validate({...journey,history:[leg]})
})
test('изменение скорости после финиша не меняет время прибытия',()=>{
  const now=10000000
  const next=change(journey,track,now,{speed:5000})
  assert.deepEqual(archive(next,track,now),archive(journey,track,now))
})
test('приоритет самой объёмной статьи независимо от языка',()=>{
  const pages=['fr','en','ru','de'].map((lang,i)=>({lang,title:lang,length:[4000,2000,3000,5000][i]}))
  assert.deepEqual(rank(pages).map(p=>p.lang),['de','fr','ru','en'])
})
