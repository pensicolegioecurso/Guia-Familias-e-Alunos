(function(){
'use strict';

var root=document.getElementById('gp-root');
if(!root||typeof window.GP_API==='undefined'){return;}

var PAGE=document.body.getAttribute('data-gp-page')||'inicio';
var UI='#gpeBar,#gpePanel,#gpeLaunchers,#gpeLauncher,#gpeUploadLauncher,#gpeConfirm,#gpePreviewModal';
var TEXTY='h1,h2,h3,h4,h5,h6,p,summary,label,button,small,strong,em,b,i,u,li,span,.eyebrow,.float,.hints,.intro,.muted,.num,.progress,.back';
var BLOCKED='[data-gp-section],.gp-col,.gp-cols,.gp-carousel,.gp-embed,.gp-file,details,ul,ol,form,main,section,header,footer,nav,table,.card';
var NOCE=['IMG','IFRAME','INPUT','TEXTAREA','SELECT','HR'];
var LAYOUTS={c1:1,c2:2,c3:3,c13:2,c31:2};

var cfg={extensoes:[],limiteMB:15,accept:''};
var authorized=false,editing=false,selected=null,hoverEl=null;
var hist=[],hi=-1,baseline='',typingTimer=null,lastRange=null;
var fieldNode=null,fieldLead='',fieldTrail='',pending=null;
var responsiveStyles={};
var COPY_KEY='gpe-element-copy';
var fileCatalog=[];
var carouselFileIds={};

// Páginas gerenciadas exclusivamente por dados (JSON) — NÃO publicar HTML nelas pelo Editor.
var PAGINAS_DADOS=['calendario'];

function $(id){return document.getElementById(id);}
function on(id,ev,fn){var el=$(id);if(el)el.addEventListener(ev,fn);}
function say(m){$('gpeStatus').textContent=m||'';}
function fail(e){say('Erro: '+(e&&e.message?e.message:e));}
function each(list,fn){Array.prototype.forEach.call(list,fn);}

function call(name){
  var args=Array.prototype.slice.call(arguments,1);
  if(!window.GP_API||typeof window.GP_API[name]!=='function'){
    return Promise.reject(new Error('API indisponível: '+name));
  }
  return Promise.resolve(window.GP_API[name].apply(window.GP_API,args));
}

function mk(html){
  var t=document.createElement('template');
  t.innerHTML=html;
  return t.content.firstElementChild;
}

function toHex(v,fb){
  var m=String(v).match(/rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?/i);
  if(!m)return fb;
  if(m[4]!==undefined&&parseFloat(m[4])===0)return fb;
  return '#'+[m[1],m[2],m[3]].map(function(x){return ('0'+Number(x).toString(16)).slice(-2);}).join('');
}

function fixUrl(u){
  u=String(u||'').trim();
  if(!u)return '';
  if(/^(https?:|mailto:|tel:|#|\/)/i.test(u))return u;
  if(/^[\w.-]+\.html([?#].*)?$/i.test(u))return '/'+u;
  if(u.indexOf('//')===0)return 'https:'+u;
  return 'https://'+u;
}

function setTarget(a,tg){
  if(!a||a.hasAttribute('download'))return;
  var href=a.getAttribute('href')||'';
  var external=false;
  if(!tg){
    try{
      var u=new URL(href,window.location.href);
      external=/^https?:$/i.test(u.protocol)&&u.origin!==window.location.origin;
    }catch(e){}
  }
  var target=tg|| (external?'_blank':'_self');
  if(target==='_blank'&&!external)target='_self';
  a.setAttribute('target',target);
  if(target==='_blank'){
    a.setAttribute('rel','noopener noreferrer');
  }else{
    a.removeAttribute('rel');
  }
}

/* ---------- Histórico ---------- */

function cleanHTML(){
  var c=root.cloneNode(true);
  each(c.querySelectorAll('[data-gpe-sel]'),function(e){e.removeAttribute('data-gpe-sel');});
  each(c.querySelectorAll('[data-gpe-hover]'),function(e){e.removeAttribute('data-gpe-hover');});
  each(c.querySelectorAll('[contenteditable]'),function(e){e.removeAttribute('contenteditable');});
  each(c.querySelectorAll('details[open]'),function(e){e.removeAttribute('open');});
  each(c.querySelectorAll('a[href]'),function(a){if(!a.hasAttribute('download'))setTarget(a);});

  // Limpa estados dinâmicos dos painéis de administração para não gravar dados temporários no HTML.
  var adm=c.querySelector('#adminCalendario');
  if(adm)adm.classList.remove('on');
  var btnAdmCal=c.querySelector('#btnAdminCalendario');
  if(btnAdmCal)btnAdmCal.classList.remove('on');
  var calCont=c.querySelector('#calendario-container');
  if(calCont)calCont.innerHTML='';
  var calTit=c.querySelector('#calendar-title');
  if(calTit)calTit.textContent='';
  var selUni=c.querySelector('#unidade-guia');
  if(selUni)selUni.innerHTML='<option value="">Escolha sua unidade</option>';
  var admUni=c.querySelector('#admCalUnidade');
  if(admUni)admUni.innerHTML='';
  var admLista=c.querySelector('#admCalListaTurmas');
  if(admLista)admLista.innerHTML='';

  var admMat=c.querySelector('#adminMateriais');
  if(admMat)admMat.classList.remove('on');
  var btnMat=c.querySelector('#btnUploadImagens');
  if(btnMat)btnMat.classList.remove('on');
  var matSeg=c.querySelector('#segmento');
  if(matSeg)matSeg.innerHTML='';
  var matUni=c.querySelector('#unidade');
  if(matUni)matUni.innerHTML='<option value="">Selecione sua unidade</option>';
  var matRes=c.querySelector('#resultado');
  if(matRes)matRes.innerHTML='';
  var matPecas=c.querySelector('#pecas');
  if(matPecas)matPecas.innerHTML='';
  var matCats=c.querySelector('#categorias');
  if(matCats)matCats.innerHTML='';

  return c.innerHTML;
}

function refreshUndo(){
  $('gpeUndo').disabled=hi<=0;
  $('gpeRedo').disabled=hi>=hist.length-1;
}

function snap(){
  var h=cleanHTML();
  if(hi>=0&&hist[hi]===h)return;
  hist=hist.slice(0,hi+1);
  hist.push(h);
  if(hist.length>40)hist.shift();
  hi=hist.length-1;
  refreshUndo();
}

function snapSoon(){
  clearTimeout(typingTimer);
  typingTimer=setTimeout(snap,600);
}

function commit(){
  clearTimeout(typingTimer);
  snap();
}

function prepDom(){
  each(root.querySelectorAll('details'),function(d){d.open=true;});
  ensureResponsiveStyles();
  revealChooserSections();
}

function ensureResponsiveStyles(){
  var style=root.querySelector('#gpe-responsive-styles');
  if(!style){
    style=document.createElement('style');
    style.id='gpe-responsive-styles';
    style.setAttribute('data-gpe-responsive-config','{}');
    root.appendChild(style);
  }
  if(!style.getAttribute('data-gpe-responsive-config')){
    style.setAttribute('data-gpe-responsive-config','{}');
  }
  try{
    responsiveStyles=JSON.parse(style.getAttribute('data-gpe-responsive-config')||'{}');
  }catch(e){
    responsiveStyles={};
  }
  renderResponsiveStyles();
}

function responsiveRid(el){
  if(!el)return '';
  var rid=el.getAttribute('data-gpe-rid');
  if(!rid){
    rid='r'+Math.random().toString(36).slice(2,9);
    el.setAttribute('data-gpe-rid',rid);
  }

  return rid;
}

function populateFontOptions(){
  var tools=window.GP_FONT_TOOLS;
  var map=tools&&tools.map?tools.map:null;
  if(!map)return;
  ['gpeTextFont','gpeFont'].forEach(function(id){
    var select=$(id);
    if(!select)return;
    var current=select.value;
    select.innerHTML='<option value="">Fonte padrão</option>';
    Object.keys(map).forEach(function(name){
      var option=document.createElement('option');
      option.value=name;
      option.textContent=name;
      select.appendChild(option);
    });
    if(current)select.value=current;
  });
}

function applyFontFamily(value){
  var tools=window.GP_FONT_TOOLS;
  if(tools&&tools.ensure&&value)tools.ensure(value);
  applyResponsiveStyle('fontFamily',value||'');
}

function responsiveMedia(scope){
  if(scope==='desktop')return '(min-width:801px)';
  if(scope==='tablet')return '(min-width:481px) and (max-width:800px)';
  if(scope==='mobile')return '(max-width:480px)';
  return '';
}

function renderResponsiveStyles(){
  var style=root.querySelector('#gpe-responsive-styles');
  if(!style)return;
  var css=[],names={
    color:'color',
    backgroundColor:'background-color',
    fontSize:'font-size',
    fontFamily:'font-family',
    textAlign:'text-align'
  };
  Object.keys(responsiveStyles).forEach(function(rid){
    var scopes=responsiveStyles[rid]||{};
    Object.keys(scopes).forEach(function(scope){
      var decl=[];
      Object.keys(scopes[scope]||{}).forEach(function(prop){
        if(names[prop])decl.push(names[prop]+':'+scopes[scope][prop]);
      });
      if(!decl.length)return;
      var rule='[data-gpe-rid="'+rid+'"]{'+decl.join(';')+'}';
      var media=responsiveMedia(scope);
      css.push(media?'@media '+media+'{'+rule+'}':rule);
    });
  });
  style.textContent=css.join('\n');
  style.setAttribute('data-gpe-responsive-config',JSON.stringify(responsiveStyles));
}

function applyResponsiveStyle(prop,value){
  if(!selected)return;
  var scope=$('gpeStyleScope').value||'all';
  if(scope==='all'){
    selected.style[prop]=value;
    snap();
    return;
  }
  var rid=responsiveRid(selected);
  responsiveStyles[rid]=responsiveStyles[rid]||{};
  responsiveStyles[rid][scope]=responsiveStyles[rid][scope]||{};
  responsiveStyles[rid][scope][prop]=value;
  renderResponsiveStyles();
  snap();
}

function clearResponsiveStyle(){
  if(!selected)return;
  var scope=$('gpeStyleScope').value||'all';
  if(scope==='all'){
    selected.removeAttribute('style');
  }else{
    var rid=selected.getAttribute('data-gpe-rid');
    if(rid&&responsiveStyles[rid]){
      delete responsiveStyles[rid][scope];
      if(!Object.keys(responsiveStyles[rid]).length)delete responsiveStyles[rid];
      renderResponsiveStyles();
    }
  }
  afterChange();
}

function revealChooserSections(){
  each(root.querySelectorAll('.chooser > .answer > section[data-option]'),function(s){
    s.hidden=false;
  });
}

function containerForInsertion(){
  if(!selected||!root.contains(selected))return null;
  return selected.matches('div,section,article,aside,main,ul,ol,details,form,table,header,footer,nav')?selected:null;
}

function insertAtSelection(el){
  var container=containerForInsertion();
  if(container){
    container.appendChild(el);
    return true;
  }

  function cleanCopiedElement(el){
    [el].concat(Array.prototype.slice.call(el.querySelectorAll('*'))).forEach(function(n){
      Array.prototype.slice.call(n.attributes).forEach(function(a){
        if(a.name.indexOf('data-gpe-')===0||a.name==='contenteditable'||a.name==='data-gpe-sel')n.removeAttribute(a.name);
      });
      n.removeAttribute('id');
    });
    return el;
  }

  function copySelectedElement(){
    if(!selected||selected.tagName==='MAIN')return say('Selecione um elemento para copiar.');
    var html=cleanCopiedElement(selected.cloneNode(true)).outerHTML;
    try{
      window.localStorage.setItem(COPY_KEY,JSON.stringify({
        html:html,
        page:PAGE,
        createdAt:Date.now()
      }));
      say('Elemento copiado. Vá para outra página e clique em Colar elemento.');
    }catch(e){
      fail(e);
    }
  }

  function pasteCopiedElement(){
    var raw;
    try{
      raw=window.localStorage.getItem(COPY_KEY);
    }catch(e){
      fail(e);
      return;
    }
    if(!raw)return say('Copie um elemento antes de colar.');
    var data;
    try{
      data=JSON.parse(raw);
    }catch(e){
      return say('O elemento copiado não é válido.');
    }
    var template=document.createElement('template');
    template.innerHTML=data.html||'';
    var el=template.content.firstElementChild;
    if(!el)return say('O elemento copiado não é válido.');
    cleanCopiedElement(el);
    if(!insertAtSelection(el)){
      mainEl().appendChild(el);
    }
    snap();
    select(el,true);
    el.scrollIntoView({behavior:'smooth',block:'center'});
    say('Elemento colado.'+(data.page&&data.page!==PAGE?' (de outra página)':''));
  }

  on('gpeCopy','click',copySelectedElement);
  on('gpePaste','click',pasteCopiedElement);
  if(selected&&selected.parentNode&&root.contains(selected.parentNode)){
    selected.parentNode.insertBefore(el,selected.nextSibling);
    return true;
  }
  return false;
}

function previewSrcdoc(){
  var links=[],styles=[];
  each(document.querySelectorAll('link[rel="stylesheet"]'),function(link){
    links.push('<link rel="stylesheet" href="'+link.href+'">');
  });
  each(document.head.querySelectorAll('style'),function(style){
    styles.push('<style>'+style.textContent+'</style>');
  });
  return '<!doctype html><html lang="pt-BR"><head><meta charset="UTF-8">'+
    '<meta name="viewport" content="width=device-width,initial-scale=1">'+
    links.join('')+styles.join('')+
    '</head><body><div id="gp-root">'+root.innerHTML+
    '</div><script src="/scriptGuia.js"></script></body></html>';
}

function setPreviewMode(mode){
  var widths={desktop:'1200px',tablet:'768px',mobile:'375px'};
  var frame=$('gpePreviewFrame');
  frame.style.width=widths[mode]||widths.desktop;
  frame.style.maxWidth='none';
  frame.setAttribute('data-preview',mode);
  each(document.querySelectorAll('#gpePreviewModal [data-preview]'),function(b){
    b.classList.toggle('on',b.getAttribute('data-preview')===mode);
  });
}

function openPreview(){
  var modal=$('gpePreviewModal');
  var frame=$('gpePreviewFrame');
  frame.setAttribute('srcdoc',previewSrcdoc());
  modal.hidden=false;
  setPreviewMode('desktop');
}

function closePreview(){
  var modal=$('gpePreviewModal');
  var frame=$('gpePreviewFrame');
  modal.hidden=true;
  frame.removeAttribute('srcdoc');
}

document.addEventListener('click',function(e){
  var t=e.target;
  if(!t||!t.closest)return;
  if(t.closest('#gpePreview')){
    openPreview();
  }else if(t.closest('#gpePreviewClose')){
    closePreview();
  }else{
    var mode=t.closest('#gpePreviewModal [data-preview]');
    if(mode)setPreviewMode(mode.getAttribute('data-preview'));
  }
});

document.addEventListener('keydown',function(e){
  if(e.key==='Escape'&&$('gpePreviewModal')&&!$('gpePreviewModal').hidden){
    closePreview();
  }
});

function gotoHist(i){
  if(i<0||i>=hist.length)return;
  deselect();
  hi=i;
  root.innerHTML=hist[i];
  prepDom();
  document.dispatchEvent(new Event('gp:conteudo'));
  refreshUndo();
  renderElPane();
}

function isDirty(){
  commit();
  return hist[hi]!==baseline;
}

/* ---------- Seleção ---------- */

function mainTextNode(el){
  var best=null;
  for(var n=el.firstChild;n;n=n.nextSibling){
    if(n.nodeType===3&&n.nodeValue.trim()){
      if(!best||n.nodeValue.length>best.nodeValue.length)best=n;
    }
  }
  return best;
}

function isFieldMode(el){
  var t=el.tagName;
  if(t==='SUMMARY'||t==='LABEL'||t==='BUTTON')return !!mainTextNode(el);
  if(t==='A')return !!el.querySelector('*')&&!!mainTextNode(el);
  return false;
}

function canInline(el){
  if(NOCE.indexOf(el.tagName)>-1||isFieldMode(el)||el.matches(BLOCKED))return false;
  return !el.querySelector('div,section,ul,ol,table,form,details,img,iframe,input,button,h1,h2,h3,h4,h5,h6,p,summary,label');
}

function pick(t){
  if(!t||!root.contains(t)||t===root)return null;
  var im=t.closest('img');
  if(im)return im;
  var em=t.closest('.gp-embed');
  if(em)return em;
  var a=t.closest('a');
  if(a&&root.contains(a)&&!a.querySelector('h1,h2,h3,h4,h5,h6,p,div,section'))return a;
  var x=t.closest(TEXTY);
  if(x&&root.contains(x)&&x!==root)return x;
  if(a&&root.contains(a))return a;
  return t;
}

function describe(el){
  var t=el.tagName,n;
  if(t==='IMG')n='Imagem';
  else if(el.classList.contains('gp-embed'))n='Incorporação';
  else if(/^H[1-6]$/.test(t))n='Título';
  else if(t==='P')n='Texto';
  else if(t==='A')n=el.classList.contains('btn')?'Botão (link)':'Link';
  else if(t==='BUTTON')n='Botão';
  else if(t==='SUMMARY')n='Título de grupo recolhível';
  else if(t==='DETAILS')n='Grupo recolhível';
  else if(t==='LABEL')n='Item';
  else if(t==='HR')n='Divisor';
  else if(el.hasAttribute('data-gp-section'))n='Seção';
  else if(el.classList.contains('gp-col'))n='Coluna';
  else n='Elemento ('+t.toLowerCase()+')';
  var s=(el.textContent||'').replace(/\s+/g,' ').trim().slice(0,40);
  return n+(s&&t!=='IMG'?': '+s:'');
}

function placeCaret(x,y){
  try{
    var r=null;
    if(document.caretRangeFromPoint){
      r=document.caretRangeFromPoint(x,y);
    }else if(document.caretPositionFromPoint){
      var p=document.caretPositionFromPoint(x,y);
      if(p){r=document.createRange();r.setStart(p.offsetNode,p.offset);r.collapse(true);}
    }
    if(r){var s=window.getSelection();s.removeAllRanges();s.addRange(r);}
  }catch(e){}
}

function setHover(el){
  if(el===selected)el=null;
  if(hoverEl===el)return;
  if(hoverEl)hoverEl.removeAttribute('data-gpe-hover');
  hoverEl=el;
  if(hoverEl)hoverEl.setAttribute('data-gpe-hover','1');
}

function select(el,keepTab,ev){
  if(el===selected)return;
  setHover(null);
  deselect();
  selected=el;
  el.setAttribute('data-gpe-sel','1');
  if(canInline(el)){
    el.setAttribute('contenteditable','true');
    try{el.focus({preventScroll:true});}catch(e){el.focus();}
    if(ev)placeCaret(ev.clientX,ev.clientY);
  }
  renderElPane();
  if(!keepTab)showTab('el');
}

function deselect(){
  if(selected){
    clearTimeout(typingTimer);
    snap();
    selected.removeAttribute('data-gpe-sel');
    selected.removeAttribute('contenteditable');
    selected=null;
  }
  lastRange=null;
  fieldNode=null;
  renderElPane();
}

function afterChange(){
  snap();
  renderElPane();
}

/* ---------- Painel: abas ---------- */

function showTab(name){
  each(document.querySelectorAll('#gpePanel [data-tab]'),function(b){
    b.classList.toggle('on',b.getAttribute('data-tab')===name);
  });
  each(document.querySelectorAll('#gpePanel [data-pane]'),function(p){
    p.hidden=p.getAttribute('data-pane')!==name;
  });
  if(name==='arq')loadFiles();
}

document.addEventListener('gp:editar',revealChooserSections);
document.addEventListener('gp:conteudo',revealChooserSections);
document.addEventListener('change',function(e){
  if(editing&&e.target&&e.target.closest&&e.target.closest('.chooser')){
    revealChooserSections();
  }
});

each(document.querySelectorAll('#gpePanel [data-tab]'),function(b){
  b.addEventListener('click',function(){showTab(b.getAttribute('data-tab'));});
});

function fillAnchors(){
  var s=$('gpeAnchors');
  s.innerHTML='';
  var o=document.createElement('option');
  o.value='';o.textContent='Escolher seção...';
  s.appendChild(o);
  each(root.querySelectorAll('[id]'),function(n){
    if(!n.id||!/^(SECTION|DIV|MAIN|HEADER|FOOTER)$/.test(n.tagName))return;
    var h=n.querySelector('h1,h2,h3');
    var txt=((h?h.textContent:n.textContent)||'').replace(/\s+/g,' ').trim().slice(0,28);
    var op=document.createElement('option');
    op.value=n.id;
    op.textContent='#'+n.id+(txt?' - '+txt:'');
    s.appendChild(op);
  });
}

function renderElPane(){
  var el=selected;
  $('gpeNone').hidden=!!el;
  $('gpeEl').hidden=!el;
  if(!el)return;
  populateFontOptions();

  $('gpeElName').textContent=describe(el);
  var sec=el.closest('[data-gp-section]');
  $('gpeParent').hidden=!(el.parentElement&&el.parentElement!==root);
  $('gpeSection').hidden=!sec||sec===el;

  var inline=canInline(el),field=isFieldMode(el);
  $('gpeTextBox').hidden=!inline;
  $('gpeFieldBox').hidden=!field;
  $('gpeTextFont').value='';
  if(field){
    fieldNode=mainTextNode(el);
    var v=fieldNode.nodeValue;
    fieldLead=v.match(/^\s*/)[0];
    fieldTrail=v.match(/\s*$/)[0];
    $('gpeFieldText').value=v.trim();
  }

  var isImg=el.tagName==='IMG';
  $('gpeImgBox').hidden=!isImg;
  if(isImg){
    $('gpeImgSrc').value=el.getAttribute('src')||'';
    $('gpeImgAlt').value=el.getAttribute('alt')||'';
    $('gpeImgW').value=(el.style.width||'').indexOf('%')>0?parseInt(el.style.width,10):'';
  }

  var carousel=el.tagName==='IMG'?el.closest('.gp-carousel'):null;
  $('gpeCarouselBox').hidden=!carousel;

  var isA=el.tagName==='A';
  $('gpeLinkBox').hidden=!isA;
  var wrap=!isA?el.closest('a'):null;
  $('gpeWrapLink').hidden=!(wrap&&root.contains(wrap));
  if(isA){
    $('gpeHref').value=el.getAttribute('href')||'';
    $('gpeTarget').value=el.getAttribute('target')==='_blank'?'_blank':'_self';
    fillAnchors();
  }

  var emb=el.classList.contains('gp-embed');
  $('gpeEmbedBox').hidden=!emb;
  if(emb){
    var f=el.querySelector('iframe');
    $('gpeEmbedEdit').value=f?(f.getAttribute('src')||''):'';
    $('gpeRatio').value=el.classList.contains('r43')?'r43':el.classList.contains('r1')?'r1':el.classList.contains('rtall')?'rtall':'';
  }

  var cs=getComputedStyle(el);
  $('gpeColor').value=toHex(cs.color,'#202020');
  $('gpeBg').value=toHex(cs.backgroundColor,'#ffffff');
  $('gpeSize').value=parseInt(cs.fontSize,10)||'';
  var font=(el.style.fontFamily||cs.fontFamily||'').replace(/['"]/g,'').split(',')[0].trim();
  $('gpeFont').value=font;
  $('gpeAlign').value=el.style.textAlign||'';

  $('gpeSecBox').hidden=!sec;
  if(sec){
    var band=sec.classList.contains('gp-band');
    $('gpeLayoutRow').hidden=!band;
    if(band){
      var cols=sec.querySelector('.gp-cols');
      var cls='c1';
      Object.keys(LAYOUTS).forEach(function(k){if(cols&&cols.classList.contains(k))cls=k;});
      $('gpeLayout').value=cls;
    }
    $('gpeSecBg').value=toHex(sec.style.backgroundColor||getComputedStyle(sec).backgroundColor,'#ffffff');
  }
}

/* ---------- Interação na página ---------- */

document.addEventListener('mousedown',function(e){
  if(!editing)return;
  var t=e.target;
  if(!(t instanceof Element)||t.closest(UI))return;
  if(selected&&selected.getAttribute('contenteditable')&&selected.contains(t))return;
  e.preventDefault();
},true);

document.addEventListener('click',function(e){
  if(!editing)return;
  var t=e.target;
  if(!(t instanceof Element)||t.closest(UI))return;
  e.preventDefault();
  e.stopPropagation();
  if(selected&&selected.getAttribute('contenteditable')&&selected.contains(t))return;
  var el=pick(t);
  if(el)select(el,false,e);
},true);

document.addEventListener('mouseover',function(e){
  if(!editing)return;
  var t=e.target;
  if(!(t instanceof Element)||t.closest(UI)){setHover(null);return;}
  setHover(pick(t));
});

root.addEventListener('keydown',function(e){
  if(!editing||!selected||!selected.getAttribute('contenteditable'))return;
  if(!selected.contains(e.target))return;
  if(e.key==='Enter'){
    e.preventDefault();
    if(!document.execCommand('insertLineBreak'))document.execCommand('insertHTML',false,'<br>');
  }
});

root.addEventListener('paste',function(e){
  if(!editing||!selected||!selected.getAttribute('contenteditable'))return;
  if(!selected.contains(e.target))return;
  e.preventDefault();
  var cd=e.clipboardData||window.clipboardData;
  var txt=cd?cd.getData('text/plain'):'';
  document.execCommand('insertText',false,txt);
});

root.addEventListener('input',function(){
  if(editing)snapSoon();
});

document.addEventListener('selectionchange',function(){
  if(!editing||!selected||!selected.getAttribute('contenteditable'))return;
  var s=window.getSelection();
  if(s.rangeCount&&s.anchorNode&&selected.contains(s.anchorNode)&&!s.isCollapsed){
    lastRange=s.getRangeAt(0).cloneRange();
  }
});

/* ---------- Texto ---------- */

each(document.querySelectorAll('#gpePanel [data-cmd]'),function(b){
  b.addEventListener('mousedown',function(e){e.preventDefault();});
  b.addEventListener('click',function(){
    if(!selected||!selected.getAttribute('contenteditable'))return say('Selecione um texto para formatar.');
    selected.focus();
    document.execCommand(b.getAttribute('data-cmd'),false,b.getAttribute('data-value')||null);
    snapSoon();
  });

  on('gpeTextFont','change',function(){
    if(!selected||!selected.getAttribute('contenteditable'))return say('Selecione um texto na página.');
    if(!lastRange)return say('Selecione primeiro o trecho do texto.');
    selected.focus();
    var s=window.getSelection();
    s.removeAllRanges();
    s.addRange(lastRange);
    var value=$('gpeTextFont').value;
    var tools=window.GP_FONT_TOOLS;
    if(tools&&tools.ensure&&value)tools.ensure(value);
    var font=value||getComputedStyle(selected).fontFamily;
    document.execCommand('fontName',false,font);
    snap();
  });
});

on('gpeInlineApply','click',function(){
  if(!selected||!selected.getAttribute('contenteditable'))return say('Selecione um texto na página.');
  var url=fixUrl($('gpeInlineUrl').value);
  if(!url)return say('Digite o endereço do link.');
  if(!lastRange)return say('Selecione primeiro o trecho do texto na página.');
  selected.focus();
  var s=window.getSelection();
  s.removeAllRanges();
  s.addRange(lastRange);
  document.execCommand('createLink',false,url);
  var tg=url.charAt(0)==='#'?'_self':$('gpeInlineTarget').value;
  each(selected.querySelectorAll('a'),function(a){
    if(a.getAttribute('href')===url||a.href===url)setTarget(a,tg);
  });
  snap();
  say('Link aplicado ao trecho.');
});

on('gpeInlineRemove','click',function(){
  if(!selected||!selected.getAttribute('contenteditable')||!lastRange)return say('Selecione o trecho com link.');
  selected.focus();
  var s=window.getSelection();
  s.removeAllRanges();
  s.addRange(lastRange);
  document.execCommand('unlink',false,null);
  snap();
});

on('gpeFieldText','input',function(){
  if(!selected||!fieldNode)return;
  fieldNode.nodeValue=fieldLead+$('gpeFieldText').value+fieldTrail;
  snapSoon();
});

function moveCarouselPhoto(direction){
  if(!selected||selected.tagName!=='IMG')return;
  var carousel=selected.closest('.gp-carousel');
  if(!carousel)return say('Selecione uma foto de um carrossel.');
  var target=direction==='prev'
    ?selected.previousElementSibling
    :selected.nextElementSibling;
  if(!target)return say(direction==='prev'?'Esta já é a primeira foto.':'Esta já é a última foto.');

  if(direction==='prev'){
    carousel.insertBefore(selected,target);
  }else{
    carousel.insertBefore(selected,target.nextSibling);
  }
  snap();
  say('Foto reorganizada no carrossel.');
}

on('gpeCarouselPrev','click',function(){moveCarouselPhoto('prev');});
on('gpeCarouselNext','click',function(){moveCarouselPhoto('next');});

/* ---------- Estrutura ---------- */

on('gpeParent','click',function(){
  if(!selected)return;
  var p=selected.parentElement;
  if(p&&p!==root&&root.contains(p))select(p,true);
});

on('gpeSection','click',function(){
  if(!selected)return;
  var s=selected.closest('[data-gp-section]');
  if(s)select(s,true);
});

on('gpeWrapLink','click',function(){
  if(!selected)return;
  var a=selected.closest('a');
  if(a&&root.contains(a))select(a,true);
});

on('gpeBefore','click',function(){
  if(!selected)return;
  var p=selected.previousElementSibling;
  if(p){selected.parentNode.insertBefore(selected,p);afterChange();}
  else say('Este já é o primeiro.');
});

on('gpeAfter','click',function(){
  if(!selected)return;
  var n=selected.nextElementSibling;
  if(n){selected.parentNode.insertBefore(n,selected);afterChange();}
  else say('Este já é o último.');
});

on('gpeDup','click',function(){
  if(!selected||selected.tagName==='MAIN')return;
  var src=selected,c=src.cloneNode(true);
  [c].concat(Array.prototype.slice.call(c.querySelectorAll('*'))).forEach(function(n){
    n.removeAttribute('data-gpe-sel');
    n.removeAttribute('data-gpe-hover');
    n.removeAttribute('contenteditable');
    n.removeAttribute('id');
  });
  src.parentNode.insertBefore(c,src.nextSibling);
  select(c,true);
  snap();
  renderElPane();
  say('Elemento duplicado.');
});

on('gpeDel','click',function(){
  if(!selected||selected.tagName==='MAIN')return;
  var el=selected;
  var option=el.getAttribute('data-option');
  var chooser=el.closest('.chooser');
  var selectorItem=false;
  deselect();
  el.parentNode.removeChild(el);
  if(option&&chooser){
    var detail={ option:option, chooser:chooser, removed:false };
    document.dispatchEvent(new CustomEvent('gp:selector-section-deleted',{
      detail:detail
    }));
    selectorItem=detail.removed;
  }
  snap();
  say(selectorItem
    ?'Item removido do seletor e da seção correspondente.'
    :'Elemento excluído. Use Desfazer para recuperar.');
});

/* ---------- Aparência ---------- */

on('gpeColor','change',function(){applyResponsiveStyle('color',$('gpeColor').value);});
on('gpeBg','change',function(){applyResponsiveStyle('backgroundColor',$('gpeBg').value);});
on('gpeSize','change',function(){
  if(!selected)return;
  var n=Number($('gpeSize').value);
  if(n)applyResponsiveStyle('fontSize',Math.max(8,Math.min(120,n))+'px');
});
on('gpeFont','change',function(){
  applyFontFamily($('gpeFont').value);
});
on('gpeAlign','change',function(){applyResponsiveStyle('textAlign',$('gpeAlign').value);});
on('gpeClearStyle','click',clearResponsiveStyle);

/* ---------- Imagem ---------- */

on('gpeImgSrc','change',function(){
  if(!selected||selected.tagName!=='IMG')return;
  var u=fixUrl($('gpeImgSrc').value);
  if(u){selected.setAttribute('src',u);snap();}
});
on('gpeImgAlt','input',function(){
  if(!selected||selected.tagName!=='IMG')return;
  selected.setAttribute('alt',$('gpeImgAlt').value);
  snapSoon();
});
on('gpeImgW','change',function(){
  if(!selected||selected.tagName!=='IMG')return;
  var n=Number($('gpeImgW').value);
  selected.style.width=(n>=5&&n<=100)?n+'%':'';
  snap();
});
on('gpeImgUp','click',function(){
  var img=selected;
  if(!img||img.tagName!=='IMG')return;
  pickFiles('image/*',false).then(function(f){
    if(!f.length)return null;
    return upload(f[0]);
  }).then(function(r){
    if(!r)return;
    if(!r.imagem)throw new Error('O arquivo escolhido não é uma imagem.');
    img.setAttribute('src',r.urlImagem);
    snap();
    if(selected===img)renderElPane();
    say('Imagem enviada.'+(r.aviso?' '+r.aviso:''));
  }).catch(fail);
});

/* ---------- Link ---------- */

function applyHref(v){
  if(!selected||selected.tagName!=='A')return;
  var u=fixUrl(v);
  selected.setAttribute('href',u);
  if(u.charAt(0)==='#'){
    setTarget(selected,'_self');
  }else{
    var tg=$('gpeTarget').value;
    setTarget(selected,tg);
  }
  $('gpeHref').value=u;
  snap();
}

on('gpeHref','change',function(){applyHref($('gpeHref').value);});

on('gpeAnchors','change',function(){
  var id=$('gpeAnchors').value;
  if(!id)return;
  applyHref('#'+id);
  $('gpeAnchors').value='';
});

on('gpeTarget','change',function(){
  if(!selected||selected.tagName!=='A')return;
  setTarget(selected,$('gpeTarget').value);
  snap();
});

on('gpeLinkUp','click',function(){
  var a=selected;
  if(!a||a.tagName!=='A')return;
  pickFiles(cfg.accept,false).then(function(f){
    if(!f.length)return null;
    return upload(f[0]);
  }).then(function(r){
    if(!r)return;
    a.setAttribute('href',r.urlArquivo);
    setTarget(a,'_self');
    snap();
    if(selected===a)renderElPane();
    say('Arquivo enviado e vinculado ao link.'+(r.aviso?' '+r.aviso:''));
  }).catch(fail);
});

/* ---------- Incorporação ---------- */

function normalizeEmbed(v){
  v=String(v||'').trim();
  if(!v)return '';
  var m=v.match(/<iframe[^>]*\ssrc=["']([^"']+)["']/i);
  if(m)v=m[1];
  v=v.replace(/&amp;/g,'&');
  if(v.indexOf('//')===0)v='https:'+v;
  if(!/^https:\/\//i.test(v))return '';
  if(/^https:\/\/sites\.google\.com(?:\/|$)/i.test(v))return '';
  var y=v.match(/(?:youtube\.com\/watch\?(?:[^#]*&)?v=|youtu\.be\/|youtube\.com\/shorts\/)([\w-]{6,})/i);
  if(y)return 'https://www.youtube.com/embed/'+y[1];
  var d=v.match(/drive\.google\.com\/file\/d\/([^\/?#]+)/i);
  if(d)return 'https://drive.google.com/file/d/'+d[1]+'/preview';
  var g=v.match(/^(https:\/\/docs\.google\.com\/(?:document|spreadsheets|presentation)\/d\/[^\/?#]+)\/(?:edit|view)/i);
  if(g)return g[1]+'/preview';
  return v;
}

function embedBlock(url){
  var d=document.createElement('div');
  d.className='gp-embed';
  var f=document.createElement('iframe');
  f.setAttribute('src',url);
  f.setAttribute('loading','lazy');
  f.setAttribute('title','Conteúdo incorporado');
  f.setAttribute('allowfullscreen','');
  f.setAttribute('allow','fullscreen; autoplay; encrypted-media; picture-in-picture');
  d.appendChild(f);
  return d;
}

on('gpeEmbedGo','click',function(){
  var original=$('gpeEmbedIn').value;
  if(/https:\/\/sites\.google\.com/i.test(original)){
    return say('Páginas do Google Sites não podem ser incorporadas. Insira o endereço como link em um botão ou texto.');
  }
  var u=normalizeEmbed(original);
  if(!u)return say('Endereço inválido. Use um link HTTPS ou código de incorporação.');
  placeBlock(embedBlock(u));
  $('gpeEmbedIn').value='';
});

on('gpeEmbedApply','click',function(){
  if(!selected || !selected.classList.contains('gp-embed')) return;
  var valor = $('gpeEmbedEdit').value.trim();
  if(/https:\/\/sites\.google\.com(?:\/|$)/i.test(valor)){
    return say('O Google Sites não permite incorporar suas páginas dentro de outro iframe. Use um link para abrir a página em uma nova aba.');
  }
  var u = normalizeEmbed(valor);
  if(!u){
    return say('Endereço inválido. Use um link https:// ou um código de incorporação válido.');
  }
  var f = selected.querySelector('iframe');
  if(f){
    f.setAttribute('src', u);
    snap();
    say('Incorporação atualizada.');
  }
});

on('gpeRatio','change',function(){
  if(!selected||!selected.classList.contains('gp-embed'))return;
  ['r43','r1','rtall'].forEach(function(c){selected.classList.remove(c);});
  var v=$('gpeRatio').value;
  if(v)selected.classList.add(v);
  snap();
});

/* ---------- Seção ---------- */

function makeSection(layout,filler){
  var n=LAYOUTS[layout]||1;
  var sec=document.createElement('section');
  sec.className='gp-band';
  sec.setAttribute('data-gp-section','');
  sec.id='secao-'+Math.random().toString(36).slice(2,7);
  var wrap=document.createElement('div');
  wrap.className='wrap';
  var cols=document.createElement('div');
  cols.className='gp-cols '+layout;
  for(var i=0;i<n;i++){
    var c=document.createElement('div');
    c.className='gp-col';
    if(filler){
      c.appendChild(mk('<h2>'+(i===0?'Novo título':'Outro título')+'</h2>'));
      c.appendChild(mk('<p>Escreva seu texto aqui.</p>'));
    }
    cols.appendChild(c);
  }
  wrap.appendChild(cols);
  sec.appendChild(wrap);
  return sec;
}

function mainEl(){return document.getElementById('conteudo')||root;}

function insertSection(layout){
  var sec=makeSection(layout,true);
  if(!insertAtSelection(sec)){
    var ref=selected?selected.closest('[data-gp-section]'):null;
    if(ref&&ref.parentNode)ref.parentNode.insertBefore(sec,ref.nextSibling);
    else mainEl().appendChild(sec);
  }
  snap();
  select(sec,true);
  sec.scrollIntoView({behavior:'smooth',block:'center'});
  say('Seção inserida.');
}

function setLayout(sec,layout){
  var cols=sec.querySelector('.gp-cols');
  if(!cols)return;
  var n=LAYOUTS[layout]||1;
  var list=Array.prototype.slice.call(cols.children).filter(function(c){return c.classList.contains('gp-col');});
  while(list.length<n){
    var c=document.createElement('div');
    c.className='gp-col';
    c.appendChild(mk('<p>Escreva seu texto aqui.</p>'));
    cols.appendChild(c);
    list.push(c);
  }
  while(list.length>n){
    var x=list.pop();
    var last=list[list.length-1];
    while(x.firstChild)last.appendChild(x.firstChild);
    cols.removeChild(x);
  }
  Object.keys(LAYOUTS).forEach(function(k){cols.classList.remove(k);});
  cols.classList.add(layout);
}

on('gpeLayout','change',function(){
  if(!selected)return;
  var sec=selected.closest('[data-gp-section]');
  if(!sec)return;
  var layout=$('gpeLayout').value;
  deselect();
  setLayout(sec,layout);
  snap();
  select(sec,true);
});

on('gpeSecBg','change',function(){
  if(!selected)return;
  var sec=selected.closest('[data-gp-section]');
  if(sec){sec.style.backgroundColor=$('gpeSecBg').value;snap();}
});

on('gpeSecImg','click',function(){
  if(!selected)return;
  var sec=selected.closest('[data-gp-section]');
  if(!sec)return;
  pickFiles('image/*',false).then(function(f){
    if(!f.length)return null;
    return upload(f[0]);
  }).then(function(r){
    if(!r)return;
    if(!r.imagem)throw new Error('O arquivo escolhido não é uma imagem.');
    sec.style.backgroundImage='url("'+r.urlImagem+'")';
    sec.style.backgroundSize='cover';
    sec.style.backgroundPosition='center';
    snap();
    say('Imagem de fundo aplicada.');
  }).catch(fail);
});

on('gpeSecClear','click',function(){
  if(!selected)return;
  var sec=selected.closest('[data-gp-section]');
  if(!sec)return;
  sec.style.backgroundColor='';
  sec.style.backgroundImage='';
  sec.style.backgroundSize='';
  sec.style.backgroundPosition='';
  afterChange();
});

/* ---------- Inserir blocos ---------- */

function placeBlock(el){
  var col=null,after=null;
  if(insertAtSelection(el)) {
    snap();
    select(el,true);
    el.scrollIntoView({behavior:'smooth',block:'center'});
    return;
  }
  if(selected){
    col=selected.closest('.gp-col');
    if(col){
      if(selected!==col){
        after=selected;
        while(after.parentNode!==col)after=after.parentNode;
      }
    }else if(selected.classList.contains('gp-band')){
      col=selected.querySelector('.gp-col');
    }
  }
  if(col){
    col.insertBefore(el,after?after.nextSibling:null);
  }else{
    var sec=makeSection('c1',false);
    sec.querySelector('.gp-col').appendChild(el);
    var ref=selected?selected.closest('[data-gp-section]'):null;
    if(ref&&ref.parentNode)ref.parentNode.insertBefore(sec,ref.nextSibling);
    else mainEl().appendChild(sec);
  }
  snap();
  select(el,true);
  el.scrollIntoView({behavior:'smooth',block:'center'});
}

function imgEl(r){
  var i=document.createElement('img');
  i.className='gp-img';
  i.setAttribute('src',r.urlImagem);
  i.setAttribute('alt','');
  return i;
}

function fileBlock(r){
  var ext=(r.nome.split('.').pop()||'ARQ').toUpperCase().slice(0,4);
  var a=document.createElement('a');
  a.className='gp-file';
  a.setAttribute('href',r.urlArquivo);
  a.setAttribute('target','_self');
  var t=document.createElement('span');
  t.className='gp-tag';
  t.textContent=ext;
  var n=document.createElement('span');
  n.textContent=r.nome;
  a.appendChild(t);
  a.appendChild(n);
  return a;
}

var BLOCKS={
  titulo:function(){return mk('<h2>Novo título</h2>');},
  texto:function(){return mk('<p>Escreva seu texto aqui.</p>');},
  botao:function(){return mk('<a class="btn" href="#topo">Texto do botão</a>');},
  divisor:function(){return mk('<hr class="gp-hr">');},
  grupo:function(){return mk('<details open><summary>Título do grupo</summary><p>Conteúdo do grupo recolhível.</p></details>');}
};

async function addImages(files,carousel){
  if(!files.length)return;
  var imgs=[];
  for(var i=0;i<files.length;i++){
    var r=await upload(files[i]);
    if(!r.imagem)throw new Error('O arquivo "'+r.nome+'" não é uma imagem.');
    imgs.push(imgEl(r));
  }
  if(carousel){
    var d=document.createElement('div');
    d.className='gp-carousel';
    imgs.forEach(function(im){d.appendChild(im);});
    placeBlock(d);
  }else{
    placeBlock(imgs[0]);
  }
  say('Conteúdo inserido.');
}

async function addFile(files){
  if(!files.length)return;
  var r=await upload(files[0]);
  placeBlock(r.imagem?imgEl(r):fileBlock(r));
  say('Arquivo inserido.'+(r.aviso?' '+r.aviso:''));
}

function insertBlock(k){
  if(k!=='carrossel')$('gpeCarouselSource').hidden=true;
  if(k==='imagem'){pickFiles('image/*',false).then(function(f){return addImages(f,false);}).catch(fail);return;}
  if(k==='carrossel'){
    $('gpeCarouselSource').hidden=false;
    say('Escolha de onde vêm as fotos do carrossel.');
    return;
  }
  if(k==='arquivo'){pickFiles(cfg.accept,false).then(addFile).catch(fail);return;}
  var fn=BLOCKS[k];
  if(fn)placeBlock(fn());
}

on('gpeCarouselPc','click',function(){
  $('gpeCarouselSource').hidden=true;
  pickFiles('image/*',true).then(function(f){return addImages(f,true);}).catch(fail);
});

on('gpeCarouselLibrary','click',function(){
  $('gpeCarouselSource').hidden=true;
  showTab('arq');
  loadFiles();
  say('Marque as fotos e clique em Criar carrossel com fotos marcadas.');
});

each(document.querySelectorAll('#gpePanel [data-sec]'),function(b){
  b.addEventListener('click',function(){insertSection(b.getAttribute('data-sec'));});
});
each(document.querySelectorAll('#gpePanel [data-blk]'),function(b){
  b.addEventListener('click',function(){insertBlock(b.getAttribute('data-blk'));});
});

/* ---------- Upload e biblioteca ---------- */

function pickFiles(accept,multiple){
  return new Promise(function(resolve){
    var i=document.createElement('input');
    i.type='file';
    if(accept)i.accept=accept;
    i.multiple=!!multiple;
    i.style.display='none';
    i.addEventListener('change',function(){
      resolve(Array.prototype.slice.call(i.files||[]));
      if(i.parentNode)i.parentNode.removeChild(i);
    });
    $('gpePanel').appendChild(i);
    i.click();
  });
}

function readB64(file){
  return new Promise(function(resolve,reject){
    var r=new FileReader();
    r.onload=function(){var s=String(r.result);resolve(s.slice(s.indexOf(',')+1));};
    r.onerror=function(){reject(new Error('Não foi possível ler o arquivo.'));};
    r.readAsDataURL(file);
  });
}

async function upload(file){
  var ext=(file.name.split('.').pop()||'').toLowerCase();
  if(cfg.extensoes.indexOf(ext)<0)throw new Error('Tipo de arquivo não permitido: .'+ext);
  if(file.size>cfg.limiteMB*1048576)throw new Error('Arquivo maior que '+cfg.limiteMB+' MB: '+file.name);
  say('Enviando '+file.name+'...');
  var b64=await readB64(file);
  var r=await call('enviarArquivo',file.name,file.type||'',b64);
  say('Arquivo enviado: '+r.nome+(r.aviso?'. '+r.aviso:''));
  return r;
}

function useFile(f){
  var el=selected;
  if(el&&el.tagName==='IMG'){
    if(!f.imagem)return say('Selecione um link ou botão para usar este arquivo.');
    el.setAttribute('src',f.urlImagem);
    afterChange();
    return;
  }
  if(el&&el.tagName==='A'){
    el.setAttribute('href',f.urlArquivo);
    setTarget(el,'_self');
    afterChange();
    return;
  }
  placeBlock(f.imagem?imgEl(f):fileBlock(f));
}

async function loadFiles(){
  var box=$('gpeFiles');
  box.textContent='Carregando...';
  try{
    var list=await call('listarArquivos');
    fileCatalog=list;
    box.textContent='';
    if(!list.length){box.textContent='Nenhum arquivo enviado ainda.';return;}
    list.forEach(function(f){
      var row=document.createElement('div');
      row.className='gpe-file';
      if(f.imagem){
        var im=document.createElement('img');
        im.src=f.urlImagem;
        im.alt='';
        row.appendChild(im);
      }else{
        var t=document.createElement('div');
        t.className='t';
        t.textContent=(f.nome.split('.').pop()||'ARQ').toUpperCase().slice(0,4);
        row.appendChild(t);
      }
      var n=document.createElement('div');
      n.className='n';
      n.textContent=f.nome;
      n.title=f.nome;
      row.appendChild(n);
      if(f.imagem){
        var check=document.createElement('input');
        check.type='checkbox';
        check.checked=!!carouselFileIds[f.id];
        check.setAttribute('aria-label','Marcar '+f.nome+' para o carrossel');
        check.addEventListener('change',function(){
          if(check.checked)carouselFileIds[f.id]=true;
          else delete carouselFileIds[f.id];
        });
        row.appendChild(check);
      }
      var b=document.createElement('button');
      b.type='button';
      b.textContent='Usar';
      b.addEventListener('click',function(){useFile(f);});
      row.appendChild(b);
      box.appendChild(row);
    });
  }catch(e){
    box.textContent='';
    fail(e);
  }

}

function createCarousel(files){
  if(!files.length)return say('Selecione pelo menos uma foto.');
  var carousel=document.createElement('div');
  carousel.className='gp-carousel';
  files.forEach(function(f){
    if(!f.imagem)return;
    carousel.appendChild(imgEl(f));
  });
  if(!carousel.children.length)return say('Nenhuma foto válida foi selecionada.');
  placeBlock(carousel);
  say('Carrossel criado.');
}

on('gpeCarouselFromFiles','click',function(){
  var files=fileCatalog.filter(function(f){
    return f.imagem&&carouselFileIds[f.id];
  });
  createCarousel(files);
});

on('gpeCarouselUpload','click',function(){
  pickFiles('image/*',true).then(async function(files){
    if(!files.length)return;
    var uploaded=[];
    for(var i=0;i<files.length;i++)uploaded.push(await upload(files[i]));
    createCarousel(uploaded);
    await loadFiles();
  }).catch(fail);
});

on('gpeUpAny','click',function(){
  pickFiles(cfg.accept,true).then(async function(files){
    for(var i=0;i<files.length;i++)await upload(files[i]);
    if(files.length)await loadFiles();
  }).catch(fail);
});
on('gpeRefresh','click',function(){loadFiles();});

/* ---------- Barra superior ---------- */

function ask(msg,label,fn){
  $('gpeConfirmMsg').textContent=msg;
  $('gpeYes').textContent=label;
  pending=fn;
  $('gpeConfirm').hidden=false;
}

on('gpeYes','click',function(){
  $('gpeConfirm').hidden=true;
  var f=pending;
  pending=null;
  if(f)f();
});
on('gpeNo','click',function(){
  $('gpeConfirm').hidden=true;
  pending=null;
});

on('gpeUndo','click',function(){commit();if(hi>0)gotoHist(hi-1);});
on('gpeRedo','click',function(){if(hi<hist.length-1)gotoHist(hi+1);});
on('gpeTogglePanel','click',function(){document.body.classList.toggle('gpe-panel');});


var publishing = false;

function doPublish() {
  if (publishing) return;

  commit();

  var html = cleanHTML();

  if (!html || !html.trim()) {
    say('Não há conteúdo para publicar.');
    return;
  }

  publishing = true;
  $('gpePublish').disabled = true;
  say('Enviando alterações para publicação...');

  call('salvarGuia', PAGE, html)
    .then(function(r) {
      if (!r) {
        throw new Error('O servidor não retornou uma confirmação.');
      }

      if (r.erro) {
        throw new Error(r.erro);
      }

      if (r.sucesso === false) {
        throw new Error(r.mensagem || 'O servidor recusou a publicação.');
      }

      baseline = html;

      say(
        r.mensagem ||
        'Alterações salvas com sucesso!'
      );

      console.log('Publicação concluída:', {
        pagina: PAGE,
        resposta: r,
        tamanhoHTML: html.length
      });
    })
    .catch(function(e) {
      console.error('Erro ao publicar:', e);
      say('Falha na publicação: ' + (e.message || e));
    })
    .finally(function() {
      publishing = false;
      $('gpePublish').disabled = false;
    });
}


on('gpePublish','click',function(){
  commit();
  ask('Publicar as alterações desta página para todos os visitantes?','Sim, publicar',doPublish);
});

on('gpeReset','click',function(){
  ask('Apagar o conteúdo salvo desta página e voltar ao original do código?','Sim, restaurar',function(){
    call('restaurarGuia',PAGE).then(function(r){say(r&&r.mensagem?r.mensagem:'Restaurado.');}).catch(fail);
  });
});

on('gpeExit','click',function(){
  if(isDirty()){
    ask('Existem alterações não publicadas. Sair mesmo assim?','Sair sem publicar',function(){setEditing(false);});
  }else{
    setEditing(false);
  }
});

function setEditing(on_,initialTab){
  if(on_===editing){
    if(on_&&initialTab)showTab(initialTab);
    return;
  }
  if(on_){
    editing=true;
    document.dispatchEvent(new Event('gp:editar'));
    prepDom();
    hist=[];hi=-1;
    snap();
    baseline=hist[hi];
    document.body.classList.add('gpe-on','gpe-panel');
    $('gpeLaunchers').style.display='none';
    showTab(initialTab||'ins');
    say('Clique em um elemento da página para editá-lo.');
  }else{
    deselect();
    setHover(null);
    editing=false;
    each(root.querySelectorAll('details'),function(d){d.removeAttribute('open');});
    document.body.classList.remove('gpe-on','gpe-panel');
    $('gpeConfirm').hidden=true;
    $('gpeLaunchers').style.display=authorized?'flex':'none';
    say('');
  }
}

on('gpeLauncher','click',function(){if(authorized)setEditing(true,'ins');});
on('gpeUploadLauncher','click',function(){if(authorized)setEditing(true,'arq');});
on('gpeLogoutLauncher','click',function(){
  if(!window.GP_API)return;
  window.GP_API.logout().then(function(){
    authorized=false;
    setEditing(false);
    $('gpeLaunchers').style.display='none';
  });
});

function populatePagesNav(pages){
  var sel=$('gpePagesNav');
  if(!sel)return;
  var list=(pages&&pages.length)?pages:((window.GP_CONFIG&&window.GP_CONFIG.pages)||[]);
  sel.innerHTML='';
  list.forEach(function(p){
    var o=document.createElement('option');
    o.value=p.path;
    o.textContent=p.title;
    if(p.id===PAGE)o.selected=true;
    sel.appendChild(o);
  });
  sel.onchange=function(){
    if(!sel.value)return;
    var dest=sel.value+'?editar=1';
    if(isDirty()){
      ask('Existem alterações não publicadas. Trocar de página mesmo assim?','Trocar página',function(){
        window.location.assign(dest);
      });
    }else{
      window.location.assign(dest);
    }
  };
}

window.addEventListener('beforeunload',function(e){
  if(editing&&hist[hi]!==baseline){e.preventDefault();e.returnValue='';}
});

/* ---------- Início: carrega conteúdo salvo e permissão ---------- */

call('carregarGuia',PAGE).then(function(r){
  if(r.html&&!root.getAttribute('data-gp-hydrated')){
    root.innerHTML=r.html;
    root.setAttribute('data-gp-hydrated','1');
    document.dispatchEvent(new Event('gp:conteudo'));
  }
  populatePagesNav(r.paginasSite);
  if(r.autorizado){
    authorized=true;
    cfg.extensoes=r.extensoes||[];
    cfg.limiteMB=r.limiteMB||15;
    cfg.accept=cfg.extensoes.map(function(e){return '.'+e;}).join(',');
    $('gpeLaunchers').style.display='flex';
    if(new URLSearchParams(window.location.search).get('editar')==='1'){
      setEditing(true,'ins');
    }
  }
}).catch(function(e){
  if(window.console)console.error(e);
});

})();
