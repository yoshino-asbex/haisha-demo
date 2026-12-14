/* 地図（Leaflet + 国土地理院 淡色地図タイル）。index.html の renderMap / updateOps から lmDraw() で呼ぶ */
(function(){
  'use strict';
  var TILE='https://cyberjapandata.gsi.go.jp/xyz/pale/{z}/{x}/{y}.png';
  var ATTR='<a href="https://maps.gsi.go.jp/development/ichiran.html" target="_blank" rel="noopener">地理院タイル</a>';
  var INST={};

  function esc(s){return String(s).replace(/[&<>"']/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]})}
  function tipHtml(t){return esc(t).replace(/\n/g,'<br>')}
  function icon(html,w,h){return L.divIcon({className:'lmi',html:html,iconSize:[w,h],iconAnchor:[w/2,h/2]})}

  function build(el){
    var map=L.map(el,{zoomControl:true,attributionControl:true,dragging:!L.Browser.mobile,tap:false,minZoom:5,maxZoom:18,zoomSnap:0.5});
    L.tileLayer(TILE,{maxZoom:18,maxNativeZoom:18,attribution:ATTR}).addTo(map);
    // ページをスクロールしている時に地図が勝手に拡大・縮小しないよう、クリックしてからホイールを効かせる
    map.scrollWheelZoom.disable();
    map.on('click focus',function(){map.scrollWheelZoom.enable()});
    map.on('mouseout blur',function(){map.scrollWheelZoom.disable()});
    var layer=L.layerGroup().addTo(map);
    var inst={map:map,layer:layer,key:null,pendingFit:null,el:el,fitting:false,touched:false,w:0};
    // 自分で動かした後は、自動で表示範囲を戻さない
    map.on('movestart zoomstart',function(){if(!inst.fitting)inst.touched=true});
    // 画面の幅が変わった時（スマホで読み込み直後に幅が確定する等）は、まだ触っていなければ全体表示をやり直す
    if(window.ResizeObserver){new ResizeObserver(function(){var w=el.clientWidth;if(!w||Math.abs(w-inst.w)<8)return;inst.w=w;if(inst.touched){map.invalidateSize()}else fit(inst)}).observe(el)}
    var Fit=L.Control.extend({options:{position:'topleft'},onAdd:function(){
      var b=L.DomUtil.create('div','leaflet-bar lmfit'),a=L.DomUtil.create('a','',b);
      a.href='#';a.title='全体を表示';a.setAttribute('role','button');a.setAttribute('aria-label','全体を表示');a.textContent='全体';
      L.DomEvent.disableClickPropagation(b);
      L.DomEvent.on(a,'click',function(e){L.DomEvent.preventDefault(e);fit(inst)});
      return b}});
    new Fit().addTo(map);
    return inst;
  }

  function fit(inst){
    var pts=inst.pts;if(!pts||!pts.length)return;
    if(!inst.el.clientWidth){inst.pendingFit=true;return}
    inst.map.invalidateSize();
    inst.fitting=true;inst.touched=false;
    inst.map.once('moveend',function(){inst.fitting=false});
    inst.map.fitBounds(L.latLngBounds(pts),{padding:[30,30],maxZoom:13,animate:false});
    inst.fitting=false;inst.pendingFit=false;
  }

  function get(id){
    var host=document.getElementById(id);if(!host)return null;
    var inst=INST[id];
    if(inst&&inst.host===host&&host.contains(inst.el))return inst;
    if(inst){try{inst.map.remove()}catch(e){}}
    host.innerHTML='<div class="lmhead"></div><div class="lmap" role="application" aria-label="地図（ボタン、またはクリックしてからホイールで拡大・縮小できます）"></div><div class="lmnote small mut"></div>';
    var el=host.querySelector('.lmap');
    inst=build(el);inst.host=host;inst.head=host.querySelector('.lmhead');inst.note=host.querySelector('.lmnote');
    INST[id]=inst;return inst;
  }

  function addItem(inst,it){
    var m;
    if(it.k==='line'){
      m=L.polyline(it.pts,{color:it.color,weight:it.w,opacity:it.op,dashArray:it.dash||null,lineJoin:'round',interactive:false});
    }else if(it.k==='dot'){
      var d=it.r||9,sty='width:'+d*2+'px;height:'+d*2+'px;background:'+it.fill+';border:'+it.sw+'px solid '+it.stroke+';opacity:'+(it.op==null?1:it.op)+(it.ring?';box-shadow:0 0 0 3px '+it.ring:'')+(it.tc?';color:'+it.tc:'');
      m=L.marker([it.lat,it.lon],{icon:icon('<div class="lmd" style="'+sty+'">'+esc(it.text||'')+'</div>',d*2+6,d*2+6),keyboard:!!it.click});
    }else if(it.k==='car'){
      var sc='width:26px;height:26px;background:'+it.color+';border:'+(it.bad?3.5:2)+'px solid '+(it.bad?'var(--bad)':'#fff');
      m=L.marker([it.lat,it.lon],{icon:icon('<div class="lmd" style="'+sc+'">'+esc(it.text)+'</div>',30,30),zIndexOffset:1000,keyboard:false});
    }else if(it.k==='depot'){
      m=L.marker([it.lat,it.lon],{icon:icon('<div class="lmdep"><span>'+esc(it.text||'')+'</span></div>',20,20),zIndexOffset:500,keyboard:false});
    }else if(it.k==='lab'){
      m=L.marker([it.lat,it.lon],{icon:L.divIcon({className:'lmi',html:'<div class="lmlab">'+esc(it.text)+'</div>',iconSize:[0,0]}),interactive:false,keyboard:false,zIndexOffset:-500});
    }
    if(!m)return;
    if(it.tip&&m.bindTooltip)m.bindTooltip(tipHtml(it.tip),{direction:'top',offset:[0,-8]});
    if(it.click)m.on('click',it.click);
    m.addTo(inst.layer);
  }

  /* opt: {key, pts:[[lat,lon]...], items:[...], head:'html', note:'html'} */
  window.lmDraw=function(id,opt){
    if(typeof L==='undefined')return;
    var inst=get(id);if(!inst)return;
    inst.pts=opt.pts||[];inst.head.innerHTML=opt.head||'';inst.note.innerHTML=opt.note||'';
    inst.layer.clearLayers();
    (opt.items||[]).forEach(function(it){addItem(inst,it)});
    if(inst.key!==opt.key){inst.key=opt.key;fit(inst)}
    else if(inst.pendingFit)fit(inst);
  };
  /* タブ切り替え後など、表示された時に大きさを合わせ直す */
  window.lmInvalidate=function(){
    Object.keys(INST).forEach(function(id){var i=INST[id];if(!i.el||!i.el.clientWidth)return;i.map.invalidateSize();if(i.pendingFit)fit(i)})
  };
  window.addEventListener('resize',function(){window.lmInvalidate()});
})();
