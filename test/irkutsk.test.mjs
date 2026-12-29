import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {gunzipSync} from 'node:zlib'
import {graph,covered} from '../local.mjs'
import {measure,meters} from '../walk.mjs'
const data=gunzipSync(readFileSync(new URL('../irkutsk.bin.gz',import.meta.url)))
const find=graph(Uint8Array.from(data).buffer)
const a=[52.2871,104.2578],b=[52.2866,104.2714]
test('Глазковский мост в обе стороны без запросов к маршрутизаторам',()=>{
  assert.ok(covered(a,b))
  assert.ok(!covered(a,[59.939,30.3158]))
  for(const [from,to] of [[a,b],[b,a]]){
    const path=find(from,to),{total}=measure(path)
    assert.ok(total>1000&&total<1400)
    assert.ok(meters(path[0],from)<10&&meters(path.at(-1),to)<10)
    assert.ok(path.some(([y,x])=>x>104.263&&x<104.267&&y>52.287&&y<52.288))
  }
})
test('старт с середины маршрута',()=>{
  const mid=find(a,b)[9]
  const next=find(mid,a)
  assert.ok(meters(mid,next[0])<0.1)
})
