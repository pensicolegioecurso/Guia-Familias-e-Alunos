(function(){
'use strict';

var expanded=false;

function qa(s,r){return Array.prototype.slice.call((r||document).querySelectorAll(s));}
function byId(i){return document.getElementById(i);}

/* Seletores "O que você quer fazer?" (mostram uma resposta por vez) */
function updateChooser(ch){
  var sel=ch.querySelector(':scope > label > select');
  var ans=ch.querySelector(':scope > .answer');
  if(!sel||!ans)return;
  qa(':scope > section[data-option]',ans).forEach(function(s){
    s.hidden=!expanded&&s.getAttribute('data-option')!==sel.value;
  });
}

/* Calendário: mostra o arquivo do Drive escolhido */
function renderCal(sec,show){
  var view=sec.querySelector('.calendar-view');
  var sel=sec.querySelector('select.cal-file');
  if(!view)return;
  view.textContent='';
  if(!show||expanded||!sel||!sel.value)return;
  var opt=sel.options[sel.selectedIndex];
  var f=document.createElement('iframe');
  f.className='cal-frame';
  f.setAttribute('src','https://drive.google.com/file/d/'+encodeURIComponent(sel.value)+'/preview');
  f.setAttribute('title','Calendário: '+opt.textContent);
  f.setAttribute('loading','lazy');
  var a=document.createElement('a');
  a.className='guide-link';
  a.setAttribute('href','https://drive.google.com/file/d/'+encodeURIComponent(sel.value)+'/view');
  a.setAttribute('target','_self');
  a.textContent='Abrir arquivo →';
  view.appendChild(f);
  view.appendChild(a);
}

function updateCal(){
  var sel=byId('unidade-guia');
  if(!sel)return;
  var opt=sel.options[sel.selectedIndex];
  var area=(opt&&sel.value)?(opt.getAttribute('data-area')||''):'';
  var title=byId('calendar-title');
  if(title)title.textContent=(sel.value&&!expanded)?'Calendário · '+opt.textContent:'';
  qa('section[data-area]').forEach(function(s){
    var visible=expanded||s.getAttribute('data-area')===area;
    s.hidden=!visible;
    renderCal(s,visible);
  });
}

/* Catálogo de uniformes: contagem e filtro por categoria */
function catOf(p){
  var c=p.querySelector('.piece-cat');
  return c?c.textContent.trim():'';
}

function updateCatalog(){
  qa('.catalog-layout').forEach(function(lay){
    var oldBar=lay.querySelector('.cat-bar');
    if(oldBar&&oldBar.parentNode)oldBar.parentNode.removeChild(oldBar);

    var pieces=qa('.piece',lay);
    var total=lay.querySelector('.piece-count');

    if(expanded){
      pieces.forEach(function(p){p.hidden=false;});
      if(total)total.textContent='';
      return;
    }

    var cats=[];
    pieces.forEach(function(p){
      var c=catOf(p);
      if(c&&cats.indexOf(c)<0)cats.push(c);
    });

    var active=lay.__cat||'';
    if(active&&cats.indexOf(active)<0)active='';
    lay.__cat=active;

    if(cats.length>1&&pieces.length){
      var bar=document.createElement('div');
      bar.className='cat-bar';
      bar.setAttribute('aria-label','Categoria da peça');
      ['Todas'].concat(cats).forEach(function(c,i){
        var b=document.createElement('button');
        b.type='button';
        b.textContent=c;
        b.setAttribute('data-cat',i===0?'':c);
        b.setAttribute('aria-pressed',String((i===0&&!active)||c===active));
        bar.appendChild(b);
      });
      var lh=lay.querySelector('.lineheading');
      if(lh&&lh.parentNode)lh.parentNode.insertBefore(bar,lh.nextSibling);
      else pieces[0].parentNode.insertBefore(bar,pieces[0]);
    }

    var n=0;
    pieces.forEach(function(p){
      var show=!active||catOf(p)===active;
      p.hidden=!show;
      if(show)n++;
    });
    if(total)total.textContent=n+(n===1?' peça':' peças');
  });
}

/* Primeiros passos: contador */
function updateTasks(){
  var c=byId('count');
  if(!c)return;
  var boxes=qa('.task input[type="checkbox"]');
  var n=boxes.filter(function(b){return b.checked;}).length;
  c.textContent=n+' de '+boxes.length+' passos concluídos';
}

function resetTasks(){
  qa('.task input[type="checkbox"]').forEach(function(b){b.checked=false;});
  updateTasks();
}

function refreshAll(){
  qa('.chooser').forEach(updateChooser);
  updateCal();
  updateCatalog();
  resetTasks();
}

document.addEventListener('change',function(e){
  var t=e.target;
  if(!t||!t.closest)return;
  if(t.id==='unidade-guia'){updateCal();return;}
  if(t.matches('select.cal-file')){renderCal(t.closest('section'),true);return;}
  if(t.matches('.task input[type="checkbox"]')){updateTasks();return;}
  var lab=t.closest('label');
  var ch=lab?lab.parentElement:null;
  if(ch&&ch.classList.contains('chooser'))updateChooser(ch);
});

function closeLightbox(){
  qa('.gp-lightbox').forEach(function(o){if(o.parentNode)o.parentNode.removeChild(o);});
}

document.addEventListener('keydown',function(e){
  if(e.key==='Escape')closeLightbox();
});

document.addEventListener('click',function(e){
  var t=e.target;
  if(!t||!t.closest)return;
  var editingNow=document.body.classList.contains('gpe-on');

  /* Filtro de categoria do catálogo */
  var cb=t.closest('.cat-bar button');
  if(cb&&!editingNow){
    var lay=cb.closest('.catalog-layout');
    if(lay){
      lay.__cat=cb.getAttribute('data-cat')||'';
      updateCatalog();
    }
    return;
  }

  /* Ampliar foto de peça ou do uniforme no corpo */
  var im=t.closest('.piece img, .look img');
  if(im&&!editingNow){
    var o=document.createElement('div');
    o.className='gp-lightbox';
    var big=document.createElement('img');
    big.src=im.currentSrc||im.src;
    big.alt=im.alt||'';
    o.appendChild(big);
    o.addEventListener('click',closeLightbox);
    document.body.appendChild(o);
    return;
  }

  /* Links internos (#secao) dentro do Apps Script/Google Sites */
  var a=t.closest('a[href^="#"]');
  if(!a)return;
  var id=a.getAttribute('href').slice(1);
  var alvo=id?document.getElementById(id):document.body;
  if(alvo){
    e.preventDefault();
    alvo.scrollIntoView({behavior:'smooth'});
  }
});

/* Integração com o editor: no modo de edição, tudo fica visível e editável */
document.addEventListener('gp:editar',function(){expanded=true;refreshAll();});
document.addEventListener('gp:conteudo',refreshAll);

new MutationObserver(function(){
  if(expanded&&!document.body.classList.contains('gpe-on')){
    expanded=false;
    refreshAll();
  }
}).observe(document.body,{attributes:true,attributeFilter:['class']});

refreshAll();

})();
