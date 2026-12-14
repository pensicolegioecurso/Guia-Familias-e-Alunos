(function(){
'use strict';

var root=document.getElementById('gp-root');
var panel=document.getElementById('gpePanel');
if(!root||!panel||typeof window.GP_API==='undefined')return;
var body=panel.querySelector('.gpe-body');
if(!body)return;

function $(id){return document.getElementById(id);}
function say(m){var s=$('gpeStatus');if(s)s.textContent=m||'';}
function changed(){root.dispatchEvent(new Event('input',{bubbles:true}));}
function rpc(name){
  var args=Array.prototype.slice.call(arguments,1);
  if(!window.GP_API||typeof window.GP_API[name]!=='function'){
    return Promise.reject(new Error('API indisponível: '+name));
  }
  return Promise.resolve(window.GP_API[name].apply(window.GP_API,args));
}

var box=document.createElement('div');
box.id='gpeLs';
box.innerHTML=
  '<div id="gpeLsSel" hidden>'+
    '<h4>Lista de opções</h4>'+
    '<div class="hp">Uma linha por opção, no formato: <b>valor | texto exibido | extra</b>. Para calendários, o valor pode ser o link do Drive ou o ID.</div>'+
    '<div class="hp" id="gpeLsFmt"></div>'+
    '<textarea id="gpeLsTa" spellcheck="false"></textarea>'+
    '<div class="bt">'+
      '<button type="button" class="gpe-primary" id="gpeLsApply">Aplicar lista</button>'+
      '<button type="button" id="gpeLsUp">Enviar arquivo e adicionar linha</button>'+
    '</div>'+
  '</div>'+
  '<div id="gpeLsArea" hidden>'+
    '<h4>Unidade desta seção</h4>'+
    '<div class="hp">Precisa ser igual ao campo extra da lista de unidades (ex.: Niterói, Rio de Janeiro).</div>'+
    '<input id="gpeLsAreaIn" type="text">'+
  '</div>';
body.insertBefore(box,body.firstChild);

var cur=null,curSelect=null,curSec=null;

function findSelect(el){
  if(!el)return null;
  if(el.tagName==='SELECT')return el;
  if(el.classList&&el.classList.contains('chooser')){
    var kids=el.children;
    for(var i=0;i<kids.length;i++){
      if(kids[i].tagName==='LABEL'){var s0=kids[i].querySelector('select');if(s0)return s0;}
    }
    return null;
  }
  var l=el.closest?el.closest('label'):null;
  if(l&&root.contains(l)){
    var s=l.querySelector('select');
    if(s)return s;
  }
  return null;
}

function extraAttr(s){
  if(s.id==='unidade-guia')return 'data-area';
  if(s.classList.contains('cal-file'))return 'data-date';
  return '';
}

function driveId(v){
  var m=String(v).match(/\/d\/([\w-]+)/)||String(v).match(/[?&]id=([\w-]+)/);
  return m?m[1]:v;
}

function toText(s){
  var attr=extraAttr(s);
  var out=[];
  Array.prototype.forEach.call(s.options,function(o){
    var line=o.value+' | '+o.textContent;
    if(attr)line+=' | '+(o.getAttribute(attr)||'');
    out.push(line);
  });
  return out.join('\n');
}

function refresh(){
  var el=cur;
  curSelect=findSelect(el);
  curSec=el&&el.closest?el.closest('section[data-area]'):null;
  if(curSec&&!root.contains(curSec))curSec=null;

  $('gpeLsSel').hidden=!curSelect;
  $('gpeLsArea').hidden=!curSec;
  box.style.display='block';

  if(curSelect){
    var attr=extraAttr(curSelect);
    $('gpeLsFmt').textContent=attr==='data-area'
      ?'Extra = grupo do calendário (ex.: Niterói).'
      :attr==='data-date'?'Extra = data de referência (opcional, ex.: 2026-01-16).'
      :'Extra não é usado nesta lista.';
    $('gpeLsTa').value=toText(curSelect);
  }

  function createChooser(){
    var chooser=document.createElement('div');
    chooser.className='chooser';
    chooser.setAttribute('data-key','item');

    var label=document.createElement('label');
    label.textContent='Escolha uma opção';
    var select=document.createElement('select');
    var option=document.createElement('option');
    option.value='novo';
    option.textContent='Nova opção';
    select.appendChild(option);
    label.appendChild(select);
    chooser.appendChild(label);

    var answer=document.createElement('div');
    answer.className='answer';
    answer.setAttribute('aria-live','polite');
    chooser.appendChild(answer);

    var detail={element:chooser,inserted:false};
    document.dispatchEvent(new CustomEvent('gp:insert-element',{detail:detail}));
    if(!detail.inserted)return;

    curSelect=select;
    curSec=null;
    $('gpeLsSel').hidden=false;
    $('gpeLsArea').hidden=true;
    box.style.display='block';
    $('gpeLsFmt').textContent='Extra não é usado nesta lista.';
    $('gpeLsTa').value=toText(select);
    changed();
    say('Seletor criado. Edite as opções e clique em Aplicar lista.');
  }

  document.addEventListener('gp:insert-element',function(ev){
    var d=ev&&ev.detail;
    if(!d||!d.element)return;
    var el=d.element;
    var selected=document.querySelector('[data-gpe-sel]');
    var container=selected&&selected.matches('div,section,article,aside,main,ul,ol,details,form,table,header,footer,nav')?selected:null;
    if(container){
      container.appendChild(el);
    }else if(selected&&selected.parentNode){
      selected.parentNode.insertBefore(el,selected.nextSibling);
    }else{
      var main=document.getElementById('conteudo')||document.getElementById('gp-root');
      if(main)main.appendChild(el);
    }
    d.inserted=true;
    root.dispatchEvent(new Event('input',{bubbles:true}));
  });

  $('gpeCreateChooser').addEventListener('click',createChooser);
  if(curSec)$('gpeLsAreaIn').value=curSec.getAttribute('data-area')||'';
}

function poll(){
  var el=document.body.classList.contains('gpe-on')?root.querySelector('[data-gpe-sel]'):null;
  if(el===cur)return;
  cur=el;
  refresh();
}
setInterval(poll,300);

function directKids(p,tag){
  return Array.prototype.filter.call(p.children,function(c){return c.tagName===tag;});
}

function chooserSelect(ch){
  if(!ch)return null;
  var kids=ch.children;
  for(var i=0;i<kids.length;i++){
    if(kids[i].tagName==='LABEL'){
      var s=kids[i].querySelector('select');
      if(s)return s;
    }
  }
  return null;
}

document.addEventListener('gp:selector-section-deleted',function(ev){
  var d=ev&&ev.detail;
  if(!d||!d.option||!d.chooser)return;
  var s=chooserSelect(d.chooser);
  if(!s)return;
  Array.prototype.forEach.call(s.options,function(o){
    if(o.value===d.option)o.parentNode.removeChild(o);
  });
  d.removed=true;
  curSelect=s;
  $('gpeLsTa').value=toText(s);
  changed();
});

function apply(){
  var s=curSelect;
  if(!s)return;
  var attr=extraAttr(s);
  var isCal=s.classList.contains('cal-file');
  var old={};
  Array.prototype.forEach.call(s.options,function(o){old[o.value]=o.textContent;});

  var rows=[];
  $('gpeLsTa').value.split('\n').forEach(function(line){
    if(!line.trim())return;
    var p=line.split('|').map(function(x){return x.trim();});
    var v=p[0]||'';
    if(isCal)v=driveId(v);
    rows.push({v:v,t:p[1]||v,x:p[2]||''});
  });
  if(!rows.length){say('Digite pelo menos uma opção.');return;}

  var keep=s.value;
  s.innerHTML='';
  rows.forEach(function(r){
    var o=document.createElement('option');
    o.value=r.v;
    o.textContent=r.t;
    if(attr&&r.x)o.setAttribute(attr,r.x);
    s.appendChild(o);
  });
  var has=rows.some(function(r){return r.v===keep;});
  s.value=has?keep:rows[0].v;

  /* Sincroniza as seções de resposta quando a lista pertence a um "chooser" */
  var lab=s.parentElement,ch=lab?lab.parentElement:null;
  var extra='';
  if(lab&&lab.tagName==='LABEL'&&ch&&ch.classList.contains('chooser')){
    var ans=Array.prototype.filter.call(ch.children,function(c){return c.classList.contains('answer');})[0];
    if(ans){
      var vals={};
      rows.forEach(function(r){vals[r.v]=r;});
      var removed=0,added=0;
      directKids(ans,'SECTION').forEach(function(sc){
        if(!sc.hasAttribute('data-option'))return;
        var k=sc.getAttribute('data-option');
        if(!Object.prototype.hasOwnProperty.call(vals,k)){
          sc.parentNode.removeChild(sc);
          removed++;
          return;
        }
        var h2=Array.prototype.filter.call(sc.children,function(c){return c.tagName==='H2';})[0];
        if(h2&&old[k]!==undefined&&h2.textContent.trim()===String(old[k]).trim()){
          h2.textContent=vals[k].t;
        }
      });
      rows.forEach(function(r){
        if(!r.v)return;
        var exists=directKids(ans,'SECTION').some(function(sc){return sc.getAttribute('data-option')===r.v;});
        if(exists)return;
        var sc=document.createElement('section');
        sc.setAttribute('data-option',r.v);
        var h=document.createElement('h2');
        h.textContent=r.t;
        var p=document.createElement('p');
        p.textContent='Escreva aqui o conteúdo.';
        sc.appendChild(h);
        sc.appendChild(p);
        ans.appendChild(sc);
        added++;
      });
      extra=' Seções: '+added+' criada(s), '+removed+' removida(s).';
    }
  }

  changed();
  $('gpeLsTa').value=toText(s);
  say('Lista aplicada.'+extra);
}

function readB64(file){
  return new Promise(function(resolve,reject){
    var r=new FileReader();
    r.onload=function(){var x=String(r.result);resolve(x.slice(x.indexOf(',')+1));};
    r.onerror=function(){reject(new Error('Não foi possível ler o arquivo.'));};
    r.readAsDataURL(file);
  });
}

function pickOne(){
  return new Promise(function(res){
    var i=document.createElement('input');
    i.type='file';
    i.style.display='none';
    i.addEventListener('change',function(){
      res(i.files&&i.files[0]?i.files[0]:null);
      if(i.parentNode)i.parentNode.removeChild(i);
    });
    document.body.appendChild(i);
    i.click();
  });
}

$('gpeLsApply').addEventListener('click',apply);

$('gpeLsUp').addEventListener('click',function(){
  pickOne().then(function(f){
    if(!f)return null;
    if(f.size>15*1048576)throw new Error('Arquivo maior que 15 MB.');
    say('Enviando '+f.name+'...');
    return readB64(f).then(function(b64){return rpc('enviarArquivo',f.name,f.type||'',b64);});
  }).then(function(r){
    if(!r)return;
    var nome=r.nome.replace(/\.[^.]+$/,'');
    var ta=$('gpeLsTa');
    ta.value=(ta.value.replace(/\s+$/,'')+'\n'+r.id+' | '+nome+' | ').replace(/^\n/,'');
    say('Arquivo enviado. Ajuste o texto da linha e clique em Aplicar lista.'+(r.aviso?' '+r.aviso:''));
  }).catch(function(e){say('Erro: '+(e&&e.message?e.message:e));});
});

$('gpeLsAreaIn').addEventListener('change',function(){
  var v=$('gpeLsAreaIn').value.trim();
  if(!curSec||!v)return;
  curSec.setAttribute('data-area',v);
  changed();
  say('Unidade da seção atualizada.');
});

})();
