(function(){
'use strict';

var root=document.getElementById('gp-root');
if(!root)return;
var PAGE=document.body.getAttribute('data-gp-page')||'inicio';
var HAS_GS=!!window.GP_API;

function $(id){return document.getElementById(id);}
function each(l,f){Array.prototype.forEach.call(l,f);}
function editing(){return document.body.classList.contains('gpe-on');}
function esc(s) {
  return String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}
/* =====================================================================
   PARTE 1: recursos que rodam para todos os visitantes
   ===================================================================== */

document.documentElement.classList.add('gp-js');

/* Animações ao rolar */
var ANIMS={
  fadeup:[{opacity:0,transform:'translateY(32px)'},{opacity:1}],
  fade:[{opacity:0},{opacity:1}],
  left:[{opacity:0,transform:'translateX(-44px)'},{opacity:1}],
  right:[{opacity:0,transform:'translateX(44px)'},{opacity:1}],
  zoom:[{opacity:0,transform:'scale(.85)'},{opacity:1}],
  flip:[{opacity:0,transform:'perspective(600px) rotateX(-25deg)'},{opacity:1}]
};
var canAnim=!!(window.IntersectionObserver&&window.WeakSet&&Element.prototype.animate);
var played=canAnim?new WeakSet():null;
var io=null;

function play(el){
  if(played.has(el))return;
  played.add(el);
  var k=ANIMS[el.getAttribute('data-gp-anim')];
  if(!k)return;
  var d=parseFloat(el.getAttribute('data-gp-dur'));
  var dl=parseFloat(el.getAttribute('data-gp-delay'));
  el.animate(k,{
    duration:(isNaN(d)?0.7:d)*1000,
    delay:(isNaN(dl)?0:dl)*1000,
    easing:'cubic-bezier(.2,.7,.2,1)',
    fill:'both'
  });
}

if(canAnim){
  document.documentElement.classList.add('gp-anim');
  io=new IntersectionObserver(function(list){
    list.forEach(function(en){
      if(!en.isIntersecting)return;
      io.unobserve(en.target);
      play(en.target);
    });
  },{threshold:0.1});
}

function scanAnim(){
  if(!io)return;
  each(root.querySelectorAll('[data-gp-anim]'),function(el){
    if(!played.has(el))io.observe(el);
  });
}

/* Contagem regressiva */
function tickCd(){
  if(editing())return;
  each(document.querySelectorAll('.gp-countdown[data-gp-date]'),function(c){
    var t=new Date(c.getAttribute('data-gp-date')).getTime();
    if(isNaN(t))return;
    var d=Math.max(0,t-Date.now());
    var v={
      d:Math.floor(d/86400000),
      h:Math.floor((d%86400000)/3600000),
      m:Math.floor((d%3600000)/60000),
      s:Math.floor((d%60000)/1000)
    };
    each(c.querySelectorAll('[data-u]'),function(n){
      n.textContent=String(v[n.getAttribute('data-u')]);
    });
  });
}
setInterval(tickCd,1000);
tickCd();

/* Abas e galeria com ampliação */
document.addEventListener('click',function(e){
  if(editing())return;
  var t=e.target;
  if(!t||!t.closest)return;

  var b=t.closest('.gp-tabbar button');
  if(b){
    var box=b.closest('.gp-tabs');
    if(!box)return;
    var bs=Array.prototype.slice.call(b.parentNode.children);
    var ps=Array.prototype.filter.call(box.children,function(c){return c.classList.contains('gp-tabpane');});
    var i=bs.indexOf(b);
    bs.forEach(function(x,k){x.classList.toggle('on',k===i);});
    ps.forEach(function(x,k){x.classList.toggle('on',k===i);});
    return;
  }

  var im=t.closest('.gp-gallery img');
  if(im){
    var o=document.createElement('div');
    o.className='gp-lightbox';
    var big=document.createElement('img');
    big.src=im.currentSrc||im.src;
    big.alt=im.alt||'';
    o.appendChild(big);
    o.addEventListener('click',function(){if(o.parentNode)o.parentNode.removeChild(o);});
    document.body.appendChild(o);
  }
});

document.addEventListener('keydown',function(e){
  if(e.key!=='Escape')return;
  each(document.querySelectorAll('.gp-lightbox'),function(o){if(o.parentNode)o.parentNode.removeChild(o);});
});

/* Formulário de contato (envia e-mail pelo servidor) */
document.addEventListener('submit',function(e){
  var f=e.target;
  if(!f||!f.classList||!f.classList.contains('gp-form'))return;
  e.preventDefault();
  if(editing()||!HAS_GS)return;

  var msg=f.querySelector('.gp-form-msg');
  var btn=f.querySelector('button[type="submit"]');
  var campos=[];
  each(f.querySelectorAll('input,textarea,select'),function(i){
    var lab=i.closest('label');
    var nome='';
    if(lab){
      nome=Array.prototype.filter.call(lab.childNodes,function(n){return n.nodeType===3;})
        .map(function(n){return n.nodeValue;}).join(' ').replace(/\s+/g,' ').trim();
    }
    if(!nome)nome=i.getAttribute('name')||i.getAttribute('placeholder')||'Campo';
    campos.push({nome:nome,valor:(i.type==='checkbox')?(i.checked?'Sim':'Nao'):i.value});
  });

  if(btn)btn.disabled=true;
  if(msg)msg.textContent='Enviando...';

  window.GP_API.enviarFormulario(PAGE,f.getAttribute('data-titulo')||'Formulário',campos)
    .then(function(){
      if(msg)msg.textContent='Mensagem enviada. Obrigado!';
      f.reset();
      if(btn)btn.disabled=false;
    })
    .catch(function(er){
      if(msg)msg.textContent='Não foi possível enviar: '+(er&&er.message?er.message:'tente novamente.');
      if(btn)btn.disabled=false;
    });
});

document.addEventListener('gp:conteudo',scanAnim);
scanAnim();

/* Liga e desliga o monitor do editor conforme o modo de edição */
var timer=null;
new MutationObserver(function(){
  if(editing()&&!timer){timer=setInterval(tick,250);}
  if(!editing()&&timer){clearInterval(timer);timer=null;last=undefined;}
  scanAnim();
}).observe(document.body,{attributes:true,attributeFilter:['class']});

/* =====================================================================
   PARTE 2: painel de edição avançado (só roda no modo de edição)
   ===================================================================== */

var ui=false,last,mine=null,fields=[],groups=[],panes={},versLoaded=false;

function sel(){return root.querySelector('[data-gpe-sel]');}
function changed(){root.dispatchEvent(new Event('input',{bubbles:true}));}
function say(m){var s=$('gpeStatus');if(s)s.textContent=m||'';}

function rpc(name){
  var args=Array.prototype.slice.call(arguments,1);
  if(!window.GP_API||typeof window.GP_API[name]!=='function'){
    return Promise.reject(new Error('API indisponível: '+name));
  }
  return Promise.resolve(window.GP_API[name].apply(window.GP_API,args));
}

function toHex(v,fb){
  var m=String(v).match(/rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?/i);
  if(!m)return fb;
  if(m[4]!==undefined&&parseFloat(m[4])===0)return fb;
  return '#'+[m[1],m[2],m[3]].map(function(x){return ('0'+Number(x).toString(16)).slice(-2);}).join('');
}

function reselect(el){
  if(!el||!editing())return;
  last=undefined;
  el.dispatchEvent(new MouseEvent('click',{bubbles:true,cancelable:true,view:window}));
}

function stripSel(n){
  n.removeAttribute('data-gpe-sel');
  n.removeAttribute('data-gpe-hover');
  n.removeAttribute('contenteditable');
}

function cleanRoot(){
  var c=root.cloneNode(true);
  each(c.querySelectorAll('[data-gpe-sel],[data-gpe-hover],[contenteditable]'),stripSel);
  each(c.querySelectorAll('details[open]'),function(d){d.removeAttribute('open');});
  return c.innerHTML;
}

function elHtml(el){
  var c=el.cloneNode(true);
  stripSel(c);
  each(c.querySelectorAll('[data-gpe-sel],[data-gpe-hover],[contenteditable]'),stripSel);
  each(c.querySelectorAll('details[open]'),function(d){d.removeAttribute('open');});
  return c.outerHTML;
}

function safeHtml(h){
  return String(h)
    .replace(/<script[\s\S]*?<\/script>/gi,'')
    .replace(/\son[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi,'')
    .replace(/javascript:/gi,'');
}

function mkNode(html){
  var t=document.createElement('template');
  t.innerHTML=String(html).trim();
  return t.content.firstElementChild;
}

function setRoot(html){
  root.innerHTML=html;
  each(root.querySelectorAll('details'),function(d){d.open=true;});
  document.dispatchEvent(new Event('gp:conteudo'));
  changed();
  reselect(root.querySelector('[data-gp-section]')||root.firstElementChild);
}

function cssLen(v){
  v=String(v).trim();
  if(v==='')return '';
  if(/^-?\d*\.?\d+$/.test(v))return v+'px';
  if(/^-?\d*\.?\d+(px|%|vh|vw|rem|em|ch)$/.test(v)||v==='auto'||v==='fit-content')return v;
  return null;
}

function setLen(el,v,f){
  var r=cssLen(v);
  if(r===null){say('Valor inválido em "'+f.l+'". Use por exemplo 300, 50%, 20rem ou auto.');return;}
  el.style[f.p]=r;
}

/* ---------- Fontes ---------- */

var GF={'Roboto':'400;700','Open Sans':'400;700','Montserrat':'400;700','Poppins':'400;700','Lato':'400;700',
  'Nunito':'400;700','Raleway':'400;700','Quicksand':'400;700','Oswald':'400;700','Playfair Display':'400;700',
  'Merriweather':'400;700','Lora':'400;700','Fredoka':'400;700','Bebas Neue':''};
var SERIF={'Playfair Display':1,'Merriweather':1,'Lora':1};
var FONTMAP={
  'Arial':'Arial,Helvetica,sans-serif','Georgia':'Georgia,serif','Times New Roman':'"Times New Roman",Times,serif',
  'Courier New':'"Courier New",monospace','Verdana':'Verdana,sans-serif','Trebuchet MS':'"Trebuchet MS",sans-serif',
  'Tahoma':'Tahoma,sans-serif','Impact':'Impact,sans-serif'
};
Object.keys(GF).forEach(function(k){FONTMAP[k]='"'+k+'",'+(SERIF[k]?'serif':'sans-serif');});
window.GP_FONT_TOOLS={map:FONTMAP,ensure:ensureFont};

function ensureFont(name){
  if(GF[name]===undefined)return;
  if(root.querySelector('link[data-gp-font="'+name+'"]'))return;
  var l=document.createElement('link');
  l.rel='stylesheet';
  l.setAttribute('data-gp-font',name);
  l.href='https://fonts.googleapis.com/css2?family='+name.replace(/ /g,'+')+(GF[name]?':wght@'+GF[name]:'')+'&display=swap';
  root.insertBefore(l,root.firstChild);
}

/* ---------- Predefinições ---------- */

var SHADOW_T={'Leve':'0 1px 2px rgba(0,0,0,.4)','Média':'0 2px 8px rgba(0,0,0,.5)','Brilho amarelo':'0 0 12px rgba(255,207,0,.9)'};
var SHADOW_B={'Suave':'0 2px 8px rgba(0,0,0,.12)','Média':'0 8px 24px rgba(0,0,0,.18)','Forte':'0 16px 48px rgba(0,0,0,.3)',
  'Brilho amarelo':'0 0 24px rgba(255,207,0,.8)','Interna':'inset 0 2px 8px rgba(0,0,0,.25)','Dura':'6px 6px 0 #222'};
var FILTERS={'Preto e branco':'grayscale(1)','Sépia':'sepia(.8)','Desfocar':'blur(3px)','Clarear':'brightness(1.2)',
  'Escurecer':'brightness(.7)','Contraste':'contrast(1.4)','Saturar':'saturate(1.6)','Inverter':'invert(1)'};
var BACKDROP={'Desfoque leve':'blur(6px)','Desfoque forte':'blur(14px)'};
var OBJPOS={'Centro':'center','Topo':'top','Base':'bottom','Esquerda':'left','Direita':'right'};
var PRESETS=[
  ['Cartão',{backgroundColor:'#ffffff',border:'1px solid #dddddd',borderRadius:'14px',padding:'24px',boxShadow:'0 2px 8px rgba(0,0,0,.12)'}],
  ['Destaque amarelo',{backgroundColor:'#ffcf00',color:'#222222',borderRadius:'12px',padding:'22px'}],
  ['Bloco escuro',{backgroundColor:'#222222',color:'#ffffff',borderRadius:'12px',padding:'24px'}],
  ['Contorno',{border:'2px solid #222222',borderRadius:'12px',padding:'20px'}],
  ['Vidro',{backgroundColor:'rgba(255,255,255,.25)',backdropFilter:'blur(10px)',webkitBackdropFilter:'blur(10px)',border:'1px solid rgba(255,255,255,.5)',borderRadius:'16px',padding:'22px'}],
  ['Pílula',{borderRadius:'999px',padding:'10px 22px'}],
  ['Sombra forte',{boxShadow:'0 16px 48px rgba(0,0,0,.3)'}],
  ['Centralizado',{textAlign:'center'}],
  ['Texto grande',{fontSize:'28px',lineHeight:'1.3',fontWeight:'700'}],
  ['Aviso lateral',{backgroundColor:'#fff7d6',borderLeft:'4px solid #e7bc00',padding:'16px 20px'}]
];

/* ---------- Construtores de campos ---------- */

function PX(id,l,p,min,max,step){return {id:id,l:l,t:'num',p:p,u:'px',min:min,max:max,step:step};}
function SEL(id,l,p,o){return {id:id,l:l,t:'sel',p:p,o:o};}
function COL(id,l,p,def){return {id:id,l:l,t:'col',p:p,def:def};}
function MAP(id,l,p,map,after){return {id:id,l:l,t:'sel',p:p,map:map,after:after};}
function LEN(id,l,p){return {id:id,l:l,t:'txt',p:p,ph:'auto',set:setLen};}

function attrField(id,l,t,a,o,extra){
  var f={id:id,l:l,t:t,o:o,
    get:function(el){return el.getAttribute(a)||'';},
    set:function(el,v){if(v==='')el.removeAttribute(a);else el.setAttribute(a,v);}};
  if(extra)Object.keys(extra).forEach(function(k){f[k]=extra[k];});
  return f;
}

function classField(id,l,prefix,pairs){
  return {id:id,l:l,t:'sel',o:pairs,
    get:function(el){
      for(var i=0;i<pairs.length;i++){if(pairs[i][0]&&el.classList.contains(prefix+pairs[i][0]))return pairs[i][0];}
      return '';
    },
    set:function(el,v){
      pairs.forEach(function(p){if(p[0])el.classList.remove(prefix+p[0]);});
      if(v)el.classList.add(prefix+v);
    }};
}

function setTf(el){
  var r=$('gpx_rot').value,s=$('gpx_scl').value,t=[];
  if(r!=='')t.push('rotate('+Number(r)+'deg)');
  if(s!=='')t.push('scale('+(Number(s)/100)+')');
  el.style.transform=t.join(' ');
}

var OPT_ALIGN=[['','Padrão'],['left','Esquerda'],['center','Centro'],['right','Direita'],['justify','Justificado']];

/* ---------- Funções de botões ---------- */

function applyGrad(el){
  el.style.backgroundImage='linear-gradient('+(Number($('gpx_ga').value)||0)+'deg,'+$('gpx_g1').value+','+$('gpx_g2').value+')';
}
function clearGrad(el){el.style.backgroundImage='';}

function centerBlock(el){
  el.style.marginLeft='auto';
  el.style.marginRight='auto';
  if(el.tagName==='IMG'||getComputedStyle(el).display.indexOf('inline')===0)el.style.display='block';
}
function fullWidth(el){el.style.width='100%';}
function zeroSpace(el){
  ['paddingTop','paddingRight','paddingBottom','paddingLeft','marginTop','marginRight','marginBottom','marginLeft'].forEach(function(k){el.style[k]='';});
}

function tblAddRow(el){
  var tr=el.closest('tr');
  if(!tr)return;
  var c=tr.cloneNode(true);
  stripSel(c);
  each(c.children,function(x){stripSel(x);x.textContent=x.tagName==='TH'?'Coluna':'Dado';});
  tr.parentNode.insertBefore(c,tr.nextSibling);
}
function tblDelRow(el){
  var tr=el.closest('tr'),t=el.closest('table');
  if(!tr||!t||t.rows.length<2)return;
  tr.parentNode.removeChild(tr);
  reselect(t.querySelector('td,th'));
}
function tblAddCol(el){
  var cell=el.closest('td,th'),t=el.closest('table');
  if(!cell||!t)return;
  var i=cell.cellIndex;
  each(t.rows,function(r){
    var ref=r.cells[i];
    var n=document.createElement(ref?ref.tagName.toLowerCase():'td');
    n.textContent=n.tagName==='TH'?'Coluna':'Dado';
    r.insertBefore(n,ref?ref.nextSibling:null);
  });
}
function tblDelCol(el){
  var cell=el.closest('td,th'),t=el.closest('table');
  if(!cell||!t||cell.parentNode.cells.length<2)return;
  var i=cell.cellIndex;
  each(t.rows,function(r){if(r.cells[i])r.removeChild(r.cells[i]);});
  reselect(t.querySelector('td,th'));
}

function tabAdd(el){
  var box=el.closest('.gp-tabs');
  if(!box)return;
  var bar=box.querySelector('.gp-tabbar');
  if(!bar)return;
  var n=bar.children.length+1;
  var b=document.createElement('button');
  b.type='button';
  b.textContent='Aba '+n;
  bar.appendChild(b);
  var p=document.createElement('div');
  p.className='gp-tabpane';
  p.innerHTML='<p>Conteúdo da aba '+n+'.</p>';
  box.appendChild(p);
}
function tabDel(el){
  var box=el.closest('.gp-tabs');
  if(!box)return;
  var bar=box.querySelector('.gp-tabbar');
  var panes_=Array.prototype.filter.call(box.children,function(c){return c.classList.contains('gp-tabpane');});
  if(!bar||bar.children.length<2)return;
  bar.removeChild(bar.lastElementChild);
  box.removeChild(panes_[panes_.length-1]);
  if(!bar.querySelector('.on')){
    bar.firstElementChild.classList.add('on');
    panes_[0].classList.add('on');
  }
}

function wrapLink(el){
  if(el.tagName==='A'||el.closest('a')){say('Este elemento já é um link ou está dentro de um.');return;}
  var a=document.createElement('a');
  a.setAttribute('href','#');
  a.setAttribute('target','_self');
  el.parentNode.insertBefore(a,el);
  a.appendChild(el);
  say('Elemento envolvido em link. Selecione-o de novo e use a aba Elemento para definir o endereço.');
}
function unwrapLink(el){
  var a=el.parentNode;
  if(a&&a.tagName==='A'&&a!==root){
    while(a.firstChild)a.parentNode.insertBefore(a.firstChild,a);
    a.parentNode.removeChild(a);
  }else{
    say('O elemento não está envolvido por um link.');
  }
}

/* ---------- Definição dos grupos de campos ---------- */

var ST=[
  {t:'Tipografia',f:[
    MAP('ff','Fonte','fontFamily',FONTMAP,function(v){if(v)ensureFont(v);}),
    PX('fs','Tamanho (px)','fontSize',6,300),
    SEL('fw','Peso','fontWeight',[['','Padrão'],['300','Fino'],['400','Normal'],['500','Médio'],['600','Seminegrito'],['700','Negrito'],['800','Extranegrito'],['900','Preto']]),
    SEL('fi','Estilo','fontStyle',[['','Padrão'],['normal','Normal'],['italic','Itálico']]),
    {id:'lh',l:'Altura da linha',t:'num',p:'lineHeight',min:0.5,max:5,step:0.1},
    PX('ls','Espaço entre letras','letterSpacing',-10,40,0.1),
    SEL('tt','Caixa','textTransform',[['','Padrão'],['none','Normal'],['uppercase','MAIÚSCULAS'],['lowercase','minúsculas'],['capitalize','Capitalizar']]),
    SEL('td','Decoração','textDecorationLine',[['','Padrão'],['none','Nenhuma'],['underline','Sublinhado'],['line-through','Riscado']]),
    SEL('ta','Alinhamento','textAlign',OPT_ALIGN),
    COL('co','Cor do texto','color','#202020'),
    MAP('ts','Sombra do texto','textShadow',SHADOW_T)
  ]},
  {t:'Fundo e transparência',f:[
    COL('bc','Cor de fundo','backgroundColor','#ffffff'),
    {id:'op',l:'Opacidade (%)',t:'num',min:0,max:100,
      get:function(el){return el.style.opacity===''?'':Math.round(parseFloat(el.style.opacity)*100);},
      set:function(el,v){el.style.opacity=v===''?'':String(Math.max(0,Math.min(100,Number(v)))/100);}}
  ]},
  {t:'Degradê de fundo',f:[
    {id:'g1',l:'Cor inicial',t:'col',def:'#ffcf00',manual:true},
    {id:'g2',l:'Cor final',t:'col',def:'#222222',manual:true},
    {id:'ga',l:'Ângulo (graus)',t:'num',min:0,max:360,def:'135',manual:true}
  ],b:[['Aplicar degradê',applyGrad],['Remover degradê',clearGrad]]},
  {t:'Borda e sombra',f:[
    {id:'bw',l:'Espessura (px)',t:'num',min:0,max:40,
      get:function(el){var n=parseFloat(el.style.borderWidth);return isNaN(n)?'':n;},
      set:function(el,v){
        if(v===''){el.style.borderWidth='';return;}
        el.style.borderWidth=v+'px';
        if(!el.style.borderStyle)el.style.borderStyle='solid';
      }},
    SEL('bst','Tipo de borda','borderStyle',[['','Padrão'],['none','Nenhuma'],['solid','Contínua'],['dashed','Tracejada'],['dotted','Pontilhada'],['double','Dupla']]),
    COL('bco','Cor da borda','borderColor','#222222'),
    PX('br','Arredondar (px)','borderRadius',0,999),
    MAP('bs','Sombra do bloco','boxShadow',SHADOW_B)
  ]},
  {t:'Espaço interno e externo',f:[
    PX('pt','Interno: cima','paddingTop',0,400),PX('pr','Interno: direita','paddingRight',0,400),
    PX('pb','Interno: baixo','paddingBottom',0,400),PX('pl','Interno: esquerda','paddingLeft',0,400),
    PX('mt','Externo: cima','marginTop',-200,400),PX('mr','Externo: direita','marginRight',-200,400),
    PX('mb','Externo: baixo','marginBottom',-200,400),PX('ml','Externo: esquerda','marginLeft',-200,400)
  ]},
  {t:'Tamanho',f:[LEN('w','Largura','width'),LEN('mw','Largura máxima','maxWidth'),LEN('h','Altura','height'),LEN('mh','Altura mínima','minHeight')]},
  {t:'Imagem',show:function(el){return el.tagName==='IMG';},f:[
    SEL('of','Ajuste','objectFit',[['','Padrão'],['cover','Preencher'],['contain','Conter'],['fill','Esticar']]),
    MAP('opos','Posição','objectPosition',OBJPOS)
  ]}
];

var LY=[
  {t:'Exibição',f:[
    SEL('disp','Tipo','display',[['','Padrão'],['block','Bloco'],['inline-block','Bloco em linha'],['flex','Flex'],['grid','Grade']]),
    SEL('fd','Direção (flex)','flexDirection',[['','Padrão'],['row','Linha'],['column','Coluna'],['row-reverse','Linha invertida'],['column-reverse','Coluna invertida']]),
    SEL('fwp','Quebra (flex)','flexWrap',[['','Padrão'],['nowrap','Sem quebra'],['wrap','Quebrar']]),
    SEL('jc','Alinhar na linha','justifyContent',[['','Padrão'],['flex-start','Início'],['center','Centro'],['flex-end','Fim'],['space-between','Espaço entre'],['space-around','Espaço ao redor'],['space-evenly','Espaço igual']]),
    SEL('ai','Alinhar na altura','alignItems',[['','Padrão'],['stretch','Esticar'],['flex-start','Topo'],['center','Centro'],['flex-end','Base'],['baseline','Linha de base']]),
    PX('gap','Espaço entre itens','gap',0,200),
    {id:'cols',l:'Colunas da grade',t:'num',min:1,max:12,
      get:function(el){var m=/repeat\((\d+)/.exec(el.style.gridTemplateColumns||'');return m?m[1]:'';},
      set:function(el,v){
        if(v===''){el.style.gridTemplateColumns='';return;}
        var n=Math.max(1,Math.min(12,parseInt(v,10)||1));
        el.style.gridTemplateColumns='repeat('+n+',minmax(0,1fr))';
        if(el.style.display!=='grid'&&el.style.display!=='flex')el.style.display='grid';
      }},
    SEL('as','Alinhar este item','alignSelf',[['','Padrão'],['auto','Auto'],['flex-start','Topo'],['center','Centro'],['flex-end','Base'],['stretch','Esticar']]),
    classField('stk','No celular','gp-',[['','Manter'],['stack-m','Empilhar']])
  ]},
  {t:'Posição e forma',f:[
    {id:'pos',l:'Posição',t:'sel',o:[['','Padrão'],['relative','Relativa'],['sticky','Fixa ao rolar']],
      get:function(el){var v=el.style.position;return (v==='relative'||v==='sticky')?v:'';},
      set:function(el,v){el.style.position=v;if(v==='sticky'){if(!el.style.top)el.style.top='0';}else{el.style.top='';}}},
    {id:'zi',l:'Camada (z-index)',t:'num',p:'zIndex',min:-10,max:999},
    SEL('ov','Excesso','overflow',[['','Padrão'],['visible','Visível'],['hidden','Cortar'],['auto','Rolagem']]),
    SEL('ar','Proporção','aspectRatio',[['','Padrão'],['1 / 1','1:1'],['4 / 3','4:3'],['16 / 9','16:9'],['3 / 4','3:4'],['21 / 9','21:9']]),
    {id:'cc',l:'Texto em colunas',t:'num',min:1,max:6,
      get:function(el){var n=parseInt(el.style.columnCount,10);return isNaN(n)?'':n;},
      set:function(el,v){
        if(v===''){el.style.columnCount='';el.style.columnGap='';return;}
        el.style.columnCount=String(Math.max(1,Math.min(6,parseInt(v,10)||1)));
        el.style.columnGap='2em';
      }},
    {id:'rot',l:'Girar (graus)',t:'num',min:-180,max:180,
      get:function(el){var m=/rotate\((-?[\d.]+)deg\)/.exec(el.style.transform||'');return m?m[1]:'';},
      set:function(el){setTf(el);}},
    {id:'scl',l:'Escala (%)',t:'num',min:10,max:300,
      get:function(el){var m=/scale\(([\d.]+)\)/.exec(el.style.transform||'');return m?Math.round(parseFloat(m[1])*100):'';},
      set:function(el){setTf(el);}},
    classField('vis','Mostrar em','gp-hide-',[['','Todos os aparelhos'],['m','Ocultar no celular'],['d','Ocultar no computador']])
  ],b:[['Centralizar bloco',centerBlock],['Largura total',fullWidth],['Zerar espaços',zeroSpace]]},
  {t:'Tabela',show:function(el){return !!el.closest('table');},b:[
    ['Adicionar linha',tblAddRow],['Excluir linha',tblDelRow],['Adicionar coluna',tblAddCol],['Excluir coluna',tblDelCol]]},
  {t:'Abas',show:function(el){return !!el.closest('.gp-tabs');},b:[['Adicionar aba',tabAdd],['Remover última aba',tabDel]]}
];

var FX=[
  {t:'Animação ao rolar a página',f:[
    attrField('an','Entrada','sel','data-gp-anim',[['','Nenhuma'],['fadeup','Subir suavemente'],['fade','Aparecer'],['left','Pela esquerda'],['right','Pela direita'],['zoom','Ampliar'],['flip','Virar']]),
    attrField('du','Duração (s)','num','data-gp-dur',null,{min:0.1,max:5,step:0.1}),
    attrField('dl','Atraso (s)','num','data-gp-delay',null,{min:0,max:5,step:0.1})
  ]},
  {t:'Ao passar o mouse',f:[
    classField('hv','Efeito','gp-hv-',[['','Nenhum'],['lift','Subir'],['zoom','Ampliar'],['glow','Brilho'],['tilt','Inclinar'],['dim','Escurecer']])
  ]},
  {t:'Filtros',f:[
    MAP('fl','Filtro de imagem','filter',FILTERS),
    MAP('bf','Vidro fosco','backdropFilter',BACKDROP,function(v,el){el.style.webkitBackdropFilter=el.style.backdropFilter;})
  ]},
  {t:'Estilos prontos (um clique)',b:PRESETS.map(function(p){
    return [p[0],function(el){Object.keys(p[1]).forEach(function(k){el.style[k]=p[1][k];});}];
  })},
  {t:'Link',b:[['Envolver em link',wrapLink],['Remover link externo',unwrapLink]]}
];

/* ---------- Construção de campos ---------- */

function mkField(f,onchg,onclear){
  var w=document.createElement('div');
  w.className='gpx-f'+(f.wide?' gpx-wide':'');
  var lb=document.createElement('label');
  lb.textContent=f.l;
  lb.setAttribute('for','gpx_'+f.id);
  w.appendChild(lb);

  var c;
  if(f.t==='sel'){
    c=document.createElement('select');
    var opts=f.o||[['','Padrão']].concat(Object.keys(f.map||{}).map(function(k){return [k,k];}));
    opts.forEach(function(o){
      var op=document.createElement('option');
      op.value=o[0];op.textContent=o[1];
      c.appendChild(op);
    });
  }else{
    c=document.createElement('input');
    c.type=f.t==='col'?'color':(f.t==='num'?'number':'text');
    if(f.min!==undefined)c.min=f.min;
    if(f.max!==undefined)c.max=f.max;
    if(f.step!==undefined)c.step=f.step;
    if(f.ph)c.placeholder=f.ph;
  }
  c.id='gpx_'+f.id;
  f.el=c;
  if(f.def!==undefined)c.value=f.def;

  if(f.t==='col'&&!f.manual){
    var row=document.createElement('div');
    row.className='gpx-colrow';
    row.appendChild(c);
    var x=document.createElement('button');
    x.type='button';x.textContent='x';x.title='Limpar';
    x.addEventListener('click',function(){
      if(onclear){onclear(f);return;}
      var el=sel();
      if(!el)return;
      el.style[f.p]='';
      changed();
      readField(f,el);
    });
    row.appendChild(x);
    w.appendChild(row);
  }else{
    w.appendChild(c);
  }

  if(!f.manual){
    var evt=(f.t==='sel'||f.t==='txt')?'change':'input';
    c.addEventListener(evt,function(){(onchg||applyField)(f);});
  }
  return w;
}

function applyField(f){
  var el=sel();
  if(!el)return;
  var v=f.el.value;
  if(f.set){
    f.set(el,v,f);
  }else if(f.map){
    if(v===''){
      el.style[f.p]='';
      el.removeAttribute('data-gpx-'+f.id);
    }else{
      el.style[f.p]=f.map[v];
      el.setAttribute('data-gpx-'+f.id,v);
    }
    if(f.after)f.after(v,el);
  }else if(v===''){
    el.style[f.p]='';
  }else{
    el.style[f.p]=f.u?v+f.u:v;
  }
  changed();
}

function readField(f,el){
  if(f.manual)return;
  var v='';
  if(f.get){v=f.get(el);}
  else if(f.map){v=el.style[f.p]?(el.getAttribute('data-gpx-'+f.id)||''):'';}
  else if(f.t==='col'){v=toHex(getComputedStyle(el)[f.p],f.def||'#000000');}
  else if(f.t==='num'){var n=parseFloat(el.style[f.p]);v=isNaN(n)?'':n;}
  else{v=el.style[f.p]||'';}
  if(v===undefined||v===null)v='';
  f.el.value=v;
  if(f.t==='sel'&&f.el.value!==String(v))f.el.value='';
}

function renderGroups(box,list){
  list.forEach(function(g){
    var w=document.createElement('div');
    w.className='gpx-grp';
    var h=document.createElement('h4');
    h.textContent=g.t;
    w.appendChild(h);
    if(g.f){
      var grid=document.createElement('div');
      grid.className='gpx-grid';
      g.f.forEach(function(f){grid.appendChild(mkField(f));fields.push(f);});
      w.appendChild(grid);
    }
    if(g.b){
      var br=document.createElement('div');
      br.className='gpx-btns';
      g.b.forEach(function(b){
        var bt=document.createElement('button');
        bt.type='button';
        bt.textContent=b[0];
        bt.addEventListener('click',function(){
          var el=sel();
          if(!el)return;
          b[1](el);
          changed();
          refresh();
        });
        br.appendChild(bt);
      });
      w.appendChild(br);
    }
    g.node=w;
    groups.push(g);
    box.appendChild(w);
  });
}

function needBox(pane){
  var n=document.createElement('div');
  n.className='gpx-help gpx-nosel';
  n.textContent='Clique em um elemento da página para ver as opções.';
  var w=document.createElement('div');
  w.className='gpx-need';
  w.hidden=true;
  pane.appendChild(n);
  pane.appendChild(w);
  return w;
}

/* ---------- Atualização do painel ---------- */

function refresh(){
  if(!ui)return;
  var el=sel();
  each(document.querySelectorAll('#gpePanel .gpx-need'),function(n){n.hidden=!el;});
  each(document.querySelectorAll('#gpePanel .gpx-nosel'),function(n){n.hidden=!!el;});
  if(!el)return;
  groups.forEach(function(g){if(g.show)g.node.hidden=!g.show(el);});
  fields.forEach(function(f){readField(f,el);});
  var ta=$('gpx_ehtml');
  if(ta)ta.value=elHtml(el);
}

function openTab(name){
  each(document.querySelectorAll('#gpePanel [data-tab]'),function(b){
    b.classList.toggle('on',b.getAttribute('data-tab')===name);
  });
  each(document.querySelectorAll('#gpePanel [data-pane]'),function(p){
    p.hidden=p.getAttribute('data-pane')!==name;
  });
  if(name==='pg'){
    refreshPage();
    if(!versLoaded){versLoaded=true;loadVersions();}
  }
  if(name==='cd')fillCode();
  refresh();
}

function tick(){
  if(!editing())return;
  if(!ui)build();
  if(!ui)return;
  var s=sel();
  if(s!==last){
    last=s;
    if(mine)openTab(mine);else refresh();
  }
}

/* ---------- Blocos ---------- */

var PH='data:image/svg+xml;utf8,'+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="800" height="500"><rect width="100%" height="100%" fill="#e6e2d6"/><text x="50%" y="50%" font-family="Arial" font-size="28" fill="#777" text-anchor="middle">Imagem</text></svg>');

function defDate(){
  var d=new Date(Date.now()+30*86400000);
  function z(n){return (n<10?'0':'')+n;}
  return d.getFullYear()+'-'+z(d.getMonth()+1)+'-'+z(d.getDate())+'T00:00';
}

function callout(cls,title){
  return '<div class="gp-callout'+cls+'"><strong>'+title+'</strong><p>Escreva o aviso aqui.</p></div>';
}

var BL={
  hero:function(){return '<div class="gp-hero-b"><p class="eyebrow">Etiqueta</p><h2>Título de destaque</h2><p>Escreva aqui um texto curto de apoio para este destaque.</p><a class="btn light" href="#topo">Botão de ação</a></div>';},
  cards:function(){var c='<div class="gp-card2"><h3>Título</h3><p>Descrição curta do item.</p></div>';return '<div class="gp-grid3">'+c+c+c+'</div>';},
  media:function(){return '<div class="gp-media"><img class="gp-img" src="'+PH+'" alt=""><div><h3>Título</h3><p>Escreva aqui o texto que acompanha a imagem.</p></div></div>';},
  stats:function(){var s=function(){return '<div class="gp-stat"><strong>+000</strong><span>Descrição</span></div>';};return '<div class="gp-stats">'+s()+s()+s()+'</div>';},
  faq:function(){var q=function(n){return '<details open><summary>Pergunta '+n+'?</summary><p>Escreva a resposta aqui.</p></details>';};return '<div class="gp-faq">'+q(1)+q(2)+q(3)+'</div>';},
  tabs:function(){return '<div class="gp-tabs"><div class="gp-tabbar"><button type="button" class="on">Aba 1</button><button type="button">Aba 2</button><button type="button">Aba 3</button></div><div class="gp-tabpane on"><p>Conteúdo da aba 1.</p></div><div class="gp-tabpane"><p>Conteúdo da aba 2.</p></div><div class="gp-tabpane"><p>Conteúdo da aba 3.</p></div></div>';},
  timeline:function(){var t=function(n){return '<div class="gp-tl"><b>Etapa '+n+'</b><p>Descreva esta etapa.</p></div>';};return '<div class="gp-timeline">'+t(1)+t(2)+t(3)+'</div>';},
  table:function(){var r='<tr><td>Dado</td><td>Dado</td><td>Dado</td></tr>';return '<div class="gp-tblw"><table class="gp-tbl"><thead><tr><th>Coluna 1</th><th>Coluna 2</th><th>Coluna 3</th></tr></thead><tbody>'+r+r+'</tbody></table></div>';},
  quote:function(){return '<blockquote class="gp-quote"><p>Escreva aqui o depoimento.</p><cite>Nome, vínculo com a escola</cite></blockquote>';},
  info:function(){return callout('','Informação');},
  warn:function(){return callout(' warn','Atenção');},
  ok:function(){return callout(' ok','Tudo certo');},
  check:function(){return '<ul class="gp-checks"><li>Primeiro item</li><li>Segundo item</li><li>Terceiro item</li></ul>';},
  bars:function(){var b=function(w){return '<div><span>Item</span><div class="gp-bar"><div class="gp-fill" style="width:'+w+'%"></div></div></div>';};return '<div class="gp-bars">'+b(80)+b(60)+b(40)+'</div>';},
  gallery:function(){var i=function(n){return '<img src="'+PH+'" alt="Foto '+n+'">';};return '<div class="gp-gallery">'+i(1)+i(2)+i(3)+i(4)+i(5)+i(6)+'</div>';},
  person:function(){return '<div class="gp-person"><img src="'+PH+'" alt="Foto"><h3>Nome</h3><p>Função</p></div>';},
  ccard:function(){return '<div class="gp-ccard"><h3>Nome do setor</h3><p><a href="tel:+5521000000000">(21) 0000-0000</a></p><p><a href="mailto:contato@pensi.com.br">contato@pensi.com.br</a></p><p>Segunda a sexta, das 8h às 17h</p></div>';},
  form:function(){return '<form class="gp-form" data-titulo="Fale conosco"><label>Nome<input type="text" name="Nome" required></label><label>E-mail<input type="email" name="E-mail" required></label><label>Mensagem<textarea name="Mensagem" rows="4" required></textarea></label><button class="btn" type="submit">Enviar mensagem</button><p class="gp-form-msg" role="status"></p></form>';},
  social:function(){var s=function(n,u){return '<a class="btn" href="'+u+'" target="_self">'+n+'</a>';};return '<div class="gp-social">'+s('Instagram','https://instagram.com/')+s('Facebook','https://facebook.com/')+s('YouTube','https://youtube.com/')+s('LinkedIn','https://linkedin.com/')+'</div>';},
  divt:function(){return '<div class="gp-divt"><span>Texto do divisor</span></div>';},
  marquee:function(){return '<div class="gp-marquee"><span>Escreva aqui o aviso que vai rolar pela faixa.</span></div>';},
  badge:function(){return '<p><span class="gp-badge">Novo</span></p>';},
  fab:function(){return '<a class="gp-fab" href="#topo" aria-label="Voltar ao topo">Topo</a>';},
  html:function(){return '<div class="gp-html"><p>Bloco livre. Abra a aba Código para editar o HTML deste bloco.</p></div>';}
};

var BL_LIST=[['hero','Banner de destaque'],['cards','Três cartões'],['media','Imagem com texto'],['stats','Números em destaque'],
  ['faq','Perguntas e respostas'],['tabs','Abas'],['timeline','Linha do tempo'],['table','Tabela'],['quote','Depoimento'],
  ['info','Aviso informativo'],['warn','Aviso de atenção'],['ok','Aviso de sucesso'],['check','Lista de verificação'],
  ['bars','Barras de progresso'],['gallery','Galeria com ampliação'],['person','Cartão de pessoa'],['ccard','Cartão de contato'],
  ['form','Formulário de contato'],['social','Botões de redes sociais'],['divt','Divisor com texto'],['marquee','Faixa rolante'],
  ['badge','Etiqueta'],['fab','Botão voltar ao topo'],['html','Bloco de HTML livre']];

function newSection(){
  var sec=document.createElement('section');
  sec.className='gp-band';
  sec.setAttribute('data-gp-section','');
  sec.id='secao-'+Math.random().toString(36).slice(2,7);
  var wrap=document.createElement('div');
  wrap.className='wrap';
  var cols=document.createElement('div');
  cols.className='gp-cols c1';
  var col=document.createElement('div');
  col.className='gp-col';
  cols.appendChild(col);
  wrap.appendChild(cols);
  sec.appendChild(wrap);
  return sec;
}

function place(node){
  var s=sel(),col=null,after=null;
  if(s&&root.contains(s)){
    var container=s.matches('div,section,article,aside,main,ul,ol,details,form,table,header,footer,nav')?s:null;
    if(container){
      container.appendChild(node);
      changed();
      node.scrollIntoView({behavior:'smooth',block:'center'});
      return;
    }
    if(s.parentNode){
      s.parentNode.insertBefore(node,s.nextSibling);
      changed();
      node.scrollIntoView({behavior:'smooth',block:'center'});
      return;
    }
  }
  if(s){
    col=s.closest('.gp-col');
    if(col){
      if(s!==col){
        after=s;
        while(after.parentNode!==col)after=after.parentNode;
      }
    }else if(s.classList.contains('gp-band')){
      col=s.querySelector('.gp-col');
    }
  }
  if(col){
    col.insertBefore(node,after?after.nextSibling:null);
  }else{
    var sec=newSection();
    sec.querySelector('.gp-col').appendChild(node);
    var ref=s?s.closest('[data-gp-section]'):null;
    var main=document.getElementById('conteudo')||root;
    if(ref&&ref.parentNode)ref.parentNode.insertBefore(sec,ref.nextSibling);
    else main.appendChild(sec);
  }
  changed();
  node.scrollIntoView({behavior:'smooth',block:'center'});
}

function insertBlock(id){
  var node=null;
  if(id==='wa'){
    var d=$('gpx_wa_num').value.replace(/\D/g,'');
    if(d.length<10){say('Digite o número com DDD, por exemplo 21999999999.');return;}
    if(d.length<=11)d='55'+d;
    var msg=$('gpx_wa_msg').value.trim();
    node=document.createElement('a');
    node.className='btn gp-wa';
    node.setAttribute('href','https://wa.me/'+d+(msg?'?text='+encodeURIComponent(msg):''));
    node.setAttribute('target','_self');
    node.textContent='Falar no WhatsApp';
  }else if(id==='map'){
    var addr=$('gpx_map_addr').value.trim();
    if(!addr){say('Digite o endereço do mapa.');return;}
    node=document.createElement('div');
    node.className='gp-embed';
    var f=document.createElement('iframe');
    f.setAttribute('src','https://www.google.com/maps?q='+encodeURIComponent(addr)+'&output=embed');
    f.setAttribute('loading','lazy');
    f.setAttribute('title','Mapa');
    f.setAttribute('allowfullscreen','');
    node.appendChild(f);
  }else if(id==='cd'){
    var dt=$('gpx_cd_date').value||defDate();
    var u=function(k,t){return '<div><b data-u="'+k+'">0</b><span>'+t+'</span></div>';};
    node=mkNode('<div class="gp-countdown" data-gp-date="'+esc(dt)+'">'+u('d','dias')+u('h','horas')+u('m','minutos')+u('s','segundos')+'</div>');
  }else if(id==='sp'){
    var h=Math.max(4,Math.min(600,parseInt($('gpx_sp_h').value,10)||40));
    node=mkNode('<div class="gp-spacer" style="height:'+h+'px"></div>');
  }else if(BL[id]){
    node=mkNode(BL[id]());
  }
  if(!node)return;
  place(node);
  reselect(node);
}

/* ---------- Página: aparência geral ---------- */

var PGF=[
  {k:'bg',l:'Fundo da página',t:'col',def:'#fbfaf7'},
  {k:'tx',l:'Cor do texto',t:'col',def:'#202020'},
  {k:'hd',l:'Cor dos títulos',t:'col',def:'#202020'},
  {k:'lk',l:'Cor dos links no texto',t:'col',def:'#135cc5'},
  {k:'ac',l:'Cor principal (amarelo)',t:'col',def:'#ffcf00'},
  {k:'bt',l:'Cor dos botões',t:'col',def:'#222222'},
  {k:'ff',l:'Fonte geral',t:'sel',map:FONTMAP,def:''},
  {k:'fs',l:'Tamanho base (px)',t:'num',min:10,max:28,def:''},
  {k:'mw',l:'Largura do conteúdo (px)',t:'num',min:600,max:2000,def:''}
];

function pageStyleEl(create){
  var s=root.querySelector('style.gp-pagestyle');
  if(!s&&create){
    s=document.createElement('style');
    s.className='gp-pagestyle';
    root.insertBefore(s,root.firstChild);
  }
  return s;
}

function readPage(){
  var s=pageStyleEl(false);
  try{return s?JSON.parse(s.getAttribute('data-v')||'{}'):{};}catch(e){return {};}
}

function okCol(c){return /^#[0-9a-fA-F]{3,8}$/.test(c||'');}

function pageCss(v){
  var o='';
  if(okCol(v.bg))o+='body{background:'+v.bg+'}';
  if(okCol(v.tx))o+=':where(#gp-root){color:'+v.tx+'}';
  if(okCol(v.hd))o+=':where(#gp-root) :where(h1,h2,h3,h4){color:'+v.hd+'}';
  if(okCol(v.lk))o+='#gp-root p a:not(.btn),#gp-root li a:not(.btn){color:'+v.lk+'}';
  if(okCol(v.ac)){
    o+='header,.hero,.guide-head,.contact{background:'+v.ac+'}';
    o+='.steps li::before,.gp-badge,.gp-fill{background:'+v.ac+'}';
    o+='.welcome h2,.progress,.gp-hero-b h2,.gp-hero-b .eyebrow,.gp-countdown b{color:'+v.ac+'}';
  }
  if(okCol(v.bt))o+='.btn:not(.light){background:'+v.bt+';border-color:'+v.bt+'}';
  if(v.ff&&FONTMAP[v.ff])o+='#gp-root{font-family:'+FONTMAP[v.ff]+'}';
  var fs=parseInt(v.fs,10);
  if(fs>=10&&fs<=28)o+='#gp-root{font-size:'+fs+'px}';
  var mw=parseInt(v.mw,10);
  if(mw>=600&&mw<=2000)o+='.wrap{max-width:'+mw+'px}';
  return o;
}

function writePage(v){
  Object.keys(v).forEach(function(k){if(v[k]===''||v[k]===null||v[k]===undefined)delete v[k];});
  var s=pageStyleEl(false);
  if(!Object.keys(v).length){
    if(s&&s.parentNode)s.parentNode.removeChild(s);
    changed();
    return;
  }
  if(v.ff)ensureFont(v.ff);
  s=pageStyleEl(true);
  s.setAttribute('data-v',JSON.stringify(v));
  s.textContent=pageCss(v);
  changed();
}

function pgChange(f){
  var v=readPage();
  v[f.k]=f.el.value;
  writePage(v);
}
function pgClear(f){
  var v=readPage();
  delete v[f.k];
  f.el.value=f.def;
  writePage(v);
}
function refreshPage(){
  var v=readPage();
  PGF.forEach(function(f){
    if(!f.el)return;
    f.el.value=v[f.k]!==undefined?v[f.k]:f.def;
  });
}

/* ---------- Página: versões e pendências ---------- */

function loadVersions(){
  var box=$('gpx_vers');
  if(!box)return;
  box.textContent='Carregando...';
  rpc('listarVersoes',PAGE).then(function(list){
    box.textContent='';
    if(!list.length){box.textContent='Nenhuma versão ainda. Elas são criadas a cada publicação.';return;}
    list.forEach(function(v){
      var row=document.createElement('div');
      row.className='gpx-ver';
      var t=document.createElement('span');
      t.textContent=v.data;
      var b=document.createElement('button');
      b.type='button';
      b.textContent='Carregar';
      b.addEventListener('click',function(){
        say('Carregando versão...');
        rpc('carregarVersao',PAGE,v.id).then(function(r){
          setRoot(r.html);
          say('Versão carregada no editor. Clique em Publicar para colocá-la no ar.');
        }).catch(function(e){say('Erro: '+e.message);});
      });
      row.appendChild(t);
      row.appendChild(b);
      box.appendChild(row);
    });
  }).catch(function(e){box.textContent='Erro: '+e.message;});
}

function scanPage(){
  var out=[];
  each(root.querySelectorAll('a[href]'),function(a){
    var h=a.getAttribute('href')||'';
    var t=(a.textContent||'').replace(/\s+/g,' ').trim().slice(0,40);
    if(/COLE-AQUI|SEU-LINK/i.test(h))out.push([a,'Link pendente: '+t]);
    else if(h==='#')out.push([a,'Link sem destino: '+t]);
  });
  each(root.querySelectorAll('img'),function(im){
    var s=im.getAttribute('src')||'';
    if(/SEU-LINK/i.test(s)||s.indexOf('data:image/svg')===0)out.push([im,'Imagem pendente']);
    else if(!(im.getAttribute('alt')||'').trim())out.push([im,'Imagem sem texto alternativo']);
  });
  each(root.querySelectorAll('p,h2,h3,summary'),function(n){
    var t=(n.textContent||'');
    if(/Escreva seu texto aqui|Informe aqui|Inclua aqui|Escreva aqui|COLE-AQUI/i.test(t))out.push([n,'Texto de exemplo: '+t.replace(/\s+/g,' ').trim().slice(0,40)]);
  });
  var box=$('gpx_scanout');
  box.textContent='';
  if(!out.length){box.textContent='Nenhuma pendência encontrada.';box.className='gpx-help';return;}
  box.className='';
  out.slice(0,60).forEach(function(it){
    var b=document.createElement('button');
    b.type='button';
    b.className='gpx-item';
    b.textContent=it[1];
    b.addEventListener('click',function(){
      it[0].scrollIntoView({behavior:'smooth',block:'center'});
      reselect(it[0]);
    });
    box.appendChild(b);
  });
}

/* ---------- Código ---------- */

function fillCode(){
  var cs=root.querySelector('style.gp-customcss');
  $('gpx_css').value=cs?cs.textContent:'';
  $('gpx_phtml').value=cleanRoot();
}

function copyText(ta){
  function legacy(){
    try{document.execCommand('copy');say('Copiado.');}
    catch(e){say('Selecione o texto e copie com Ctrl+C.');}
  }
  ta.select();
  if(navigator.clipboard&&navigator.clipboard.writeText){
    navigator.clipboard.writeText(ta.value).then(function(){say('Copiado.');},legacy);
  }else{
    legacy();
  }
}

function findReplace(replace){
  var a=$('gpx_find').value,b=$('gpx_repl').value;
  if(!a){say('Digite o texto a localizar.');return;}
  var re=new RegExp(a.replace(/[.*+?^${}()|[\]\\]/g,'\\$&'),$('gpx_case').checked?'g':'gi');
  var walker=document.createTreeWalker(root,NodeFilter.SHOW_TEXT,null);
  var nodes=[],n;
  while((n=walker.nextNode())){
    var p=n.parentNode?n.parentNode.nodeName:'';
    if(p==='STYLE'||p==='SCRIPT'||p==='TEXTAREA')continue;
    nodes.push(n);
  }
  var cnt=0;
  nodes.forEach(function(t){
    var nv=t.nodeValue;
    var out=nv.replace(re,function(){cnt++;return replace?b:arguments[0];});
    if(replace&&out!==nv)t.nodeValue=out;
  });
  if(replace&&cnt)changed();
  say(replace?(cnt+' substituição(ões) feita(s).'):(cnt+' ocorrência(s) encontrada(s).'));
}

function customCss(v){
  var s=root.querySelector('style.gp-customcss');
  if(!v.trim()){
    if(s&&s.parentNode)s.parentNode.removeChild(s);
    changed();
    return;
  }
  if(!s){
    s=document.createElement('style');
    s.className='gp-customcss';
    var ps=root.querySelector('style.gp-pagestyle');
    root.insertBefore(s,ps?ps.nextSibling:root.firstChild);
  }
  s.textContent=v;
  changed();
}

/* ---------- Montagem do painel ---------- */

function buildBlocks(){
  var p=panes.bl;
  p.innerHTML=
    '<div class="gpx-help">Clique antes em um elemento para escolher onde o bloco entra. Sem seleção, ele vai para o fim da página.</div>'+
    '<h4>Blocos prontos</h4><div class="gpx-btns" id="gpx_blist"></div>'+
    '<h4>Blocos com dados</h4>'+
    '<label for="gpx_wa_num">WhatsApp (com DDD)</label><input id="gpx_wa_num" type="text" placeholder="21999999999">'+
    '<label for="gpx_wa_msg">Mensagem inicial</label><input id="gpx_wa_msg" type="text" placeholder="Olá! Gostaria de ajuda.">'+
    '<button type="button" data-ins="wa">Inserir botão de WhatsApp</button>'+
    '<label for="gpx_map_addr">Endereço do mapa</label><input id="gpx_map_addr" type="text" placeholder="Rua, número, cidade">'+
    '<button type="button" data-ins="map">Inserir mapa</button>'+
    '<label for="gpx_cd_date">Data da contagem regressiva</label><input id="gpx_cd_date" type="datetime-local">'+
    '<div class="gpx-btns"><button type="button" data-ins="cd">Inserir contagem</button><button type="button" id="gpx_cd_set">Mudar data do selecionado</button></div>'+
    '<label for="gpx_sp_h">Altura do espaçador (px)</label><input id="gpx_sp_h" type="number" min="4" max="600" value="40">'+
    '<button type="button" data-ins="sp">Inserir espaçador</button>';
  var list=p.querySelector('#gpx_blist');
  BL_LIST.forEach(function(b){
    var bt=document.createElement('button');
    bt.type='button';
    bt.setAttribute('data-ins',b[0]);
    bt.textContent=b[1];
    list.appendChild(bt);
  });
  p.addEventListener('click',function(e){
    var b=e.target.closest?e.target.closest('[data-ins]'):null;
    if(b)insertBlock(b.getAttribute('data-ins'));
  });
  $('gpx_cd_date').value=defDate();
  $('gpx_cd_set').addEventListener('click',function(){
    var s=sel(),c=s?s.closest('.gp-countdown'):null;
    if(!c){say('Selecione uma contagem regressiva primeiro.');return;}
    var v=$('gpx_cd_date').value;
    if(!v){say('Escolha a data.');return;}
    c.setAttribute('data-gp-date',v);
    changed();
    say('Data da contagem atualizada.');
  });
}

function buildPage(){
  var p=panes.pg;
  p.innerHTML='<h4>Aparência geral da página</h4><div class="gpx-grid" id="gpx_pgrid"></div>'+
    '<h4>Versões publicadas</h4>'+
    '<div class="gpx-help">As últimas 25 publicações desta página. Carregar não publica: clique em Publicar depois.</div>'+
    '<div class="gpx-btns"><button type="button" id="gpx_vload">Atualizar lista</button></div>'+
    '<div id="gpx_vers" class="gpx-help"></div>'+
    '<h4>Pendências da página</h4>'+
    '<div class="gpx-btns"><button type="button" id="gpx_scan">Verificar página</button></div>'+
    '<div id="gpx_scanout"></div>';
  var grid=p.querySelector('#gpx_pgrid');
  PGF.forEach(function(f){
    f.id='p_'+f.k;
    grid.appendChild(mkField(f,pgChange,pgClear));
  });
  $('gpx_vload').addEventListener('click',loadVersions);
  $('gpx_scan').addEventListener('click',scanPage);
}

function buildCode(){
  var p=panes.cd;
  p.innerHTML=
    '<h4>HTML do elemento selecionado</h4>'+
    '<div class="gpx-help gpx-nosel">Selecione um elemento na página.</div>'+
    '<div class="gpx-need" hidden><textarea id="gpx_ehtml" class="gpx-code" spellcheck="false"></textarea>'+
    '<div class="gpx-btns"><button type="button" id="gpx_eapply" class="gpe-primary">Aplicar HTML</button><button type="button" id="gpx_ecopy">Copiar</button></div></div>'+
    '<h4>CSS personalizado da página</h4>'+
    '<textarea id="gpx_css" class="gpx-code" spellcheck="false" placeholder=".minha-classe{color:red}"></textarea>'+
    '<div class="gpx-btns"><button type="button" id="gpx_capply" class="gpe-primary">Aplicar CSS</button><button type="button" id="gpx_cclear">Remover CSS</button></div>'+
    '<h4>Localizar e substituir texto</h4>'+
    '<label for="gpx_find">Localizar</label><input id="gpx_find" type="text">'+
    '<label for="gpx_repl">Substituir por</label><input id="gpx_repl" type="text">'+
    '<label><input id="gpx_case" type="checkbox" style="width:auto"> Diferenciar maiúsculas</label>'+
    '<div class="gpx-btns"><button type="button" id="gpx_fcount">Contar</button><button type="button" id="gpx_freplace" class="gpe-primary">Substituir tudo</button></div>'+
    '<h4>HTML da página inteira</h4>'+
    '<textarea id="gpx_phtml" class="gpx-code" spellcheck="false"></textarea>'+
    '<div class="gpx-btns"><button type="button" id="gpx_pcopy">Copiar</button><button type="button" id="gpx_prefresh">Atualizar</button></div>'+
    '<button type="button" id="gpx_papply" class="gpe-danger">Substituir a página pelo HTML acima</button>';

  $('gpx_eapply').addEventListener('click',function(){
    var el=sel();
    if(!el)return;
    var t=document.createElement('template');
    t.innerHTML=safeHtml($('gpx_ehtml').value).trim();
    var first=t.content.firstElementChild;
    if(!first){say('HTML vazio ou inválido.');return;}
    el.replaceWith(t.content);
    changed();
    reselect(first);
    say('HTML aplicado.');
  });
  $('gpx_ecopy').addEventListener('click',function(){copyText($('gpx_ehtml'));});
  $('gpx_capply').addEventListener('click',function(){customCss($('gpx_css').value);say('CSS aplicado.');});
  $('gpx_cclear').addEventListener('click',function(){$('gpx_css').value='';customCss('');say('CSS removido.');});
  $('gpx_fcount').addEventListener('click',function(){findReplace(false);});
  $('gpx_freplace').addEventListener('click',function(){findReplace(true);});
  $('gpx_pcopy').addEventListener('click',function(){copyText($('gpx_phtml'));});
  $('gpx_prefresh').addEventListener('click',fillCode);

  var armed=false,armTimer=null,orig=$('gpx_papply').textContent;
  $('gpx_papply').addEventListener('click',function(){
    var b=this;
    if(!armed){
      armed=true;
      b.textContent='Clique de novo para confirmar';
      armTimer=setTimeout(function(){armed=false;b.textContent=orig;},4000);
      return;
    }
    clearTimeout(armTimer);
    armed=false;
    b.textContent=orig;
    setRoot(safeHtml($('gpx_phtml').value));
    say('Página substituída. Use Desfazer se precisar.');
  });
}

function build(){
  var panel=$('gpePanel');
  var tabs=panel?panel.querySelector('.gpe-tabs'):null;
  var body=panel?panel.querySelector('.gpe-body'):null;
  if(!tabs||!body)return;
  ui=true;

  var row=document.createElement('div');
  row.className='gpe-tabs gpe-tabs2';
  [['st','Estilo'],['ly','Layout'],['fx','Efeitos'],['bl','Blocos'],['pg','Página'],['cd','Código']].forEach(function(t){
    var b=document.createElement('button');
    b.type='button';
    b.setAttribute('data-tab',t[0]);
    b.textContent=t[1];
    b.addEventListener('click',function(){mine=t[0];openTab(t[0]);});
    row.appendChild(b);
  });
  each(tabs.querySelectorAll('[data-tab]'),function(b){
    b.addEventListener('click',function(){mine=null;});
  });
  tabs.parentNode.insertBefore(row,tabs.nextSibling);

  ['st','ly','fx','bl','pg','cd'].forEach(function(n){
    var p=document.createElement('div');
    p.setAttribute('data-pane',n);
    p.hidden=true;
    body.appendChild(p);
    panes[n]=p;
  });

  renderGroups(needBox(panes.st),ST);
  renderGroups(needBox(panes.ly),LY);
  renderGroups(needBox(panes.fx),FX);
  buildBlocks();
  buildPage();
  buildCode();
}

})();
