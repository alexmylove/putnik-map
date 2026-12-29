import {icon} from './icons.mjs'
const el=id=>document.getElementById(id)
const map=L.map('map',{zoomControl:false,zoomSnap:.25,worldCopyJump:true,minZoom:2,maxZoom:19})
map.attributionControl.setPrefix(false)
L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{attribution:'© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> · <a href="https://brouter.de/">BRouter</a> · <a href="https://routing.openstreetmap.de/">OSRM</a>',maxZoom:19}).addTo(map)
const history=L.layerGroup().addTo(map),active=L.layerGroup().addTo(map),draft=L.layerGroup().addTo(map),selected=L.layerGroup().addTo(map)
const orange='#f36b29',green='#18463b'
const xy=p=>L.latLng(p)
function marker(pos,html,size,anchor,layer,title,z=0){
  return L.marker(pos,{title,alt:title,icon:L.divIcon({html,className:'',iconSize:size,iconAnchor:anchor}),zIndexOffset:z}).addTo(layer)
}
function pin(pos,title,first,layer){
  const node=document.createElement('span')
  node.textContent=title
  const p=marker(pos,'<div class="pin '+(first?'origin':'')+'" style="width:34px;height:34px">'+(first?'<b>А</b>':icon('flag'))+'</div>',[34,34],[17,38],layer,title,200)
  if(title)p.bindTooltip(node,{permanent:true,className:'place',direction:first?'bottom':'top',offset:[0,first?5:-43],opacity:1})
  return p
}
function line(path,layer,color,weight=5,options={}){
  return L.polyline(path,{weight,color,interactive:false,smoothFactor:.4,...options}).addTo(layer)
}
let walker,doneLine,tip,oldIndex=-1,follow=false,previous,stored=[],future=[],startPin,endPin
function dot(pos,layer){
  return marker(pos,'<div class="walker"></div>',[24,24],[12,12],layer,'Путник',1000)
}
export function rename(from,to){
  for(const [p,text] of [[startPin,from],[endPin,to]]){
    if(!p)continue
    const node=document.createElement('span')
    node.textContent=text
    p.setTooltipContent(node)
  }
}
export function resetHistory(){
  selected.clearLayers()
  el('back').hidden=true
  if(!map.hasLayer(active))active.addTo(map)
  if(!map.hasLayer(history))history.addTo(map)
}
export function showLeg(path,from,to){
  resetHistory()
  active.remove()
  history.remove()
  line(path,selected,'white',10)
  line(path,selected,orange,6)
  pin(path[0],from,true,selected)
  pin(path.at(-1),to,false,selected)
  el('back').hidden=false
  fit(path)
}
const small=()=>matchMedia('(max-width:760px)').matches
function padding(){
  const panel=el('panel').getBoundingClientRect()
  if(!el('back').hidden)return {paddingTopLeft:[70,120],paddingBottomRight:[100,120]}
  return small()?{paddingTopLeft:[62,145],paddingBottomRight:[96,Math.min(panel.height+69,innerHeight-200)]}:
    {paddingTopLeft:[panel.right+62,125],paddingBottomRight:[100,100]}
}
function offset(){
  const {paddingTopLeft:a,paddingBottomRight:b}=padding()
  return L.point((b[0]-a[0])/2,(b[1]-a[1])/2)
}
export function center(p,z=map.getZoom()){
  map.setView(map.unproject(map.project(xy(p),z).add(offset()),z),z,{animate:false})
}
export function stopFollow(){
  follow=false
  el('follow').setAttribute('aria-pressed','false')
}
export function fit(path=stored){
  stopFollow()
  if(!path?.length)return
  if(path.length===1)return center(path[0],14)
  map.fitBounds(L.latLngBounds(path),{...padding(),maxZoom:17,animate:false})
}
export function render(state,track){
  resetHistory()
  history.clearLayers()
  active.clearLayers()
  for(const leg of state.history)line(leg.path,history,orange,4,{opacity:.78})
  stored=track.path
  future=[]
  startPin=endPin=null
  if(track.total){
    future=[line(stored,active,'#fffcf2',9),line(stored,active,green,5,{dashArray:'8 10'})]
    startPin=pin(stored[0],state.from,true,active)
    endPin=pin(stored.at(-1),state.to,false,active)
    future.push(endPin)
  }
  doneLine=line([],active,orange,6)
  tip=line([],active,orange,6)
  walker=dot(stored[0],active)
  walker.on('click',()=>el('follow').click())
  oldIndex=-1
}
export function update({pos,low},moving){
  previous=pos
  if(oldIndex!==low){
    doneLine.setLatLngs(stored.slice(0,low+1))
    oldIndex=low
  }
  tip.setLatLngs([stored[low],pos])
  walker.setLatLng(pos)
  el('map').classList.toggle('moving',moving)
  if(follow){
    const target=map.project(xy(pos)).add(offset())
    if(target.distanceTo(map.project(map.getCenter()))>14)center(pos)
  }
}
export function preview(plan){
  draft.clearLayers()
  if(!plan){
    for(const layer of future)if(!active.hasLayer(layer))active.addLayer(layer)
    doneLine?.bringToFront()
    tip?.bringToFront()
    if(!map.hasLayer(active))active.addTo(map)
    return
  }
  if(!plan.redirect)active.remove()
  else for(const layer of future)active.removeLayer(layer)
  if(plan.route){
    line(plan.route.path,draft,'white',9)
    line(plan.route.path,draft,green,5,{dashArray:'8 9'})
  }
  if(plan.move&&plan.a)dot(plan.a.pos,draft)
  else if(plan.a&&!plan.redirect)pin(plan.a.pos,plan.a.name,true,draft)
  if(plan.b)pin(plan.b.pos,plan.b.name,false,draft)
}
export function onPick(fn){
  map.on('click',e=>{const p=e.latlng.wrap();if(Math.abs(p.lat)<=85)fn([p.lat,p.lng])})
}
map.on('dragstart',stopFollow)
el('plus').onclick=()=>map.zoomIn()
el('minus').onclick=()=>map.zoomOut()
el('follow').onclick=()=>{
  if(!previous)return
  if(follow)return stopFollow()
  if(!map.hasLayer(active))return
  follow=true
  el('follow').setAttribute('aria-pressed','true')
  center(previous,Math.max(16,map.getZoom()))
}

