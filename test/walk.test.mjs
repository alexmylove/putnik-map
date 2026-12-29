import test from 'node:test'
import assert from 'node:assert/strict'
import {measure,progress,change,archive,meters,validate} from '../walk.mjs'
const path=[[0,0],[0,1],[1,1]]
const start={version:1,path,from:'А',to:'Б',offset:0,time:0,speed:5,running:true,history:[]}
const hour=3600000,track=measure(path)
test('24 часа с закрытым браузером, включая поворот',()=>{
  const p=progress(JSON.parse(JSON.stringify(start)),track,24*hour)
  assert.equal(p.done,120000)
  assert.equal(p.pos[1],1)
  assert.ok(p.pos[0]>0)
})
test('смена скорости не меняет пройденный путь',()=>{
  const fast=change(start,track,2*hour,{speed:15})
  assert.equal(progress(fast,track,3*hour).done,25000)
})
test('пауза и возобновление после суток',()=>{
  const stopped=change(start,track,hour,{running:false})
  assert.equal(progress(stopped,track,25*hour).done,5000)
  const active=change(stopped,track,25*hour,{running:true})
  assert.equal(progress(active,track,26*hour).done,10000)
})
test('на финише нет лишнего расстояния, время прибытия точно',()=>{
  const p=progress(start,track,80*hour)
  assert.equal(p.remaining,0)
  assert.deepEqual(p.pos,path.at(-1))
  assert.equal(archive(start,track,80*hour)[0].end,track.total*3600/5)
})
test('смена цели сохраняет только пройденный отрезок',()=>{
  const [leg]=archive(start,track,24*hour)
  assert.equal(leg.path.length,3)
  assert.ok(Math.abs(measure(leg.path).total-120000)<0.001)
  assert.deepEqual(leg.path.at(-1),progress(start,track,24*hour).pos)
  assert.deepEqual(archive(start,track,0),[])
})
test('повторяющиеся координаты и обратная коррекция часов',()=>{
  const t=measure([path[0],...path,path.at(-1)])
  assert.equal(progress(start,t,-hour).done,0)
  assert.equal(meters(progress(start,t,100*hour).pos,path.at(-1)),0)
})
test('проверка резервной копии',()=>{
  assert.equal(validate(start),start)
  for(const patch of [{path:[]},{path:[[0,181],[3,4]]},{speed:-3},{speed:5001},{history:[{path}]},{offset:NaN}]){
    assert.throws(()=>validate({...start,...patch}))
  }
})
