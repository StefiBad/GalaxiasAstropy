#EstadoBase
const canvas=document.getElementById('space-canvas');
const ctx=canvas.getContext('2d');
const readout=document.getElementById('scale-readout');

const camera={
  x:0,
  y:0,
  pxPerAU:120,
  minPxPerAU:0.5,
  maxPxPerAU:5000
};

const pointers=new Map();
let lastPinchDist=null;
let width=0;
let height=0;

function resize(){
  const rect=canvas.parentElement.getBoundingClientRect();
  const dpr=window.devicePixelRatio||1;
  width=rect.width;
  height=rect.height;
  canvas.width=Math.round(width*dpr);
  canvas.height=Math.round(height*dpr);
  ctx.setTransform(dpr,0,0,dpr,0,0);
  render();
}

function worldToScreen(wx,wy){
  return {
    x:width/2+(wx-camera.x)*camera.pxPerAU,
    y:height/2+(wy-camera.y)*camera.pxPerAU
  };
}

function clampZoom(val){
  return Math.min(camera.maxPxPerAU,Math.max(camera.minPxPerAU,val));
}

function formatReadout(){
  const visibleAU=width/camera.pxPerAU;
  readout.textContent=`Ancho: ${visibleAU>=10?visibleAU.toFixed(1):visibleAU.toFixed(2)} UA`;
}

function render(){
  ctx.clearRect(0,0,width,height);

  #EjePrincipal
  const origin=worldToScreen(0,0);
  ctx.strokeStyle='#1f2d4d';
  ctx.lineWidth=1;
  ctx.beginPath();
  ctx.moveTo(0,origin.y);
  ctx.lineTo(width,origin.y);
  ctx.stroke();

  #MarcasDe1UA
  const startAU=Math.floor(camera.x-width/(2*camera.pxPerAU));
  const endAU=Math.ceil(camera.x+width/(2*camera.pxPerAU));
  const step=Math.max(1,Math.pow(10,Math.floor(Math.log10(80/camera.pxPerAU))));

  ctx.fillStyle='#6e82a8';
  ctx.font='11px system-ui,sans-serif';
  ctx.textAlign='center';

  for(let au=Math.floor(startAU/step)*step;au<=endAU;au+=step){
    const p=worldToScreen(au,0);
    ctx.strokeStyle='#314775';
    ctx.beginPath();
    ctx.moveTo(p.x,origin.y-6);
    ctx.lineTo(p.x,origin.y+6);
    ctx.stroke();
    ctx.fillText(`${au} UA`,p.x,origin.y+20);
  }

  #SolDeReferenciaEn0UA
  ctx.fillStyle='#ffcc4d';
  ctx.beginPath();
  ctx.arc(origin.x,origin.y,6,0,Math.PI*2);
  ctx.fill();

  #TierraDeReferenciaEn1UA
  const earth=worldToScreen(1,0);
  ctx.fillStyle='#4da6ff';
  ctx.beginPath();
  ctx.arc(earth.x,earth.y,4,0,Math.PI*2);
  ctx.fill();

  formatReadout();
}

function getPinchDistance(){
  const pts=Array.from(pointers.values());
  const dx=pts[0].x-pts[1].x;
  const dy=pts[0].y-pts[1].y;
  return Math.hypot(dx,dy);
}

canvas.addEventListener('pointerdown',(e)=>{
  canvas.setPointerCapture(e.pointerId);
  pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});
  if(pointers.size===2){
    lastPinchDist=getPinchDistance();
  }
});

canvas.addEventListener('pointermove',(e)=>{
  if(!pointers.has(e.pointerId)) return;
  const prev=pointers.get(e.pointerId);
  const curr={x:e.clientX,y:e.clientY};
  pointers.set(e.pointerId,curr);

  if(pointers.size===1){
    const dx=curr.x-prev.x;
    const dy=curr.y-prev.y;
    camera.x-=dx/camera.pxPerAU;
    camera.y-=dy/camera.pxPerAU;
    render();
  }else if(pointers.size===2){
    const dist=getPinchDistance();
    if(lastPinchDist){
      const factor=dist/lastPinchDist;
      camera.pxPerAU=clampZoom(camera.pxPerAU*factor);
      render();
    }
    lastPinchDist=dist;
  }
});

function endPointer(e){
  pointers.delete(e.pointerId);
  if(pointers.size<2) lastPinchDist=null;
}

canvas.addEventListener('pointerup',endPointer);
canvas.addEventListener('pointercancel',endPointer);

canvas.addEventListener('wheel',(e)=>{
  e.preventDefault();
  const factor=e.deltaY<0?1.15:0.87;
  camera.pxPerAU=clampZoom(camera.pxPerAU*factor);
  render();
},{passive:false});

document.getElementById('btn-zoom-in').addEventListener('click',()=>{
  camera.pxPerAU=clampZoom(camera.pxPerAU*1.4);
  render();
});

document.getElementById('btn-zoom-out').addEventListener('click',()=>{
  camera.pxPerAU=clampZoom(camera.pxPerAU/1.4);
  render();
});

document.getElementById('btn-reset').addEventListener('click',()=>{
  camera.x=0;
  camera.y=0;
  camera.pxPerAU=120;
  render();
});

window.addEventListener('resize',resize);
resize();