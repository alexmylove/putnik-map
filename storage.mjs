const db=new Promise((resolve,reject)=>{
  const request=indexedDB.open('putnik-map',1)
  request.onupgradeneeded=()=>request.result.createObjectStore('walk')
  request.onsuccess=()=>resolve(request.result)
  request.onerror=()=>reject(request.error)
})
const channel = 'BroadcastChannel' in window ? new BroadcastChannel('putnik-update') : null
export function subscribe(fn){if(channel)channel.onmessage=fn}
export async function read(){
  const connection=await db
  return new Promise((resolve,reject)=>{
    const req=connection.transaction('walk').objectStore('walk').get('current')
    req.onsuccess=()=>resolve(req.result)
    req.onerror=()=>reject(req.error)
  })
}
export async function save(state,previous){
  const connection=await db
  const value={...state,rev:crypto.randomUUID()}
  return new Promise((resolve,reject)=>{
    const tx=connection.transaction('walk','readwrite')
    const store=tx.objectStore('walk')
    const req=store.get('current')
    req.onsuccess=()=>{
      if(req.result?.rev!==previous){tx.abort();return}
      store.put(value,'current')
    }
    tx.oncomplete=()=>{channel?.postMessage(value.rev);resolve(value)}
    tx.onabort=()=>reject(Error(tx.error?'Не удалось сохранить. Проверьте свободное место.':'Путь изменён в другой вкладке. Обновите страницу.'))
  })
}
