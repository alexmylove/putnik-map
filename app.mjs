import {measure,progress,change,archive,meters,validate,point} from './walk.mjs'
import {read,save,subscribe} from './storage.mjs'
import {search,route,article} from './services.mjs?v=3'
import {icon} from './icons.mjs'
import * as map from './map.mjs'

const $=id=>document.getElementById(id)
const distance=d=>d<1000?Math.floor(d)+' м':(d/1000).toLocaleString('ru',{maximumFractionDigits:2,minimumFractionDigits:2})+' км'
const coord=p=>p.map(n=>n.toFixed(4)).join(', ')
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
const position=()=>progress(state,track,Date.now())
function speed(v){
  $('speed').value=v
  $('rate').textContent=v+' км/ч'
  $('speed').style.setProperty('--pct',(v-1)/14*100+'%')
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
  $('eta').textContent=p.remaining?duration(p.remaining*3.6/state.speed):'Финиш'
  $('progress').value=p.done/track.total
  const next=p.remaining?moving?'В пути':'На паузе':'На месте'
  if(mode!==next){
    if(mode==='В пути'&&!p.remaining)toast('Путник дошёл до цели • '+state.to)
    mode=next
    $('status').textContent=next+(state.demo&&matchMedia('(max-width:760px)').matches?' · Пример':'')
    $('status').classList.toggle('still',!moving)
    $('pause').disabled=!p.remaining
    $('pause').innerHTML=moving?icon('pause')+'Пауза':p.remaining?icon('play')+'Дальше':'Финиш'
    $('redirect').innerHTML=icon('flag')+(p.remaining?'Сменить цель':'Идти дальше')
  }
}
function install(data,reset=true){
  state=data
  speed(data.speed)
  if(reset){
    track=measure(state.path)
    mode=null
    $('sample').hidden=!state.demo
    for(const k of ['from','to'])$(k).textContent=$(k).title=state[k]
    map.render(state,track)
    towns=null
    worker?.terminate()
    worker=new Worker(new URL('./cities.mjs',import.meta.url),{type:'module'})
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
setInterval(()=>{if(!document.hidden)tick()},500)
$('sample').onclick=()=>toast('Это пример пути в Альпах. «Новый маршрут» позволит выбрать свои точки.')
$('handle').onclick=()=>{if(!plan){$('panel').classList.toggle('compact');map.fit()}}
$('speed').oninput=e=>speed(+e.target.value)
function setSpeed(v){
  if(state)commit(change(state,track,Date.now(),{speed:v}))
}
$('speed').onchange=e=>setSpeed(+e.target.value)
document.querySelectorAll('[data-speed]').forEach(b=>b.onclick=()=>setSpeed(+b.dataset.speed))
$('pause').onclick=()=>commit(change(state,track,Date.now(),{running:!state.running}))

function leavePlan(){
  routeRequest?.abort()
  plan=null
  $('dashboard').hidden=false
  $('handle').hidden=false
  $('planner').hidden=true
  $('results').hidden=true
  map.preview(null)
}
function begin(redirect){
  if(!state)return
  map.stopFollow()
  plan={redirect,field:redirect?'b':'a',a:redirect?{pos:position().pos,name:'Путник'}:null}
  $('dashboard').hidden=true
  $('handle').hidden=true
  $('planner').hidden=false
  $('planTitle').textContent=redirect?'Новая цель':'Новый маршрут'
  $('start').disabled=redirect
  $('summary').textContent=redirect?'Пройденная часть пути сохранится.':state.demo?'Свой маршрут заменит пример.':'Текущий путь останется в журнале.'
  refreshPlan()
}
function refreshPlan(){
  $('start').textContent='А  ·  '+(plan.a?.name||'Откуда')
  $('end').textContent='Б  ·  '+(plan.b?.name||'Куда')
  $('start').classList.toggle('active',plan.field==='a')
  $('end').classList.toggle('active',plan.field==='b')
  $('hint').textContent=plan.message||'Укажите '+(plan.field==='a'?'старт':'цель')+' на карте или через поиск.'
  $('go').disabled=plan.sending||(!plan.route&&!plan.failed)
  $('go').innerHTML=plan.loading?'Строим маршрут…':plan.failed?'Построить заново':plan.sending?'Уточняем путь…':'Отправиться в путь '+icon('arrow')
  map.preview(plan)
}
$('new').onclick=()=>begin(false)
$('redirect').onclick=()=>begin(true)
$('cancel').onclick=()=>{leavePlan();map.fit()}
$('fit').onclick=()=>{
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
  plan[plan.field]={pos,name:name||coord(pos)}
  plan.route=null
  plan.failed=false
  plan.message=''
  plan.loading=!!(plan.a&&plan.b)
  if(plan.loading)plan.message='Ищем пеший путь между А и Б…'
  $('summary').textContent=''
  plan.field=plan.a?'b':'a'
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
  if(plan?.failed)return pick(plan[plan.field].pos,plan[plan.field].name)
  if(!plan?.route||plan.sending)return
  const selected=plan
  selected.sending=true
  $('go').disabled=true
  try{
    let result=plan.route
    if(plan.redirect&&meters(plan.a.pos,position().pos)>2){
      $('hint').textContent='Уточняем положение путника…'
      result=await route(position().pos,plan.b.pos,routeRequest.signal)
    }
    if(selected!==plan)return
    const now=Date.now(),p=progress(state,track,now)
    if(plan.redirect&&meters(result.path[0],p.pos)>15)throw Error('Путник уже дальше. Поставьте на паузу и выберите цель снова.')
    const history=state.demo&&!plan.redirect?[]:archive(state,track,now)
    const from=plan.redirect?(p.remaining?'На пути':state.to):plan.a.name
    // Bridge only sub-street routing snap errors at the point of diversion.
    const path=plan.redirect&&meters(p.pos,result.path[0])>0.01?[p.pos,...result.path]:result.path
    const next={version:1,history,from,to:plan.b.name,speed:state.speed,path,running:true,time:now,offset:0}
    if(await commit(next,true))toast('В путь! Прогресс сохраняется автоматически.')
  }catch(e){if(plan===selected)$('hint').textContent=e.message}
  finally{if(plan===selected){plan.sending=false;$('go').disabled=false}}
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
    const legs=[...state.history,{...state,path:[...track.path.slice(0,p.low+1),p.pos]}].reverse()
    legs.forEach((leg,i)=>{
      const row=node('div','','entry'),btn=node('button',leg.from+' → '+leg.to)
      btn.append(node('small',(i?new Date(leg.end).toLocaleDateString('ru'):mode)+' · '+distance(i?measure(leg.path).total:p.done)+' · На карте ↗'))
      btn.onclick=()=>{$('log').close();map.fit(leg.path)}
      row.append(btn)
      list.append(row)
    })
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
      if(info.textContent&&info.textContent!=='Ищем справку…'){info.hidden=!info.hidden;return}
      info.hidden=false
      info.textContent='Ищем справку…'
      const request=articleRequest=new AbortController()
      const page=await article(town,request.signal).catch(()=>null)
      const link=node('a',page?'Википедия ↗':'Искать в Википедии ↗')
      info.textContent=(page?.extract||'Автоматическая справка недоступна.')+' '
      link.href=page?.fullurl||'https://ru.wikipedia.org/wiki/Special:Search?search='+encodeURIComponent(town[2])
      link.target='_blank'
      link.rel='noopener'
      info.append(link)
    }
    row.append(btn,info)
    list.append(row)
  }
  if(!unique.size)list.textContent='Здесь появятся города и посёлки рядом с пройденным путём.'
}
$('journal').onclick=()=>{if(state){entries();$('log').showModal()}}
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
