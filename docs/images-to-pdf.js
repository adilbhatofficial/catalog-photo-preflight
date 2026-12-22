'use strict';
function makePdf(images, size, margin) {
  if (!images.length || !(size in {a4:1,letter:1}) || ![0,18,36].includes(margin)) throw Error('Invalid page settings.');
  const pageSize = size==='letter' ? [612,792] : [595.28,841.89];
  const enc=new TextEncoder(), parts=[], offsets=[0]; let pos=0;
  const push=(x)=>{let b=typeof x==='string'?enc.encode(x):x; parts.push(b); pos+=b.byteLength;};
  const open=(id)=>{offsets[id]=pos;push(id+' 0 obj\n');};
  const end=()=>push('\nendobj\n');
  const textObj=(id,body)=>{open(id);push(body);end();};
  const stream=(id,dict,b)=>{open(id);push('<< '+dict+' /Length '+b.length+' >>\nstream\n');push(b);push('\nendstream');end();};
  const fmt=n=>n.toFixed(3);
  push('%PDF-1.4\n');push(new Uint8Array([37,226,227,207,211,10]));
  textObj(1,'<< /Type /Catalog /Pages 2 0 R >>');
  textObj(2,'<< /Type /Pages /Count '+images.length+' /Kids ['+images.map((_,i)=>(i*3+3)+' 0 R').join(' ')+'] >>');
  images.forEach(({width,height,jpeg},i)=>{
    if (!(jpeg instanceof Uint8Array) || jpeg[0]!==255 || jpeg[1]!==216 || !Number.isInteger(width) || !Number.isInteger(height) || width<1 || height<1) throw Error('Invalid image.');
    const [w,h]=width>height?[pageSize[1],pageSize[0]]:pageSize;
    const k=Math.min((w-margin*2)/width,(h-margin*2)/height), dx=width*k, dy=height*k;
    const page=i*3+3, paint=page+1, img=page+2;
    textObj(page,'<< /Type /Page /Parent 2 0 R /MediaBox [0 0 '+w+' '+h+'] /Resources << /XObject << /Im0 '+img+' 0 R >> >> /Contents '+paint+' 0 R >>');
    stream(paint,'',enc.encode('q\n'+fmt(dx)+' 0 0 '+fmt(dy)+' '+fmt((w-dx)/2)+' '+fmt((h-dy)/2)+' cm\n/Im0 Do\nQ\n'));
    stream(img,'/Type /XObject /Subtype /Image /Width '+width+' /Height '+height+' /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode',jpeg);
  });
  const start=pos;
  push('xref\n0 '+offsets.length+'\n0000000000 65535 f \n'+offsets.slice(1).map(x=>String(x).padStart(10,'0')+' 00000 n \n').join('')+'trailer\n<< /Size '+offsets.length+' /Root 1 0 R >>\nstartxref\n'+start+'\n%%EOF\n');
  return new Blob(parts,{type:'application/pdf'});
}
if(typeof module==='object'&&module.exports) module.exports={makePdf};
if(typeof document!=='undefined') (() => {
  const $=id=>document.getElementById(id), form=$('pdf-form'), input=$('pdf-images'), list=$('pdf-order'), status=$('pdf-status'), link=$('pdf-download');
  let files=[], url='', busy=false;
  function resetDownload(){if(url) URL.revokeObjectURL(url);url='';link.removeAttribute('href');link.hidden=true;}
  function render(focus){
    list.replaceChildren();
    for (let i=0;i<files.length;i++){
      const li=document.createElement('li'), name=document.createElement('span'), controls=document.createElement('div');
      name.textContent=files[i].name;
      const button=(label,meaning,delta)=>{
        const b=document.createElement('button');b.type='button';b.textContent=label;b.setAttribute('aria-label',meaning+' '+files[i].name);
        b.disabled=busy || (delta!==0 && (i+delta<0 || i+delta>=files.length));
        b.addEventListener('click',()=>{if(busy)return;resetDownload();if(delta===0)files.splice(i,1);else [files[i],files[i+delta]]=[files[i+delta],files[i]];render(delta===0?null:{index:i+delta,delta}); if(delta===0) input.focus();status.textContent=files.length+' image(s) selected.';});
        if(focus?.index===i&&focus?.delta===delta) queueMicrotask(()=>{if(!b.disabled)b.focus();else li.querySelector('button:not([disabled])')?.focus();});return b;
      };
      controls.append(button('↑','Move up',-1),button('↓','Move down',1),button('Remove','Remove',0));
      li.append(name,controls);list.append(li);
    }
    $('pdf-submit').disabled=busy || !files.length;input.disabled=busy;$('pdf-size').disabled=busy;$('pdf-margin').disabled=busy;
  }
  input.addEventListener('change',()=>{
    resetDownload();files=[...input.files];input.value='';
    if(files.length>16 || files.reduce((n,f)=>n+f.size,0)>64e6 || files.some(f=>!(/\.(jpe?g|png|webp)$/i.test(f.name))||f.size>12e6)){
      files=[];status.textContent='Choose up to 16 JPG, PNG, or WebP images, at most 12 MB each and 64 MB total.';
    }else status.textContent=files.length+' image(s) selected. Drag is not needed: use the arrow buttons to set page order.';
    render();
  });
  for(const el of [$('pdf-size'),$('pdf-margin')]) el.addEventListener('change',()=>{resetDownload();status.textContent='Page settings updated.';});
  async function decode(file){
    const obj=URL.createObjectURL(file);
    try {
      const image=new Image(); await new Promise((resolve,reject)=>{image.onload=resolve;image.onerror=()=>reject(Error('Cannot open '+file.name+'.'));image.src=obj;});
      const w=image.naturalWidth,h=image.naturalHeight;
      if(!w||!h||w*h>32e6)throw Error(file.name+' exceeds the 32 megapixel limit.');
      const k=Math.min(1,2400/Math.max(w,h)), c=document.createElement('canvas');
      c.width=Math.max(1,Math.round(w*k));c.height=Math.max(1,Math.round(h*k));
      const ctx=c.getContext('2d',{alpha:false}); if(!ctx)throw Error('This browser cannot prepare images.');
      ctx.fillStyle='#fff';ctx.fillRect(0,0,c.width,c.height);ctx.drawImage(image,0,0,c.width,c.height);
      const blob=await new Promise(resolve=>c.toBlob(resolve,'image/jpeg',.92));
      if(!blob||blob.type!=='image/jpeg')throw Error('This browser could not export a JPEG.');
      return {width:c.width,height:c.height,jpeg:new Uint8Array(await blob.arrayBuffer())};
    }finally{URL.revokeObjectURL(obj);}
  }
  form.addEventListener('submit',async e=>{
    e.preventDefault();if(busy||files.length===0)return;
    resetDownload();const size=$('pdf-size').value,margin=Number($('pdf-margin').value);
    busy=true;render();
    try {
      const images=[];for(const file of files){status.textContent='Preparing page '+(images.length+1)+' of '+files.length+'…';images.push(await decode(file));}
      const pdf=makePdf(images,size,margin);url=URL.createObjectURL(pdf);link.href=url;link.hidden=false;
      status.textContent='Ready: '+images.length+' page(s), '+Math.round(pdf.size/1000)+' KB.';link.focus();
    }catch(error){status.textContent=error.message || 'Could not create the PDF.';}
    finally{busy=false;render();}
  });
  window.addEventListener('pagehide',resetDownload);render();
})();
