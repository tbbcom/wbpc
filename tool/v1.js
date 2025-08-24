;(function(){
  'use strict';
  var WBPC_ALLOW=['thebukitbesi.com','www.thebukitbesi.com','thebukitbesi.blogspot.com','localhost'];
  var WBPC_DEV_OVERRIDE=/\bwbpcDev=1\b/.test(location.search);
  var host=(location.hostname||'').toLowerCase();
  var allowed=WBPC_DEV_OVERRIDE||WBPC_ALLOW.some(function(dom){return host===dom||host.endsWith('.'+dom);});
  if(!allowed){return;}

  var $=function(sel){return document.querySelector(sel);};
  var previewsEl=$('#wbpc-previews'), dropzoneEl=$('#wbpc-dropzone');
  var fileInput=$('#wbpc-file-input'), dirInput=$('#wbpc-dir-input');
  var clearBtn=$('#wbpc-clear'), downloadAllBtn=$('#wbpc-download-all'), reconvertAllBtn=$('#wbpc-reconvert-all');
  var qualityEl=$('#wbpc-quality'), qualityValueEl=$('#wbpc-quality-value');
  var targetKbEl=$('#wbpc-targetkb'), maxWEl=$('#wbpc-maxw'), maxHEl=$('#wbpc-maxh');
  var flattenEl=$('#wbpc-flatten'), bgColorEl=$('#wbpc-bgcolor'), fnPatternEl=$('#wbpc-fnpattern');
  var supportMsgEl=$('#wbpc-support-msg');

  if(fnPatternEl){
    fnPatternEl.placeholder='Optional: e.g. {name}-{index}.webp';
    if(!fnPatternEl.value || /\{name\}-optimized-\{index\}\.webp/i.test(fnPatternEl.value)){
      fnPatternEl.value='';
    }
  }

  var idCounter=0, store=new Map(), toCleanURLs=new Set(), converting=0, maxConcurrency=2, queue=[];
  var settingsKey='wbpc_prefs_v1';

  function baseName(n){return (n||'').replace(/\.[^.]+$/,'');}
  function fmtBytes(b){if(!b)return'0 B';var k=1024,u=['B','KB','MB','GB'],i=Math.floor(Math.log(b)/Math.log(k));return (b/Math.pow(k,i)).toFixed(i?1:0)+' '+u[i];}
  function percentSavings(o,n){return o?Math.round(((o-n)/o)*100):0;}
  function supportsWebP(){try{var c=document.createElement('canvas');if(!c.getContext)return false;return c.toDataURL('image/webp').indexOf('data:image/webp')===0;}catch(e){return false;}}
  function readPrefs(){try{var j=localStorage.getItem(settingsKey);if(!j)return;var p=JSON.parse(j);
    if(typeof p.quality==='number')qualityEl.value=p.quality;
    if(typeof p.maxw==='number')maxWEl.value=p.maxw;
    if(typeof p.maxh==='number')maxHEl.value=p.maxh;
    if(typeof p.flatten==='boolean')flattenEl.checked=p.flatten;
    if(typeof p.bg==='string')bgColorEl.value=p.bg;
    if(typeof p.targetkb==='number')targetKbEl.value=p.targetkb||'';
    if(typeof p.pattern==='string'){ fnPatternEl.value=(p.pattern && p.pattern!=='{name}-optimized-{index}.webp')?p.pattern:''; }
  }catch(e){}}
  function savePrefs(){var prefs={
    quality:parseInt(qualityEl.value,10)||80,
    targetkb:parseInt(targetKbEl.value,10)||0,
    maxw:parseInt(maxWEl.value,10)||0,
    maxh:parseInt(maxHEl.value,10)||0,
    flatten:!!flattenEl.checked,
    bg:bgColorEl.value||'#ffffff',
    pattern:(fnPatternEl.value||'').trim()
  };try{localStorage.setItem(settingsKey,JSON.stringify(prefs));}catch(e){}}
  function getPrefs(){return{
    quality:Math.min(100,Math.max(1,parseInt(qualityEl.value,10)||80)),
    targetKB:Math.max(0,parseInt(targetKbEl.value,10)||0),
    maxW:Math.max(0,parseInt(maxWEl.value,10)||0),
    maxH:Math.max(0,parseInt(maxHEl.value,10)||0),
    flatten:!!flattenEl.checked,
    bg:bgColorEl.value||'#ffffff',
    pattern:(fnPatternEl.value||'').trim()
  };}
  function setStatus(m){if(supportMsgEl)supportMsgEl.textContent=m||'';}

  async function decodeImage(f){
    if(window.createImageBitmap){try{return await createImageBitmap(f,{imageOrientation:'from-image'});}catch(e){}}
    return new Promise(function(res,rej){
      var img=new Image();
      img.onload=function(){res(img);};
      img.onerror=function(){rej(new Error('Failed to decode image'));};
      img.src=URL.createObjectURL(f);
      img.addEventListener('load',function(){URL.revokeObjectURL(img.src);},{once:true});
    });
  }
  function calcSize(w,h,maxW,maxH){if(!maxW&&!maxH)return{w:w,h:h};var rw=w,rh=h,sW=maxW?maxW/w:1,sH=maxH?maxH/h:1,s=Math.min(sW||1,sH||1);if(s<1){rw=Math.max(1,Math.round(w*s));rh=Math.max(1,Math.round(h*s));}return{w:rw,h:rh};}
  async function toWebP(src,opts){
    var q=opts.quality,maxW=opts.maxW,maxH=opts.maxH,flatten=opts.flatten,bg=opts.bg,targetKB=opts.targetKB;
    var sw=src.width||src.naturalWidth, sh=src.height||src.naturalHeight;
    var s=calcSize(sw,sh,maxW,maxH), w=s.w, h=s.h;
    var cv=document.createElement('canvas'); cv.width=w; cv.height=h;
    var ctx=cv.getContext('2d'); if(flatten){ctx.fillStyle=bg||'#fff';ctx.fillRect(0,0,w,h);} ctx.drawImage(src,0,0,sw,sh,0,0,w,h);
    if(targetKB>0){var lo=10,hi=95,best=null,bestDiff=Infinity,bestQ=q;
      for(var i=0;i<8;i++){var mid=Math.round((lo+hi)/2);var test=await new Promise(function(r){cv.toBlob(r,'image/webp',mid/100);});if(!test)break;
        var kb=test.size/1024,d=Math.abs(kb-targetKB);if(d<bestDiff){bestDiff=d;best=test;bestQ=mid;} if(kb>targetKB){hi=mid-1;}else{lo=mid+1;}}
      if(best)return{blob:best,width:w,height:h,decidedQ:bestQ};
    }
    var b=await new Promise(function(r){cv.toBlob(r,'image/webp',q/100);}); if(!b) throw new Error('WebP encoding not supported in this browser');
    return {blob:b,width:w,height:h,decidedQ:q};
  }

  function makeCard(id,fn){
    var card=document.createElement('div'); card.className='wbpc-card'; card.id=id;
    card.innerHTML='<div class="wbpc-card-media"><progress class="wbpc-progress" max="100"></progress></div>'+
    '<div class="wbpc-card-body"><div class="wbpc-card-title" title="'+fn+'">'+fn+'</div>'+
    '<div class="wbpc-card-meta" id="'+id+'-meta">Preparing…</div>'+
    '<div class="wbpc-actions"><a id="'+id+'-dl" class="ibtn ibtn-success" href="#" download disabled>Download</a>'+
    '<button id="'+id+'-rm" class="ibtn ibtn-danger" type="button">Remove</button></div></div>';
    previewsEl.prepend(card);
    card.querySelector('#'+id+'-rm').addEventListener('click',function(){removeCard(id);});
    return card;
  }
  function updateCardSuccess(id,d){
    var url=d.url,newName=d.newName,orig=d.originalSize,ns=d.newSize,save=d.savings,w=d.width,h=d.height;
    var card=document.getElementById(id); if(!card)return;
    card.querySelector('.wbpc-card-media').innerHTML='<img src="'+url+'" alt="Converted WebP preview ('+w+'×'+h+')" loading="lazy">';
    card.querySelector('#'+id+'-meta').innerHTML=orig+' → '+ns+' <span class="wbpc-savings">('+save+'% smaller)</span> • '+w+'×'+h;
    var dl=card.querySelector('#'+id+'-dl'); dl.href=url; dl.setAttribute('download',newName); dl.removeAttribute('disabled');
  }
  function updateCardError(id,msg){
    var card=document.getElementById(id); if(!card)return;
    card.querySelector('.wbpc-card-media').innerHTML='<div class="wbpc-card-meta" style="color: var(--wbpc-danger); padding: 10px;">'+(msg||'Conversion failed')+'</div>';
    card.querySelector('#'+id+'-meta').textContent='Error';
  }
  function removeCard(id){
    var rec=store.get(id); if(rec&&rec.url){URL.revokeObjectURL(rec.url); toCleanURLs.delete(rec.url);}
    store.delete(id); var card=document.getElementById(id); if(card)card.remove();
  }
  function filenameOut(pattern,originalName,index){
    var n=baseName(originalName);
    if(pattern && pattern.trim()){
      var out=pattern.replace(/\{name\}/g,n).replace(/\{index\}/g,index);
      if(!/\.webp$/i.test(out)) out+='.webp';
      return out;
    }
    var safe=(n||'').replace(/[\\\/:*?"<>|]/g,'-').trim()||'image';
    return safe+'.webp';
  }
  async function convertOne(file,id,index,prefs){
    makeCard(id,file.name);
    try{
      var decoded=await decodeImage(file);
      var r=await toWebP(decoded,prefs), blob=r.blob, w=r.width, h=r.height;
      var url=URL.createObjectURL(blob); toCleanURLs.add(url);
      var o=fmtBytes(file.size), n=fmtBytes(blob.size), s=percentSavings(file.size,blob.size);
      var newName=filenameOut(prefs.pattern,file.name,index);
      store.set(id,{file:file,blob:blob,url:url,newName:newName});
      updateCardSuccess(id,{url:url,newName:newName,originalSize:o,newSize:n,savings:s,width:w,height:h});
    }catch(err){updateCardError(id,(err&&err.message)||'Conversion failed');}
  }
  function enqueue(f){var id='wbpc-'+(idCounter++); queue.push({file:f,id:id}); drain();}
  function drain(){if(converting>=maxConcurrency||queue.length===0)return; var t=queue.shift(); converting++; var idx=store.size+1;
    convertOne(t.file,t.id,idx,getPrefs()).finally(function(){converting--; setTimeout(drain,0);});}
  function handleFiles(fs){var files=Array.prototype.slice.call(fs||[]).filter(function(f){return /^image\//.test(f.type);});
    if(!files.length){setStatus('No supported images detected.'); return;} files.forEach(enqueue);}
  function clearAll(){store.forEach(function(r){if(r.url)URL.revokeObjectURL(r.url);}); store.clear(); previewsEl.innerHTML=''; toCleanURLs.clear(); setStatus('');}
  function downloadAll(){var items=Array.prototype.slice.call(previewsEl.querySelectorAll('.wbpc-card a[download]')); var d=0;
    items.forEach(function(a){if(!a.href||a.hasAttribute('disabled'))return; setTimeout(function(){a.click();},d); d+=220;});}
  async function reconvertAll(){var cur=Array.from(store.entries()); store.clear(); previewsEl.innerHTML='';
    for(var i=0;i<cur.length;i++){var rec=cur[i][1]; if(rec&&rec.url)URL.revokeObjectURL(rec.url); enqueue(rec.file);}}

  if(fileInput){fileInput.addEventListener('change',function(e){handleFiles(e.target.files); fileInput.value='';});}
  if(dirInput){dirInput.addEventListener('change',function(e){handleFiles(e.target.files); dirInput.value='';});}
  ['input','change'].forEach(function(ev){
    if(qualityEl)qualityEl.addEventListener(ev,function(){qualityValueEl.textContent=qualityEl.value; savePrefs();});
    if(targetKbEl)targetKbEl.addEventListener(ev,savePrefs);
    if(maxWEl)maxWEl.addEventListener(ev,savePrefs);
    if(maxHEl)maxHEl.addEventListener(ev,savePrefs);
    if(flattenEl)flattenEl.addEventListener(ev,savePrefs);
    if(bgColorEl)bgColorEl.addEventListener(ev,savePrefs);
    if(fnPatternEl)fnPatternEl.addEventListener(ev,savePrefs);
  });
  if(clearBtn)clearBtn.addEventListener('click',clearAll);
  if(downloadAllBtn)downloadAllBtn.addEventListener('click',downloadAll);
  if(reconvertAllBtn)reconvertAllBtn.addEventListener('click',reconvertAll);

  ['dragenter','dragover'].forEach(function(ev){
    if(!dropzoneEl)return;
    dropzoneEl.addEventListener(ev,function(e){e.preventDefault(); e.stopPropagation(); dropzoneEl.classList.add('wbpc-dragover');});
  });
  ['dragleave','drop'].forEach(function(ev){
    if(!dropzoneEl)return;
    dropzoneEl.addEventListener(ev,function(e){e.preventDefault(); e.stopPropagation(); dropzoneEl.classList.remove('wbpc-dragover');});
  });
  if(dropzoneEl){dropzoneEl.addEventListener('drop',function(e){var dt=e.dataTransfer; if(dt&&dt.files)handleFiles(dt.files);});}
  document.addEventListener('dragover',function(e){e.preventDefault();});
  document.addEventListener('drop',function(e){e.preventDefault();});

  readPrefs();
  if(qualityEl&&qualityValueEl){qualityValueEl.textContent=qualityEl.value;}
  if(!supportsWebP()){setStatus('Your browser may not support WebP encoding. Try the latest Chrome, Edge, Firefox, or Safari.');}
})();
