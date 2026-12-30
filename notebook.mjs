import {coord} from './geography.mjs'
const $=id=>document.getElementById(id)
export function floatingJournal(){
  const log=$('log'),grip=$('grip'),key='putnik-journal-v1'
  let saved={}
  try{saved=JSON.parse(localStorage.getItem(key))||{}}catch{}
  function store(changes){
    saved={...saved,...changes}
    try{localStorage.setItem(key,JSON.stringify(saved))}catch{}
  }
  function place(x=saved.x,y=saved.y){
    if(!log.open)return
    const left=Math.max(6,Math.min(innerWidth-log.offsetWidth-6,x??innerWidth-log.offsetWidth-80))
    const top=Math.max(6,Math.min(innerHeight-log.offsetHeight-6,y??88))
    log.style.left=left+'px'
    log.style.top=top+'px'
  }
  function fold(value){
    log.classList.toggle('folded',value)
    $('fold').textContent=value?'+':'−'
    $('fold').title=value?'Развернуть':'Свернуть'
    store({fold:value})
    place()
  }
  let drag
  grip.onpointerdown=e=>{
    if(e.target.closest('button')||e.button!==0)return
    const {left,top}=log.getBoundingClientRect()
    drag=[e.clientX-left,e.clientY-top]
    grip.setPointerCapture(e.pointerId)
  }
  grip.onpointermove=e=>{if(drag)place(e.clientX-drag[0],e.clientY-drag[1])}
  grip.onlostpointercapture=()=>{
    if(drag)store({x:log.offsetLeft,y:log.offsetTop})
    drag=null
  }
  $('fold').onclick=()=>fold(!log.classList.contains('folded'))
  window.addEventListener('resize',()=>place())
  new ResizeObserver(()=>{if(!drag)place()}).observe(log)
  return {fold,saved:()=>saved,store,show(tab){
    if(!log.open)log.show()
    store({open:true,tab})
    fold(false)
  }}
}
async function picture(file){
  if(file.size>20000000)throw Error('Максимум 20 МБ на снимок.')
  const bitmap=await createImageBitmap(file)
  try{
    const factor=Math.min(1,1440/Math.max(bitmap.width,bitmap.height))
    const canvas=document.createElement('canvas')
    canvas.width=Math.max(1,Math.round(bitmap.width*factor))
    canvas.height=Math.max(1,Math.round(bitmap.height*factor))
    const ctx=canvas.getContext('2d')
    ctx.fillStyle='white'
    ctx.fillRect(0,0,canvas.width,canvas.height)
    ctx.drawImage(bitmap,0,0,canvas.width,canvas.height)
    return canvas.toDataURL('image/jpeg',.84)
  }finally{bitmap.close()}
}
export function noteEditor(save){
  const dialog=$('editor')
  let draft,original
  function draw(){
    $('gallery').replaceChildren()
    draft.images.forEach((src,i)=>{
      const box=document.createElement('div'),img=new Image(),remove=document.createElement('button')
      img.src=src;img.alt='Снимок '+(i+1)
      img.onclick=()=>img.classList.toggle('large')
      remove.textContent='×';remove.title='Убрать фото'
      remove.onclick=()=>{draft.images.splice(i,1);draw()}
      box.append(img,remove)
      $('gallery').append(box)
    })
  }
  $('dismiss').onclick=()=>dialog.close()
  $('pictures').onchange=async e=>{
    const files=Array.from(e.target.files),selected=draft
    e.target.value=''
    $('noteError').textContent=''
    $('saveNote').disabled=true
    try{
      if(selected.images.length+files.length>6)throw Error('До шести фотографий в одной заметке.')
      for(const file of files)selected.images.push(await picture(file))
    }catch(err){$('noteError').textContent=err.name==='Error'?err.message:'Не удалось прочитать изображение.'}
    finally{draw();$('saveNote').disabled=false}
  }
  async function submit(remove){
    draft.text=$('memo').value.trim()
    if(!remove&&!draft.text&&!draft.images.length){$('noteError').textContent='Добавьте текст или фотографию.';return}
    const id=draft.id
    if(await save(notes=>{
      const rest=notes.filter(n=>n.id!==id)
      return remove?rest:[draft,...rest]
    }))dialog.close()
    else $('noteError').textContent='Сохранить не удалось. Проверьте свободное место и повторите попытку.'
  }
  $('saveNote').onclick=()=>submit(false)
  $('erase').onclick=()=>{if(original&&confirm('Удалить эту заметку вместе со снимками?'))submit(true)}
  return (pos,name,note)=>{
    original=note
    draft=note?structuredClone(note):{pos,name,id:crypto.randomUUID(),time:Date.now(),images:[],text:''}
    $('editTitle').textContent=note?'Заметка':'Новая заметка'
    $('notePlace').textContent=name===coord(pos)?name:name+' · '+coord(pos)
    $('memo').value=draft.text
    $('erase').hidden=!note
    $('noteError').textContent=''
    draw()
    dialog.showModal()
  }
}
