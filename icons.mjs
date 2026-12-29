const icons={
search:'M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0M15 15l6 6',
arrow:'M3 12h17m-7-7 7 7-7 7',
fit:'M9 4H4v5m11-5h5v5M4 15v5h5m6 0h5v-5',
locate:'M20 12a8 8 0 1 1-16 0 8 8 0 1 1 16 0M12 1v3m0 16v3M1 12h3m16 0h3m-8 0a3 3 0 1 1-6 0 3 3 0 1 1 6 0',
book:'M12 6Q8 3 2 5v14q5-2 10 1 5-3 10-1V5q-5-2-10 1v14',
flag:'M5 22V4c6-5 8 4 15 0v10c-7 4-9-5-15 0',
pause:'M8 5v14m8-14v14',play:'M6 4v16l13-8Z',plus:'M4 12h16M12 4v16',close:'M5 5l14 14m0-14L5 19'}
export function icon(name){
  return '<svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="'+(name==='pause'?4:2)+'" stroke-linecap="round" stroke-linejoin="round"><path d="'+icons[name]+'"/></svg>'
}
document.querySelectorAll('[data-icon]').forEach(e=>e.innerHTML=icon(e.dataset.icon))
