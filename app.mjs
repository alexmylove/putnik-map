import {measure,progress,change,archive,meters,validate,point,trackFor} from './walk.mjs?v=4'
import {read,save,subscribe} from './storage.mjs'
import {search,route} from './services.mjs?v=4'
import {coord,nearby,label,articles,isCoord} from './geography.mjs'
import {icon} from './icons.mjs'
import * as map from './map.mjs?v=4'

const $=id=>document.getElementById(id)
const distance=d=>d<1000?Math.floor(d)+' м':(d/1000).toLocaleString('ru',{maximumFractionDigits:2,minimumFractionDigits:2})+' км'
function duration(sec){
  const n=Math.ceil(sec)
  return n>=86400?Math.floor(n/86400)+' д '+Math.floor(n%86400/3600)+' ч':n>=3600?Math.floor(n/3600)+' ч '+Math.floor(n%3600/60)+' м':n>=60?Math.floor(n/60)+' мин':n+' с'
}
function node(tag,text,cls){
  const n=document.createElement(tag)
  n.textContent=text
  if(cls)n.className=cls
  return n
}
let timer,state,track,plan,routeRequest,worker,towns,tab='town',busy=false,articleRequest
function toast(text,ms=4500){
  clearTimeout(timer)
  $('toast').textContent=text
  $('toast').hidden=false
  timer=setTimeout(()=>$('toast').hidden=true,ms)
}
let previewSpeed,hold,fast=false
const position=()=>progress(previewSpeed||state,track,hold??Date.now())
function setRange(on){
  fast=on
  $('speed').max=$('rate').max=on?5000:200
  $('turbo').setAttribute('aria-pressed',String(on))
  const steps=on?[5,200,1000,2500,5000]:[5,15,50,100,200]
  document.querySelectorAll('[data-speed]').forEach((b,i)=>b.textContent=b.dataset.speed=steps[i])
}
function speed(v){
  if(v>200&&!fast)setRange(true)
  $('speed').value=v
  $('rate').value=v
  $('speed').style.setProperty('--pct',(v-1)/($('speed').max-1)*100+'%')
  document.querySelectorAll('[data-speed]').forEach(b=>b.classList.toggle('active',+b.dataset.speed===v))
}
let mode
matchMedia('(max-width:760px)').addEventListener('change',()=>{mode=null;tick()})
function tick(){
  if(!state)return
  const p=position()
  const moving=state.running&&p.remaining>0
  map.update(p,moving)
  $('distance').textContent=distance(p.done)
  $('left').textContent=distance(p.remaining)
  $('eta').textContent=p.remaining?duration(p.remaining*3.6/(previewSpeed||state).speed):'Финиш'
  $('progress').value=track.total?p.done/track.total:0
  const next=!track.total?'На старте':p.remaining?moving?'В пути':'На паузе':'На месте'
  if(mode!==next){
    if(mode==='В пути'&&!p.remaining)toast('Путник дошёл до цели • '+state.to)
    mode=next
    $('status').textContent=next+(state.demo&&matchMedia('(max-width:760px)').matches?' · Пример':'')
    $('status').classList.toggle('still',!moving)
    $('pause').disabled=!p.remaining
    $('pause').innerHTML=moving?icon('pause')+'Пауза':p.remaining?icon('play')+'Дальше':'Финиш'
    $('redirect').innerHTML=icon('flag')+(!track.total?'Выбрать цель':p.remaining?'Сменить цель':'Идти дальше')
  }
}
function showNames(){
  const a=state.origin||state.path[0],b=state.goal||state.path.at(-1)
  const start=label(a,state.from)||'Старт',end=label(b,state.to)||'Цель'
  $('from').title=start
  $('to').title=end
  $('from').textContent=track.total?start.split(', ')[0]:start
  $('to').textContent=end.split(', ')[0]
  $('destination').textContent=track.total?end+' · '+coord(b):coord(a)
  $('destination').onclick=()=>{map.resetHistory();map.stopFollow();map.center(b,16)}
  map.rename(start.split(', ')[0],end.split(', ')[0])
}
function install(data,reset=true){
  state=data
  previewSpeed=null
  hold=null
  speed(data.speed)
  if(reset){
    track=trackFor(state.path)
    $('dashboard').classList.toggle('parked',!track.total)
    mode=null
    $('sample').hidden=!state.demo
    map.render(state,track)
    showNames()
    for(const [p,n] of [[state.origin||state.path[0],state.from],[state.goal||state.path.at(-1),state.to]]){
      if(n&&isCoord(n))nearby(p).then(()=>{if(state.path===data.path)showNames()})
    }
    towns=null
    worker?.terminate()
    worker=new Worker(new URL('./cities.mjs?v=4',import.meta.url),{type:'module'})
    worker.onmessage=e=>{towns=e.data;if($('log').open&&tab==='town')entries()}
    worker.onerror=()=>{towns={error:true};if($('log').open)entries()}
    worker.postMessage({path:state.path,history:state.history.map(h=>h.path)})
    map.fit()
  }
  tick()
}
async function commit(next,reset=false){
  if(busy)return false
  busy=true
  try{
    const saved=await save(next,state?.rev)
    if(reset)leavePlan()
    install(saved,reset)
    return true
  }catch(e){toast(e.message,8000);if(state)speed(state.speed);return false}
  finally{busy=false}
}
async function init(){
  const data=await read()
  if(data)install(validate(data))
  else{
    const path=await (await fetch('alps.json')).json()
    const sample={version:1,demo:true,from:'Интерлакен',to:'Бриенц',speed:5,path,history:[],running:true,time:Date.now(),offset:measure(path).total*.38}
    install(await save(sample,undefined))
  }
  if(location.hash.startsWith('#route=')){
    const points=location.hash.slice(7).split(';').map(s=>s.split(',').map(Number))
    if(points.length===2&&points.every(p=>point(p)&&Math.abs(p[0])<85)){
      history.replaceState(null,'',location.pathname+location.search)
      begin(false)
      await pick(points[0])
      pick(points[1])
      map.fit(points)
      return
    }
  }
  welcome()
}
function welcome(){
  try{
    const last=JSON.parse(localStorage.getItem('putnik-last'))
    if(last?.rev===state.rev){
      const diff=position().done-last.done
      if(diff>=50)toast('За время отсутствия пройдено '+distance(diff)+(position().remaining?'':' • Цель достигнута'),6500)
    }
  }catch{}
}
function remember(){
  if(!state)return
  try{localStorage.setItem('putnik-last',JSON.stringify({rev:state.rev,done:position().done}))}catch{}
}
async function sync(){
  const data=await read()
  if(data&&data.rev!==state?.rev){leavePlan();$('log').close();install(data);toast('Путь обновлён в другой вкладке')}
}
subscribe(sync)
window.addEventListener('pagehide',remember)
document.addEventListener('visibilitychange',()=>{
  if(document.hidden)remember()
  else if(state){tick();welcome();sync()}
})
let lastTick=0
function animate(now){
  if(state&&now-lastTick>=((previewSpeed||state).speed>40&&state.running&&mode==='В пути'?15:200)){
    lastTick=now
    tick()
  }
  requestAnimationFrame(animate)
}
requestAnimationFrame(animate)
$('sample').onclick=()=>toast('Это пример пути в Альпах. «Новый маршрут» позволит выбрать свои точки.')
$('handle').onclick=()=>{if(!plan){$('panel').classList.toggle('compact');map.fit()}}
$('speed').oninput=e=>{
  if(!state)return
  const v=+e.target.value
  previewSpeed=change(previewSpeed||state,track,Date.now(),{speed:v})
  speed(v)
  tick()
}
function setSpeed(v){
  if(!state)return
  v=Math.max(1,Math.min(+$('speed').max,Math.round(v||state.speed)))
  const next=change(previewSpeed||state,track,Date.now(),{speed:v})
  previewSpeed=null
  speed(v)
  commit(next)
}
$('rate').onchange=e=>setSpeed(+e.target.value)
$('rate').onkeydown=e=>{if(e.key==='Enter')e.target.blur()}
$('turbo').onclick=()=>{
  setRange(!fast)
  if(!fast&&state.speed>200)setSpeed(200)
  else speed(state.speed)
}
$('speed').onchange=e=>setSpeed(+e.target.value)
document.querySelectorAll('[data-speed]').forEach(b=>b.onclick=()=>setSpeed(+b.dataset.speed))
$('pause').onclick=()=>commit(change(state,track,Date.now(),{running:!state.running}))

function leavePlan(){
  routeRequest?.abort()
  hold=null
  plan=null
  $('dashboard').hidden=false
  $('handle').hidden=false
  $('planner').hidden=true
  $('results').hidden=true
  map.preview(null)
}
function begin(redirect,move=false){
  if(!state)return
  map.resetHistory()
  map.stopFollow()
  plan={redirect,move,field:redirect?'b':'a',a:redirect?{pos:position().pos,name:'Путник'}:null}
  $('dashboard').hidden=true
  $('handle').hidden=true
  $('planner').hidden=false
  $('planTitle').textContent=move?'Перенести путника':redirect?'Новая цель':'Новый маршрут'
  $('end').hidden=move
  $('start').disabled=redirect
  $('summary').textContent=move?'Выберите точку на карте или через поиск. Путник останется там до выбора цели.':redirect?'Пройденная часть пути сохранится.':state.demo?'Свой маршрут заменит пример.':'Текущий путь останется в журнале.'
  refreshPlan()
}
function pointText(btn,key,p,empty){
  btn.replaceChildren(node('span',key+' · '+(p?(label(p.pos,p.name)||'Точка на карте'):empty)))
  if(p)btn.append(node('small',coord(p.pos)))
}
function refreshPlan(){
  pointText($('start'),'А',plan.a,'Откуда')
  pointText($('end'),'Б',plan.b,'Куда')
  $('start').classList.toggle('active',plan.field==='a')
  $('end').classList.toggle('active',plan.field==='b')
  $('hint').textContent=plan.message||'Укажите '+(plan.field==='a'?'старт':'цель')+' на карте или через поиск.'
  $('go').disabled=plan.sending||(!plan.route&&!plan.failed)
  $('go').innerHTML=plan.loading?'Строим маршрут…':plan.failed?'Построить заново':plan.sending?'Уточняем путь…':'Отправиться в путь '+icon('arrow')
  if(plan.move){
    $('go').disabled=!plan.a||plan.sending
    $('go').textContent='Перенести сюда'
    $('hint').textContent=plan.a?'Можно выбрать другую точку.':'Выберите новое положение.'
  }
  map.preview(plan)
}
$('new').onclick=()=>begin(false)
$('relocate').onclick=()=>begin(false,true)
$('redirect').onclick=()=>begin(true)
$('cancel').onclick=()=>{leavePlan();map.fit()}
$('fit').onclick=()=>{
  if(!$('back').hidden)map.resetHistory()
  const points=[plan?.a?.pos,plan?.b?.pos].filter(Boolean)
  map.fit(plan?.route?.path||(points.length?points:undefined))
}
$('start').onclick=()=>{plan.field='a';refreshPlan()}
$('end').onclick=()=>{plan.field='b';refreshPlan()}
map.onPick(p=>{
  if(!state)return
  if(!plan)begin(!state.demo)
  pick(p)
})
async function pick(pos,name){
  if(!plan||plan.sending)return
  routeRequest?.abort()
  const field=plan.field
  const chosen=plan[field]={pos,name:label(pos,name)||coord(pos)}
  if(isCoord(chosen.name))nearby(pos).then(value=>{
    if(value&&plan?.[field]===chosen){
      chosen.name=value
      if(!plan.sending)refreshPlan()
    }
  })
  plan.route=null
  plan.failed=false
  plan.message=''
  plan.loading=!!(plan.a&&plan.b)
  if(plan.loading)plan.message='Ищем пеший путь между А и Б…'
  $('summary').textContent=plan.move?'Перенос не добавит километров. '+(state.demo?'Пример будет заменён.':'Путь сохранится в истории.'):''
  plan.field=plan.a&&!plan.move?'b':'a'
  refreshPlan()
  if(!plan.a||!plan.b)return
  if(plan.redirect)plan.a.pos=position().pos
  const request=routeRequest=new AbortController()
  const slow=setTimeout(()=>{
    if(!request.signal.aborted&&plan?.loading){
      plan.message='Проверяем запасной сервис. Обе точки сохранены.'
      $('hint').textContent=plan.message
    }
  },5500)
  try{
    const result=await route(plan.a.pos,plan.b.pos,request.signal)
    if(request.signal.aborted)return
    plan.route=result
    plan.loading=false
    plan.message=distance(result.total)+'  ·  '+duration(result.total*3.6/state.speed)+'  ·  '+state.speed+' км/ч'
    refreshPlan()
    const gap=Math.max(meters(plan.a.pos,result.path[0]),meters(plan.b.pos,result.path.at(-1)))
    $('summary').textContent=gap>20?'Точки привязаны к дороге. Смещение до '+Math.ceil(gap)+' м.':'Пешком · '+result.provider
    map.fit(result.path)
  }catch(e){
    if(!request.signal.aborted){
      plan.loading=false
      plan.failed=true
      plan.message=e.message
      refreshPlan()
    }
  }finally{clearTimeout(slow)}
}
$('go').onclick=async()=>{
  if(plan?.move&&plan.a&&!plan.sending){
    const now=Date.now(),a=plan.a
    const history=state.demo?[]:archive(state,track,now,'Перенос')
    if(await commit({version:1,path:[a.pos],from:a.name,to:'',speed:state.speed,time:now,running:false,offset:0,history},true))toast('Путник на новом старте. Выберите цель, чтобы начать путь.')
    return
  }
  if(plan?.failed)return pick(plan[plan.field].pos,plan[plan.field].name)
  if(!plan?.route||plan.sending)return
  const selected=plan
  selected.sending=true
  $('go').disabled=true
  try{
    let result=plan.route
    if(plan.redirect)hold=Date.now()
    if(plan.redirect&&meters(plan.a.pos,position().pos)>2){
      $('hint').textContent='Уточняем положение путника…'
      result=await route(position().pos,plan.b.pos,routeRequest.signal)
    }
    if(selected!==plan)return
    const now=hold??Date.now(),p=progress(state,track,now)
    if(plan.redirect&&track.total&&meters(result.path[0],p.pos)>15)throw Error('Нет дороги рядом с путником. Попробуйте выбрать другой маршрут.')
    const history=state.demo&&!plan.redirect?[]:archive(state,track,now,plan.redirect?'Смена цели':'Новый маршрут')
    const from=plan.redirect?(!track.total?state.from:p.remaining?coord(p.pos):state.to):plan.a.name
    // Bridge only sub-street routing snap errors at the point of diversion.
    const path=plan.redirect&&track.total&&meters(p.pos,result.path[0])>0.01?[p.pos,...result.path]:result.path
    const start=Date.now()
    const origin=plan.redirect?p.pos:plan.a.pos
    const next={version:1,history,from:label(origin,from)||from,to:plan.b.name,goal:plan.b.pos,origin,speed:state.speed,path,running:true,time:start,start,offset:0}
    if(await commit(next,true))toast('В путь! Прогресс сохраняется автоматически.')
  }catch(e){if(plan===selected)$('hint').textContent=e.message}
  finally{hold=null;if(plan===selected){plan.sending=false;$('go').disabled=false}}
}
let searchRequest
$('searchBox').onsubmit=async e=>{
  e.preventDefault()
  const q=$('query').value.trim()
  if(!q)return
  searchRequest?.abort()
  const request=searchRequest=new AbortController()
  const list=$('results')
  list.hidden=false
  list.textContent='Ищем…'
  try{
    const items=await search(q,request.signal)
    if(request.signal.aborted)return
    list.textContent=items.length?'':'Ничего не найдено'
    for(const item of items){
      const btn=node('button',item.name)
      btn.type='button'
      btn.append(node('small',item.info))
      btn.onclick=()=>{
        list.hidden=true
        $('query').value=''
        if(!plan)begin(!state.demo)
        pick(item.pos,item.name)
        map.center(item.pos,14)
      }
      list.append(btn)
    }
  }catch{if(!request.signal.aborted)list.textContent='Поиск недоступен. Выберите точку на карте.'}
}
$('query').oninput=()=>{searchRequest?.abort();$('results').hidden=true}
document.addEventListener('pointerdown',e=>{if(!$('searchBox').contains(e.target))$('results').hidden=true})
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!$('log').open){
  if(!$('results').hidden)$('results').hidden=true
  else if(plan)$('cancel').click()
}})

const when=t=>new Date(t).toLocaleString('ru',{day:'numeric',month:'short',year:'numeric',hour:'2-digit',minute:'2-digit'})
function historyRow(leg,current,p){
  const row=node('div','','entry route-entry'),btn=node('button','')
  const a=leg.origin||leg.path[0],b=leg.goal||leg.path.at(-1)
  const reason=current?mode:leg.reason||(leg.to==='Смена цели'?leg.to:'Финиш')
  const length=current?p.done:measure(leg.path).total
  const name=node('strong','')
  const title=()=>name.textContent=(label(a,leg.from)||'Старт')+' → '+(label(b,leg.to)||'Цель')
  title()
  btn.append(node('small',reason+' · '+distance(length)),name)
  if(leg.start)btn.append(node('small','Старт · '+when(leg.start)))
  if(!current)btn.append(node('small','Остановка · '+when(leg.end)))
  else if(!p.remaining)btn.append(node('small','Финиш · '+when(state.time+(track.total-state.offset)*3600/state.speed)))
  btn.append(node('small',coord(a)+' → '+coord(b)))
  if(!current&&leg.reason&&reason!=='Финиш')btn.append(node('small','Остановка · '+coord(leg.path.at(-1))))
  btn.append(node('span','Показать на карте ↗'))
  btn.onclick=()=>{
    $('log').close()
    if(current){map.resetHistory();map.fit()}
    else map.showLeg(leg.path,label(a,leg.from)||'Старт',reason==='Финиш'?(label(b,leg.to)||'Цель'):reason)
  }
  row.append(btn)
  return row
}
function wikiInfo(info,pages,town){
  info.replaceChildren()
  const link=node('a','Искать в Википедии ↗')
  link.target='_blank'
  link.rel='noopener'
  if(!pages.length){
    link.href='https://ru.wikipedia.org/wiki/Special:Search?search='+encodeURIComponent(town[2])
    info.append('Справку найти не удалось. ',link)
    return
  }
  const select=node('select','')
  select.setAttribute('aria-label','Язык и объём статьи')
  const extract=node('span','')
  pages.forEach(page=>select.append(node('option',page.language+' · '+(page.size/1000).toLocaleString('ru',{maximumFractionDigits:1})+' кБ')))
  function show(){
    const page=pages[select.selectedIndex]
    link.textContent=page.title+' — Википедия ↗'
    link.href=page.url
    extract.textContent=page.extract||''
    extract.lang=page.lang
    extract.dir='auto'
  }
  select.onchange=show
  show()
  info.append(select,extract,link)
}
function entries(){
  articleRequest?.abort()
  const list=$('entries')
  list.replaceChildren()
  $('townTab').classList.toggle('active',tab==='town')
  $('legTab').classList.toggle('active',tab==='leg')
  const p=position()
  const total=state.history.reduce((n,h)=>n+measure(h.path).total,p.done)
  $('lifetime').textContent='Всего пройдено '+distance(total)+(state.demo?' · Пример в Альпах':'')
  $('google').href='https://www.google.com/maps/search/?api=1&query='+p.pos.join(',')
  if(tab==='leg'){
    if(track.total)list.append(historyRow(state,true,p))
    for(const leg of [...state.history].reverse())list.append(historyRow(leg,false,p))
    if(!list.children.length)list.textContent='Здесь появятся ваши маршруты после старта.'
    return
  }
  if(!towns||towns.error){list.textContent=towns?'Справочник недоступен':'Сверяемся со справочником…';return}
  const unique=new Set()
  for(const {town} of [...towns.history,...towns.current.filter(t=>t.at<=p.done)]){
    if(unique.has(town[5]))continue
    unique.add(town[5])
    const row=node('div','','entry'),btn=node('button',town[2]+' · '+town[4]),info=node('p','')
    info.hidden=true
    btn.append(node('small','О месте ↓'))
    btn.onclick=async()=>{
      if(info.children.length){info.hidden=!info.hidden;return}
      articleRequest?.abort()
      info.hidden=false
      info.textContent='Ищем справку…'
      const request=articleRequest=new AbortController()
      const pages=await articles(town,request.signal).catch(()=>[])
      if(request.signal.aborted){info.hidden=true;return}
      wikiInfo(info,pages,town)
    }
    row.append(btn,info)
    list.append(row)
  }
  if(!unique.size)list.textContent='Здесь появятся города и посёлки рядом с пройденным путём.'
}
function openLog(view){
  if(!state)return
  if(!$('back').hidden){map.resetHistory();map.fit()}
  tab=view
  entries()
  $('log').showModal()
  $('log').scrollTop=0
}
$('journal').onclick=()=>openLog('town')
$('history').onclick=$('back').onclick=()=>openLog('leg')
$('townTab').onclick=()=>{tab='town';entries()}
$('legTab').onclick=()=>{tab='leg';entries()}
$('close').onclick=()=>$('log').close()
$('log').onclose=()=>articleRequest?.abort()
$('export').onclick=()=>{
  const link=document.createElement('a')
  link.download='putnik-'+new Date().toISOString().slice(0,10)+'.json'
  link.href=URL.createObjectURL(new Blob([JSON.stringify(state)],{type:'application/json'}))
  link.click()
  setTimeout(()=>URL.revokeObjectURL(link.href),30000)
}
$('import').onclick=()=>$('file').click()
$('file').onchange=async e=>{
  const file=e.target.files[0]
  e.target.value=''
  if(!file)return
  try{
    if(file.size>50000000)throw Error()
    const data=validate(JSON.parse(await file.text()))
    if(confirm('Заменить текущий путь и журнал данными из файла?')){
      $('log').close()
      await commit(data,true)
    }
  }catch{alert('Файл пути повреждён или слишком велик. Текущий путь сохранён.')}
}
init().catch(e=>{console.error(e);$('status').textContent='Ошибка загрузки';toast('Не удалось открыть путь. Проверьте доступ к хранилищу браузера и обновите страницу.',30000)})
