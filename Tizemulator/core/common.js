/* Polyfills para o Chromium 69 (Tizen 5.5) */
(function(){
  if(typeof globalThis==='undefined'){ window.globalThis=window; }
  if(!Object.fromEntries){ Object.fromEntries=function(it){var o={};for(var e of it){o[e[0]]=e[1];}return o;}; }
  if(!String.prototype.replaceAll){ String.prototype.replaceAll=function(a,b){ return a instanceof RegExp? this.replace(a,b) : this.split(a).join(b); }; }
  if(!String.prototype.matchAll){ String.prototype.matchAll=function(re){ var s=this,m,r=[]; re=new RegExp(re.source,re.flags.indexOf('g')<0?re.flags+'g':re.flags); while((m=re.exec(s))!==null){ r.push(m); if(m[0]==='')re.lastIndex++; } return r[Symbol.iterator](); }; }
  if(!Array.prototype.at){ Array.prototype.at=function(i){ i=Math.trunc(i)||0; if(i<0)i+=this.length; return this[i]; }; }
  if(!Promise.allSettled){ Promise.allSettled=function(ps){ return Promise.all([].map.call(ps,function(p){ return Promise.resolve(p).then(function(v){return {status:'fulfilled',value:v};},function(r){return {status:'rejected',reason:r};}); })); }; }
  if(typeof structuredClone==='undefined'){ window.structuredClone=function(v){ return JSON.parse(JSON.stringify(v)); }; }
  if(!Element.prototype.replaceChildren){ Element.prototype.replaceChildren=function(){ while(this.firstChild)this.removeChild(this.firstChild); for(var i=0;i<arguments.length;i++)this.append(arguments[i]); }; }
})();

/* ===== DEBUG NA TELA (mude para false depois) ===== */
var DEBUG = true;
(function(){
  if(!DEBUG) return;
  var box;
  window.dbgHide=function(){ if(box) box.style.display='none'; };
  window.dbgShow=function(){ if(box) box.style.display='block'; };
  function ensure(){
    if(box) return box;
    box=document.createElement('pre');
    box.style.cssText='position:fixed;left:0;bottom:0;width:100%;max-height:45%;overflow:hidden;margin:0;padding:6px 12px;'+
      'background:rgba(0,0,0,.85);color:#0f0;font:20px monospace;z-index:99999;white-space:pre-wrap;word-break:break-all';
    (document.body||document.documentElement).appendChild(box);
    return box;
  }
  window.dbg=function(t){
    var b=ensure(); b.style.display='block'; b.textContent += t+'\n';
    var l=b.textContent.split('\n'); if(l.length>14) b.textContent=l.slice(-14).join('\n');
  };
  window.onerror=function(m,src,line,col){ dbg('ERRO: '+m+' @'+String(src).split('/').pop()+':'+line+':'+col); };
  window.addEventListener('unhandledrejection',function(e){ dbg('PROMISE: '+(e.reason&&e.reason.message||e.reason)); });
  ['error','warn'].forEach(function(k){
    var o=console[k]; console[k]=function(){ try{dbg(k.toUpperCase()+': '+[].slice.call(arguments).join(' '));}catch(e){} o.apply(console,arguments); };
  });
  dbg('UA: '+navigator.userAgent.split(') ').slice(-2).join(') '));
  dbg('WebAssembly: '+(typeof WebAssembly));
})();
