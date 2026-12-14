(function(){
'use strict';

var root=document.getElementById('gp-root');
var panel=document.getElementById('gpePanel');
if(!root||!panel)return;

var mode='',drag=null,raf=0,lastInfo='';
var HAS_TR=('translate' in document.documentElement.style);

function $(id){return document.getElementById(id);}
function each(l,f){Array.prototype.forEach.call(l,f);}
function editing(){return document.body.classList.contains('gpe-on');}
function sel(){return root.querySelector('[data-gpe-sel]');}
function changed(){root.dispatchEvent(new Event('input',{bubbles:true}));}
function say(m){var s=$('gpeStatus');if(s)s.textContent=m||'';}
function rnd(n){return Math.round(n*10)/10;}

/* ---------- Leitura e escrita de posição, giro e escala ---------- */

function getTr(el){
  var m=(el.style.translate||'').match(/-?[\d.]+/g);
  return m?[parseFloat(m[0])||0,parseFloat(m[1]||0)||0]:[0,0];
}
function setTr(el,x,y){
  el.style.translate=(x||y)?(rnd(x)+'px '+rnd(y)+'px'):'';
}
function getRot(el){
  var m=/rotate\((-?[\d.]+)deg\)/.exec(el.style.transform||'');
  return m?parseFloat(m[1]):0;
}
function getScale(el){
  var m=/scale\(([\d.]+)\)/.exec(el.style.transform||'');
  return m?parseFloat(m[1]):1;
}
function setRot(el,deg){
  var s=getScale(el),p=[];
  if(Math.abs(deg)>0.01)p.push('rotate('+rnd(deg)+'deg)');
  if(s!==1)p.push('scale('+s+')');
  el.style.transform=p.join(' ');
}
function needBlock(el){
  if(getComputedStyle(el).display==='inline')el.style.display='inline-block';
}

/* ---------- Faixa compacta no painel ---------- */

var bar=document.createElement('div');
bar.id='gpeMvBar';
bar.innerHTML=
  '<b>Mover, girar e redimensionar</b>'+
  '<div class="r r2">'+
    '<button type="button" id="mvFree">Livre: desligado</button>'+
    '<button type="button" id="mvOrd">Reordenar: desligado</button>'+
  '</div>'+
  '<div class="r r4">'+
    '<button type="button" data-n="l">← Esq</button>'+
    '<button type="button" data-n="u">↑ Cima</button>'+
    '<button type="button" data-n="d">↓ Baixo</button>'+
    '<button type="button" data-n="r">→ Dir</button>'+
  '</div>'+
  '<div class="r r2">'+
    '<label>Passo <select id="mvStep">'+
      '<option>1</option><option>5</option><option selected>10</option>'+
      '<option>25</option><option>50</option>'+
    '</select></label>'+
    '<label><input type="checkbox" id="mvSnap"> Grade 10 px</label>'+
  '</div>'+
  '<div class="r r2">'+
    '<button type="button" id="mvFront">Para frente</button>'+
    '<button type="button" id="mvBack">Para trás</button>'+
  '</div>'+
  '<div class="r r2">'+
    '<button type="button" id="mvResetPos">Zerar posição e giro</button>'+
    '<button type="button" id="mvResetSize">Zerar tamanho</button>'+
  '</div>'+
  '<div id="mvInfo"></div>'+
  '<div class="mv-help">Livre: arraste Mover, o círculo gira (Shift gira de 15 em 15 graus) e o quadrado muda o tamanho. Reordenar: arraste e solte onde a linha azul aparecer.</div>';

panel.insertBefore(bar,panel.firstChild);

var frame=document.createElement('div');
frame.id='gpeMvFrame';
frame.hidden=true;
frame.innerHTML='<div class="mvg" data-h="move">Mover</div><div class="mvr" data-h="rot" title="Girar"></div><div class="mvs" data-h="res" title="Tamanho"></div>';
document.body.appendChild(frame);

var ind=document.createElement('div');
ind.id='gpeMvInd';
ind.hidden=true;
document.body.appendChild(ind);

function setMode(m){
  mode=(mode===m)?'':m;
  if(mode&&!HAS_TR){say('Este navegador não suporta mover livremente. Use um Chrome, Edge, Firefox ou Safari atualizado.');}
  $('mvFree').textContent='Livre: '+(mode==='free'?'ligado':'desligado');
  $('mvOrd').textContent='Reordenar: '+(mode==='ord'?'ligado':'desligado');
  $('mvFree').classList.toggle('on',mode==='free');
  $('mvOrd').classList.toggle('on',mode==='ord');
  frame.querySelector('.mvg').textContent=(mode==='ord')?'Arrastar para outro lugar':'Mover';
  if(mode&&!sel())say('Clique em um elemento da página para usar a ferramenta.');
}
$('mvFree').addEventListener('click',function(){setMode('free');});
$('mvOrd').addEventListener('click',function(){setMode('ord');});

/* ---------- Moldura que acompanha o elemento ---------- */

function frameUpdate(){
  var el=sel();
  if(!mode||!editing()||!el||el===root){frame.hidden=true;return;}
  var r=el.getBoundingClientRect();
  if(!r.width&&!r.height){frame.hidden=true;return;}
  var s=getScale(el),a=getRot(el);
  var w=el.offsetWidth*s,h=el.offsetHeight*s;
  if(!w||!h){w=r.width;h=r.height;}
  frame.hidden=false;
  frame.className='mode-'+mode;
  frame.style.width=w+'px';
  frame.style.height=h+'px';
  frame.style.left=(r.left+r.width/2-w/2)+'px';
  frame.style.top=(r.top+r.height/2-h/2)+'px';
  frame.style.transform='rotate('+a+'deg)';

  var t=getTr(el);
  var info='X: '+rnd(t[0])+' px   Y: '+rnd(t[1])+' px   Giro: '+rnd(a)+' graus   Tamanho: '+el.offsetWidth+' x '+el.offsetHeight;
  if(info!==lastInfo){lastInfo=info;$('mvInfo').textContent=info;}
}

function loop(){
  if(!editing()){
    raf=0;
    frame.hidden=true;
    ind.hidden=true;
    return;
  }
  frameUpdate();
  raf=requestAnimationFrame(loop);
}

new MutationObserver(function(){
  if(editing()&&!raf)raf=requestAnimationFrame(loop);
}).observe(document.body,{attributes:true,attributeFilter:['class']});
if(editing()&&!raf)raf=requestAnimationFrame(loop);

/* ---------- Destino na reordenação ---------- */

var GRIDS='.grid,.gp-grid3,.gp-stats,.gp-gallery,.gp-faq,.gp-timeline,.quick,.checklist,.gp-checks,.gp-social';

function isHorizontal(p){
  var cs=getComputedStyle(p);
  if(cs.display.indexOf('flex')>-1&&cs.flexDirection.indexOf('row')===0)return true;
  if(cs.display==='grid'&&String(cs.gridTemplateColumns).split(' ').length>1)return true;
  return false;
}

function findTarget(el,x,y){
  frame.style.display='none';
  var t=document.elementFromPoint(x,y);
  frame.style.display='';
  if(!t||!root.contains(t)||t===root)return null;
  if(t===el||el.contains(t))return null;

  var main=document.getElementById('conteudo');

  if(t.classList.contains('gp-col')&&!t.children.length){
    return {p:t,c:null,rect:t.getBoundingClientRect(),before:true,horiz:false};
  }

  var c=t;
  while(c&&c!==root){
    var p=c.parentElement;
    if(p){
      var ok=(p===el.parentElement);
      if(!ok){
        ok=p.classList.contains('gp-col')||p===main||p.matches(GRIDS)||p.matches('div,section,article,aside,main');
      }
      if(ok&&c!==el&&!el.contains(c)&&!c.contains(el)||ok&&p===el.parentElement&&c!==el&&!c.contains(el))break;
    }

    c=p;
  }
  if(!c||c===root||!c.parentElement||!root.contains(c))return null;

  var rect=c.getBoundingClientRect();
  var horiz=isHorizontal(c.parentElement);
  var before=horiz?(x<rect.left+rect.width/2):(y<rect.top+rect.height/2);
  return {p:c.parentElement,c:c,rect:rect,before:before,horiz:horiz};
}

function showInd(tg){
  if(!tg){ind.hidden=true;return;}
  var r=tg.rect;
  ind.hidden=false;
  if(!tg.c){
    ind.style.left=r.left+'px';ind.style.top=r.top+'px';ind.style.width=Math.max(r.width,40)+'px';ind.style.height='4px';
    return;
  }
  if(tg.horiz){
    ind.style.left=((tg.before?r.left:r.right)-2)+'px';
    ind.style.top=r.top+'px';
    ind.style.width='4px';
    ind.style.height=r.height+'px';
  }else{
    ind.style.left=r.left+'px';
    ind.style.top=((tg.before?r.top:r.bottom)-2)+'px';
    ind.style.width=r.width+'px';
    ind.style.height='4px';
  }
}

function normalizeMoved(el){
  ['width','height','min-width','max-width','margin','margin-top','margin-right',
   'margin-bottom','margin-left','translate','transform','position','z-index',
   'left','right','top','bottom','display'].forEach(function(prop){
    el.style.removeProperty(prop);
  });
}

/* ---------- Arrastar, girar e redimensionar ---------- */

frame.addEventListener('pointerdown',function(e){
  var h=e.target.closest?e.target.closest('[data-h]'):null;
  var el=sel();
  if(!h||!el||!mode)return;
  if(mode==='free'&&!HAS_TR){say('Este navegador não suporta mover livremente.');return;}
  e.preventDefault();
  e.stopPropagation();

  var kind=h.getAttribute('data-h');
  if(mode==='ord')kind='ord';
  if(mode==='free')needBlock(el);

  var r=el.getBoundingClientRect();
  drag={
    k:kind,el:el,h:h,pid:e.pointerId,
    sx:e.clientX,sy:e.clientY,
    tr:getTr(el),
    cx:r.left+r.width/2,cy:r.top+r.height/2,
    w:el.offsetWidth,hh:el.offsetHeight,
    rot:getRot(el),scale:getScale(el),
    tg:null,moved:false
  };
  try{h.setPointerCapture(e.pointerId);}catch(x){}
  h.addEventListener('pointermove',onMove);
  h.addEventListener('pointerup',onUp);
  h.addEventListener('pointercancel',onUp);
});

function onMove(e){
  if(!drag)return;
  var d=drag,el=d.el;
  var dx=e.clientX-d.sx,dy=e.clientY-d.sy;
  if(Math.abs(dx)+Math.abs(dy)>2)d.moved=true;
  var snap=$('mvSnap').checked;

  if(d.k==='move'){
    if(e.shiftKey){if(Math.abs(dx)>Math.abs(dy))dy=0;else dx=0;}
    var x=d.tr[0]+dx,y=d.tr[1]+dy;
    if(snap){x=Math.round(x/10)*10;y=Math.round(y/10)*10;}
    setTr(el,x,y);
  }else if(d.k==='rot'){
    var a=Math.atan2(e.clientY-d.cy,e.clientX-d.cx)*180/Math.PI+90;
    while(a>180)a-=360;
    while(a<=-180)a+=360;
    if(e.shiftKey||snap)a=Math.round(a/15)*15;
    setRot(el,a);
  }else if(d.k==='res'){
    var rad=d.rot*Math.PI/180;
    var ldx=dx*Math.cos(rad)+dy*Math.sin(rad);
    var ldy=-dx*Math.sin(rad)+dy*Math.cos(rad);
    var nw=Math.max(8,d.w+ldx/d.scale);
    var nh=Math.max(8,d.hh+ldy/d.scale);
    if(snap){nw=Math.round(nw/10)*10;nh=Math.round(nh/10)*10;}
    if(el.tagName==='IMG'&&!e.shiftKey){
      el.style.width=Math.round(nw)+'px';
      el.style.height='auto';
    }else{
      el.style.width=Math.round(nw)+'px';
      el.style.height=Math.round(nh)+'px';
    }
  }else if(d.k==='ord'){
    d.tg=findTarget(el,e.clientX,e.clientY);
    showInd(d.tg);
  }
}

function onUp(){
  if(!drag)return;
  var d=drag;
  drag=null;
  d.h.removeEventListener('pointermove',onMove);
  d.h.removeEventListener('pointerup',onUp);
  d.h.removeEventListener('pointercancel',onUp);
  try{d.h.releasePointerCapture(d.pid);}catch(x){}
  ind.hidden=true;

  if(d.k==='ord'){
    var tg=d.tg;
    if(tg&&d.moved){
      if(!tg.c){tg.p.appendChild(d.el);}
      else{tg.p.insertBefore(d.el,tg.before?tg.c:tg.c.nextSibling);}
      normalizeMoved(d.el);
      say('Elemento movido para o novo lugar.');
      changed();
    }
    return;
  }
  if(d.moved)changed();
}

/* ---------- Botões da faixa ---------- */

function withSel(fn){
  var el=sel();
  if(!el){say('Clique primeiro em um elemento da página.');return;}
  fn(el);
  changed();
}

each(bar.querySelectorAll('[data-n]'),function(b){
  b.addEventListener('click',function(){
    if(!HAS_TR){say('Este navegador não suporta mover livremente.');return;}
    var n=b.getAttribute('data-n'),st=parseInt($('mvStep').value,10)||10;
    withSel(function(el){
      needBlock(el);
      var t=getTr(el);
      if(n==='l')t[0]-=st;
      if(n==='r')t[0]+=st;
      if(n==='u')t[1]-=st;
      if(n==='d')t[1]+=st;
      setTr(el,t[0],t[1]);
    });
  });
});

function allZ(){
  var out=[];
  each(root.querySelectorAll('[style*="z-index"]'),function(n){
    var z=parseInt(n.style.zIndex,10);
    if(!isNaN(z))out.push(z);
  });
  return out;
}
function needPos(el){
  if(getComputedStyle(el).position==='static')el.style.position='relative';
}

$('mvFront').addEventListener('click',function(){
  withSel(function(el){
    var z=allZ();
    needPos(el);
    el.style.zIndex=String((z.length?Math.max.apply(null,z):0)+1);
  });
});
$('mvBack').addEventListener('click',function(){
  withSel(function(el){
    var z=allZ();
    needPos(el);
    el.style.zIndex=String((z.length?Math.min.apply(null,z):0)-1);
  });
});
$('mvResetPos').addEventListener('click',function(){
  withSel(function(el){
    el.style.translate='';
    setRot(el,0);
  });
});
$('mvResetSize').addEventListener('click',function(){
  withSel(function(el){
    el.style.width='';
    el.style.height='';
  });
});

})();
