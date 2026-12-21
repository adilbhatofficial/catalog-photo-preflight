
'use strict';
const $=id=>document.getElementById(id), form=$('image-form'), file=$('image-file'), status=$('image-status'), result=$('image-result'), download=$('image-download'), preview=$('image-preview');
const mode=form.dataset.mode;let epoch=0,url='',current=null;
function sizeInput(b){
 if(!Number.isInteger(b)||b<10||b>2000)throw Error('Enter a target from 10 to 2,000 KB.');return b*1000;
}
function info(buff){
 const d=new DataView(buff),n=d.byteLength,match=(i,s)=>i+s.length<=n&&[...s].every((c,k)=>d.getUint8(i+k)===c.charCodeAt(0));
 if(n>=24&&d.getUint32(0)===0x89504e47&&d.getUint32(4)===0x0d0a1a0a&&match(12,'IHDR')){
  let w=d.getUint32(16),h=d.getUint32(20);
  for(let i=8;i+12<=n;){let l=d.getUint32(i);if(l>n-i-12)break;if(match(i+4,'acTL'))throw Error('Animated PNG is not supported.');if(match(i+4,'IDAT'))break;i+=l+12;}
  if(w*h>16000000)throw Error('Maximum 16 megapixels.');return 'image/png';
 }
 if(n>=12&&match(0,'RIFF')&&match(8,'WEBP')){
  for(let i=12;i+8<=n;){let l=d.getUint32(i+4,true);if(l>n-i-8)break;if(match(i,'ANIM')||match(i,'ANMF')||(match(i,'VP8X')&&l>=10&&(d.getUint8(i+8)&2)))throw Error('Animated WebP is not supported.');i+=l+8+(l%2);}
  return 'image/webp';
 }
 if(n>=3&&d.getUint16(0)===0xffd8&&d.getUint8(2)===255)return 'image/jpeg';
 throw Error('Choose a JPG, PNG, or WebP still image.');
}
function canvas(w,h){const c=document.createElement('canvas');c.width=w;c.height=h;return c;}
function encode(c,fmt,q){return new Promise((resolve,reject)=>c.toBlob(b=>b&&b.type===fmt?resolve(b):reject(Error('This browser could not encode the selected format.')),fmt,q));}
function draw(bitmap,w,h,fmt){let c=canvas(w,h),g=c.getContext('2d');if(!g)throw Error('There is not enough memory to read this image.');if(fmt==='image/jpeg'){g.fillStyle='#ffffff';g.fillRect(0,0,w,h);}g.drawImage(bitmap,0,0,w,h);return c;}
async function fitBytes(w,h,limit,encodeAt,isCurrent=()=>true){
 let scale=Math.min(1,3100/Math.max(w,h));
 for(let step=0;step<11;step++){
  if(!isCurrent())throw Error('Cancelled');
  const ww=Math.max(1,Math.round(w*scale)),hh=Math.max(1,Math.round(h*scale));
  let low=.34,high=.94,best=await encodeAt(ww,hh,low);
  if(!isCurrent())throw Error('Cancelled');
  if(best.size<=limit){
   for(let i=0;i<7;i++){
    const m=(low+high)/2,v=await encodeAt(ww,hh,m);
    if(!isCurrent())throw Error('Cancelled');
    if(v.size<=limit){low=m;best=v;}else high=m;
   }
   return {blob:best,w:ww,h:hh};
  }
  scale*=Math.min(.8,Math.max(.38,Math.sqrt(limit/best.size)*.92));
 }
 throw Error('Could not fit that image under the selected size. Try a higher limit.');
}
function kb(x){return new Intl.NumberFormat('en',{maximumFractionDigits:1}).format(x/1000)+' KB';}
function reset(){if(url)URL.revokeObjectURL(url);url='';download.removeAttribute('href');preview.removeAttribute('src');result.hidden=true;}
function choose(value){epoch++;reset();current=value||null;$('image-source').textContent=current?current.name+' · '+kb(current.size):'No file selected';status.textContent=current?'Ready. Choose your settings and run the tool.':'Choose an image or try the sample.';}
file.onchange=()=>choose(file.files[0]);
$('image-demo').onclick=async()=>{
 const mark=++epoch;
 try{
  const c=canvas(1280,900),g=c.getContext('2d');const img=g.createImageData(c.width,c.height);
  let rand=1534;for(let y=0,i=0;y<c.height;y++)for(let x=0;x<c.width;x++,i+=4){rand=(Math.imul(1664525,rand)+1013904223)>>>0;const n=(rand>>>26)-32;img.data[i]=85+x/10+n;img.data[i+1]=100+y/10+n;img.data[i+2]=172+y/24+n;img.data[i+3]=255;}g.putImageData(img,0,0);
  g.fillStyle='#fceec7';g.fillRect(95,180,420,440);g.fillStyle='#453270';g.font='bold 81px sans-serif';g.fillText('ToolKitz',140,370);
  const p=await encode(c,'image/jpeg',.98);
  if(mark===epoch){file.value='';choose(new File([p],'toolkitz-demo.jpg',{type:'image/jpeg'}));}
 }catch{if(mark===epoch)status.textContent='Could not open the sample image.';}
};
$('image-clear').onclick=()=>{file.value='';choose(null);};
form.addEventListener('submit',async e=>{
 e.preventDefault();if(!current){status.textContent='Choose an image first.';return;}
 const active=++epoch, input=current;reset();status.textContent='Processing this image on your device…';
 let bitmap=null;
 try{
  if(input.size>12000000)throw Error('Maximum input size is 12 MB.');
  const data=await input.arrayBuffer(),kind=info(data);
  bitmap=await createImageBitmap(new Blob([data],{type:kind}));
  if(active!==epoch)return;
  if(bitmap.width*bitmap.height>16000000)throw Error('Maximum 16 megapixels.');
  const cap=mode==='compress'?sizeInput(Number($('image-limit').value)):null;
  let out;
  const fmt=mode==='compress'?'image/jpeg':$('image-format').value;
  if(cap){
   let last=null,w=0,h=0;
   out=await fitBytes(bitmap.width,bitmap.height,cap,(ww,hh,q)=>{if(w!==ww||h!==hh){last=draw(bitmap,ww,hh,fmt);w=ww;h=hh;}return encode(last,fmt,q);},()=>active===epoch);
  }else{out={blob:await encode(draw(bitmap,bitmap.width,bitmap.height,fmt),fmt,.94),w:bitmap.width,h:bitmap.height};}
  if(active!==epoch)return;
  url=URL.createObjectURL(out.blob);preview.src=url;download.href=url;
  download.download=(mode==='compress'?'compressed-image':'clean-image')+(fmt==='image/png'?'.png':'.jpg');
  $('image-size').textContent=kb(input.size)+' original · '+kb(out.blob.size)+' output · '+out.w+' × '+out.h+' px';
  $('image-size').dataset.bytes=String(out.blob.size);
  result.hidden=false;status.textContent=cap?'Ready. Output is at or below '+kb(cap)+'.':'Ready. A freshly encoded copy is available.';
 }catch(err){if(active===epoch)status.textContent=err.message||'The image could not be processed.';}
 finally{bitmap?.close();}
});
