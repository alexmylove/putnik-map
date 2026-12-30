import {measure,progress,change,archive,meters,validate,point,trackFor} from './walk.mjs?v=5'
import {itinerary,checkExtras,journal,capacity} from './journey.mjs'
import {floatingJournal,noteEditor} from './notebook.mjs?v=6'
import {read,save,subscribe} from './storage.mjs'
import {search,route} from './services.mjs?v=4'
import {coord,nearby,label,articles,isCoord,localObject} from './geography.mjs?v=6'
import {icon} from './icons.mjs'
import * as map from './map.mjs?v=6'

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
let timer,state,track,plan,routeRequest,worker,towns,tab='town',busy=false,articleRequest,lastScan,previousTotal=0
const notebook=floatingJournal()
const edit=noteEditor(async changeNotes=>{
  const next={...state,notes:changeNotes(state.notes||[])}
  if(!await commit(next))return false
  pins()
  if($('log').open&&tab==='notes')entries()
  return true
})
function pins(){map.drawNotes(state.notes||[],note=>edit(note.pos,note.name,note))}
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
    pins()
    showNames()
    for(const [p,n] of [[state.origin||state.path[0],state.from],[state.goal||state.path.at(-1),state.to]]){
      if(n&&isCoord(n))nearby(p).then(()=>{if(state.path===data.path)showNames()})
    }
    towns={current:[],history:[],loading:true}
    previousTotal=state.history.reduce((n,h)=>n+measure(h.path).total,0)
    worker?.terminate()
    worker=new Worker(new URL('./cities.mjs?v=5',import.meta.url),{type:'module'})
    worker.onmessage=({data})=>{
      if(data.settlements){towns.current.push(...data.settlements);towns.history.push(...data.history)}
      if(data.rows){
        if(data.current)towns.current.push(...data.rows)
        else for(const row of data.rows)towns.history.push({...row,leg:data.leg})
      }
      if(data.partial)towns.partial=true
      towns.loading=false
      if($('log').open&&['town','archive'].includes(tab))updatePlaces()
    }
    worker.onerror=()=>{towns.partial=true;towns.loading=false;if($('log').open)entries()}
    const done=position().done
    lastScan=Math.floor(done/20000)
    worker.postMessage({path:state.path,history:state.history.map(h=>h.path),done})
    map.fit()
  }
  tick()
  if(reset&&$('log').open)entries()
}
async function commit(next,reset=false){
  if(busy)return false
  busy=true
  try{
    const saved=await save({notes:state?.notes||[],...next},state?.rev)
    if(reset)leavePlan()
    install(saved,reset)
    return true
  }catch(e){toast(e.message,8000);if(state)speed(state.speed);return false}
  finally{busy=false}
}
async function init(){
  const data=await read()
  if(data)install(checkExtras(validate(data)))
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
  const settings=notebook.saved()
  if(settings.open){openLog(settings.tab||'town');notebook.fold(settings.fold)}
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
  map.clearPick()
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
  map.clearPick()
  map.resetHistory()
  map.stopFollow()
  plan={redirect,move,vias:[],cache:new Map(),field:redirect?'b':'a',a:redirect?{pos:position().pos,name:'Путник'}:null}
  $('dashboard').hidden=true
  $('handle').hidden=true
  $('planner').hidden=false
  $('planTitle').textContent=move?'Перенести путника':redirect?'Новая цель':'Новый маршрут'
  $('end').hidden=move
  $('waypoints').hidden=move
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
  $('vias').replaceChildren()
  plan.vias.forEach((via,i)=>{
    const row=node('div','','via'),button=node('button','','point')
    pointText(button,i+1,via,'Укажите остановку')
    button.classList.toggle('active',plan.field===i)
    button.onclick=()=>{plan.field=i;refreshPlan()}
    row.append(button)
    for(const [offset,text,title] of [[-1,'↑','Выше'],[1,'↓','Ниже'],[0,'×','Удалить']]){
      const action=node('button',text)
      action.title=title
      action.disabled=plan.sending||!plan.vias[i+offset]&&offset!==0
      action.onclick=()=>{
        if(offset){const [item]=plan.vias.splice(i,1);plan.vias.splice(i+offset,0,item)}
        else plan.vias.splice(i,1)
        rebuild()
      }
      row.append(action)
    }
    $('vias').append(row)
  })
  $('addVia').disabled=plan.sending||plan.vias.includes(null)
  $('hint').textContent=plan.message||'Укажите '+(plan.field==='a'?'старт':plan.field==='b'?'цель':'остановку')+' на карте или через поиск.'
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
$('addVia').onclick=()=>{plan.vias.push(null);rebuild()}
$('relocate').onclick=()=>begin(false,true)
$('redirect').onclick=()=>begin(true)
$('cancel').onclick=()=>{leavePlan();map.fit()}
$('fit').onclick=()=>{
  if(!$('back').hidden)map.resetHistory()
  const points=[plan?.a,...(plan?.vias||[]),plan?.b].filter(Boolean).map(p=>p.pos)
  map.fit(plan?.route?.path||(points.length?points:undefined))
}
$('start').onclick=()=>{plan.field='a';refreshPlan()}
$('end').onclick=()=>{plan.field='b';refreshPlan()}
function inspect(pos,name){
  if(!state)return
  if(plan)return pick(pos,name)
  if(innerWidth<=760){$('panel').classList.add('compact');if($('log').open)notebook.fold(true)}
  const box=node('div','','place-info'),heading=node('strong',label(pos,name)||'Ищем объект…')
  box.append(heading,node('small',coord(pos)))
  if(!label(pos,name))nearby(pos).then(value=>heading.textContent=value||'Точка на карте')
  const match=[...towns.history,...towns.current].find(t=>t.feature&&t.town[2]===name&&meters(t.town,pos)<2)
  if(match)box.append(node('small',match.town[4]))
  const actions=node('div','','place-actions')
  for(const [title,run] of [['Заметка',()=>edit(pos,heading.textContent==='Ищем объект…'?coord(pos):heading.textContent)],['Отсюда',()=>{begin(false);pick(pos,name)}],['Сюда',()=>{begin(true);pick(pos,name)}]]){
    const b=node('button',title)
    b.onclick=()=>{map.clearPick();run()}
    actions.append(b)
  }
  const osm=node('a','Открыть в OpenStreetMap ↗')
  const osmId=match?.town[5]?.match(/^osm:([nwr])(\d+)$/)
  osm.href=osmId?'https://www.openstreetmap.org/'+({n:'node',w:'way',r:'relation'})[osmId[1]]+'/'+osmId[2]:'https://www.openstreetmap.org/?mlat='+pos[0]+'&mlon='+pos[1]+'#map=18/'+pos.join('/')
  osm.target='_blank';osm.rel='noopener'
  if(!name||isCoord(name))localObject(pos).then(item=>{
    if(!item||!box.isConnected)return
    heading.textContent=item.name
    if(item.path)map.highlight(item.path)
    if(/^[nwr]\d+$/.test(item.id))osm.href='https://www.openstreetmap.org/'+({n:'node',w:'way',r:'relation'})[item.id[0]]+'/'+item.id.slice(1)
  }).catch(()=>{})
  box.append(actions,osm)
  map.inspect(pos,box)
}
map.onPick(inspect)
async function pick(pos,name){
  if(!plan||plan.sending)return
  routeRequest?.abort()
  const field=plan.field
  const chosen={pos,name:label(pos,name)||coord(pos)}
  if(typeof field==='number')plan.vias[field]=chosen
  else plan[field]=chosen
  if(isCoord(chosen.name))nearby(pos).then(value=>{
    if(value&&plan&&(plan[field]===chosen||plan.vias.includes(chosen))){
      chosen.name=value
      if(!plan.sending)refreshPlan()
    }
  })
  return rebuild()
}
function build(pos,request){
  const selected=plan
  return itinerary([{pos},...plan.vias,plan.b],request.signal,route,(i,n)=>{
    if(n>1&&plan===selected)$('hint').textContent='Строим участок '+i+' из '+n+'…'
  },plan.cache)
}
async function rebuild(){
  routeRequest?.abort()
  plan.route=null
  plan.failed=false
  plan.message=''
  plan.loading=!!(plan.a&&plan.b&&!plan.vias.includes(null))
  if(plan.loading)plan.message='Ищем пеший путь между А и Б…'
  $('summary').textContent=plan.move?'Перенос не добавит километров. '+(state.demo?'Пример будет заменён.':'Путь сохранится в истории.'):''
  plan.field=plan.vias.includes(null)?plan.vias.indexOf(null):plan.a&&!plan.move?'b':'a'
  refreshPlan()
  if(!plan.loading)return
  if(plan.redirect)plan.a.pos=position().pos
  const request=routeRequest=new AbortController()
  const slow=setTimeout(()=>{
    if(!request.signal.aborted&&plan?.loading){
      plan.message='Проверяем запасной сервис. Обе точки сохранены.'
      $('hint').textContent=plan.message
    }
  },5500)
  try{
    const result=await build(plan.a.pos,request)
    if(request.signal.aborted)return
    plan.route=result
    plan.loading=false
    plan.message=distance(result.total)+'  ·  '+duration(result.total*3.6/state.speed)+'  ·  '+state.speed+' км/ч'
    refreshPlan()
    const gap=result.gap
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
  if(plan?.failed)return rebuild()
  if(!plan?.route||plan.sending)return
  const selected=plan
  selected.sending=true
  $('go').disabled=true
  try{
    let result=plan.route
    if(plan.redirect)hold=Date.now()
    if(plan.redirect&&meters(plan.a.pos,position().pos)>2){
      $('hint').textContent='Уточняем положение путника…'
      result=await build(position().pos,routeRequest)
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
    next.stops=result.stops.map((s,i)=>({...s,name:plan.vias[i].name,index:s.index+path.length-result.path.length}))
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
        map.center(item.pos,14)
        inspect(item.pos,item.name)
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
  if(leg.stops?.length)btn.append(node('small','Через '+leg.stops.map(s=>label(s.pos,s.name)||coord(s.pos)).join(' → ')))
  if(!current&&leg.reason&&reason!=='Финиш')btn.append(node('small','Остановка · '+coord(leg.path.at(-1))))
  btn.append(node('span','Показать на карте ↗'))
  btn.onclick=()=>{
    if(plan){toast('Сначала завершите выбор маршрута.');return}
    map.clearPick()
    notebook.fold(true)
    if(current){map.resetHistory();map.fit()}
    else map.showLeg(leg.path,label(a,leg.from)||'Старт',reason==='Финиш'?(label(b,leg.to)||'Цель'):reason,leg.stops)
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
function noteRows(list){
  const add=node('button','＋ Заметка здесь','secondary add-note')
  add.onclick=()=>edit(position().pos,'У путника')
  list.append(add)
  for(const note of state.notes||[]){
    const row=node('div','','entry note-entry'),btn=node('button',note.name)
    btn.append(node('small',when(note.time)+' · '+coord(note.pos)))
    if(note.text)btn.append(node('span',note.text))
    for(const src of note.images){
      const img=new Image()
      img.src=src;img.alt='Фото к заметке'
      btn.append(img)
    }
    btn.onclick=()=>edit(note.pos,note.name,note)
    const view=node('button','На карте ↗','link')
    view.onclick=()=>showPoint(note.pos,note.name)
    row.append(btn,view)
    list.append(row)
  }
  if(!state.notes?.length)list.append(node('p','Нажмите на карту и выберите «Заметка» или оставьте запись у путника.'))
}
function showPoint(pos,name){
  if(plan){toast('Сначала завершите выбор маршрута.');return}
  if(innerWidth<1050)notebook.fold(true)
  map.stopFollow()
  map.center(pos,16)
  inspect(pos,name)
}
function placeRow({town,feature,at,leg}){
  const row=node('div','','entry place-row'),btn=node('button',town[2]),info=node('p','')
  const pos=town.slice(0,2)
  info.hidden=true
  btn.append(node('small',(feature?town[4]:'Населённый пункт · '+town[4])+' · '+(leg===undefined?'':'Ранее · ')+(at?'На отметке '+distance(at):'У старта')+' ↓'))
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
  const view=node('button','↗','mini'),write=node('button','＋','mini')
  view.title='На карте';write.title='Заметка'
  view.onclick=()=>showPoint(pos,town[2])
  write.onclick=()=>edit(pos,town[2])
  row.append(btn,view,write,info)
  return row
}
function updatePlaces(){
  const list=$('entries')
  const rows=journal(towns,position().done)
  const visible=tab==='town'?rows.slice(0,capacity):rows.slice(capacity)
  const extra=rows.length-capacity
  $('archiveTab').textContent=extra>0?'Архив '+extra:'Архив'
  $('notice').textContent=(tab==='town'?'Места рядом с путём · радиус 1 км':'Записи старше последних '+capacity)+(towns.partial?' · Часть данных недоступна':'')
  if(!visible.length){
    list.textContent=towns.loading?'Сверяемся со справочником…':tab==='archive'?'В архиве пока нет мест.':'Здесь появятся места вдоль пройденного пути.'
    return
  }
  if(!list.children.length)list.replaceChildren()
  const keep=new Map(Array.from(list.children,n=>[n.dataset.place,n]))
  for(const [i,item] of visible.entries()){
    const id=[item.town[5],item.leg,item.at].join(':')
    const row=keep.get(id)||placeRow(item)
    row.dataset.place=id
    if(list.children[i]!==row)list.insertBefore(row,list.children[i]||null)
    keep.delete(id)
  }
  keep.forEach(row=>row.remove())
}
function summary(){
  const p=position()
  $('lifetime').textContent='Всего пройдено '+distance(previousTotal+p.done)+(state.demo?' · Пример в Альпах':'')
  $('google').href='https://www.google.com/maps/search/?api=1&query='+p.pos.join(',')
}
setInterval(()=>{
  if(!state||!towns||document.hidden)return
  const done=position().done
  if(Math.floor(done/20000)>lastScan){
    lastScan=Math.floor(done/20000)
    worker.postMessage({done})
  }
  if(!$('log').open)return
  summary()
  if(tab==='town'||tab==='archive')updatePlaces()
},1000)
function entries(){
  articleRequest?.abort()
  const list=$('entries')
  list.replaceChildren()
  $('notice').textContent=''
  for(const key of ['town','leg','notes','archive'])$(key+'Tab').classList.toggle('active',tab===key)
  summary()
  if(tab==='notes')return noteRows(list)
  const p=position()
  if(tab==='leg'){
    if(track.total)list.append(historyRow(state,true,p))
    for(const leg of [...state.history].reverse())list.append(historyRow(leg,false,p))
    if(!list.children.length)list.textContent='Здесь появятся ваши маршруты после старта.'
    return
  }
  updatePlaces()
}
function openLog(view){
  if(!state)return
  if(!$('back').hidden){map.resetHistory();map.fit()}
  tab=view
  entries()
  notebook.show(view)
  $('scrollLog').scrollTop=0
}
$('journal').onclick=()=>openLog('town')
$('history').onclick=$('back').onclick=()=>openLog('leg')
for(const key of ['town','leg','notes','archive'])$(key+'Tab').onclick=()=>openLog(key)
$('close').onclick=()=>$('log').close()
$('log').onclose=()=>{articleRequest?.abort();notebook.store({open:false})}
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
    const data=checkExtras(validate(JSON.parse(await file.text())))
    if(confirm('Заменить текущий путь, журнал и заметки данными из файла?')){
      $('log').close()
      await commit({notes:[],...data},true)
    }
  }catch{alert('Файл пути повреждён или слишком велик. Текущий путь сохранён.')}
}
init().catch(e=>{console.error(e);$('status').textContent='Ошибка загрузки';toast('Не удалось открыть путь. Проверьте доступ к хранилищу браузера и обновите страницу.',30000)})
