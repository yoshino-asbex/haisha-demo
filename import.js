/* 取り込み機能：Excel/CSV/貼り付け/注文書の画像 → 配送先・車両 → 配車 */
(function(){
'use strict';
var KEY_GEM='ai-shindan-gemini-key', KEY_GEO='haisha-geocache-v1', KEY_MODEL='haisha-gemini-model';
var MAX_STOPS=300;
var store={get:function(k){try{return localStorage.getItem(k)}catch(e){return null}},set:function(k,v){try{localStorage.setItem(k,v)}catch(e){}},del:function(k){try{localStorage.removeItem(k)}catch(e){}}};
var $=function(id){return document.getElementById(id)};
var pending=null,lastTables=null,lastOver={},mapOpen=false;

/* ---------- 見出しの読み取り ---------- */
var SPEC_STOP={
  date:['配送日','納品日','配達日','出荷日','納品予定日','日付'],
  area:['エリア','配送エリア','地域','方面','担当エリア'],
  tw2a:['時間指定2開始','第2時間指定開始','時間帯2開始','指定開始2'],
  tw2b:['時間指定2終了','第2時間指定終了','時間帯2終了','指定終了2'],
  vol:['容積','容積(m3)','容積(㎥)','体積','パレット数','個数','ケース数'],
  grp:['区分','荷姿','商品区分','混載区分','品目区分'],
  tw0:['時間指定開始','指定開始','開始時間','納品開始','開始'],
  tw1:['時間指定終了','指定終了','終了時間','納品終了','終了'],
  tw:['時間指定','指定時間','納品時間帯','時間帯'],
  name:['届け先名','届先名','届け先','届先','納品先','納入先','名称','顧客名','得意先','配送先','荷受人','お届け先'],
  addr:['住所','届け先住所','届先住所','納品先住所','所在地','お届け先住所'],
  lat:['緯度','lat','latitude'],
  lon:['経度','lng','lon','longitude'],
  w:['荷量','荷量(kg)','重量','重量(kg)','数量','kg','荷物重量'],
  temp:['温度帯','温度','温度管理','配送温度帯','品温'],
  allow:['指定車両','配送可能車両','車両指定','担当車両','配送車両'],
  svc:['荷降ろし時間','荷降ろし時間(分)','作業時間','作業時間(分)','荷卸し時間','荷卸時間','荷降ろし']
};
var SPEC_VEH={
  vname:['車両名','車両','号車','車番'],
  cap:['積載量','積載量(kg)','最大積載量','積載(kg)','積載'],
  driver:['ドライバー名','ドライバー','運転者','乗務員'],
  vtemp:['温度帯','温度管理','冷凍冷蔵','架装','車種区分'],
  vstart:['運行開始時刻','運行開始','出庫時刻','出発時刻','開始時刻','始業時刻'],
  vtrips:['回転数','最大回転数','1日の回転数','便数','最大便数'],
  vareas:['担当エリア','担当地域','対応エリア'],
  vdepot:['出発地住所','出発地','出庫拠点','拠点住所','デポ住所','デポ'],
  vcapvol:['容積上限','最大容積','容積(上限)','積載容積'],
  vcont:['連続運転の上限','連続運転上限','連続運転時間'],
  vcbrk:['連続運転後の休憩','連続運転休憩','連続運転後休憩'],
  vusable:['使用可否','使用','稼働','稼働可否','使用する'],
  vmaxdist:['最大走行距離','走行距離上限','最大距離'],
  vmindist:['最小走行距離','走行距離下限','最小距離'],
  vmaxstops:['最大件数','件数上限','最大配送件数','最大軒数'],
  vminstops:['最小件数','件数下限','最小配送件数','最小軒数'],
  vmaxload:['最大積載率','積載率上限'],
  vminload:['最小積載率','積載率下限'],
  vdrive:['運転時間の上限','運転時間上限','運転上限','最大運転時間','運転時間'],
  vduty:['拘束時間の上限','拘束時間上限','拘束上限','最大拘束時間','拘束時間'],
  vlunchmin:['昼休憩時間','昼休憩の長さ','昼休憩(分)','昼休憩分','昼休み時間','休憩時間(分)'],
  vlunch:['昼休憩開始時刻','昼休憩開始','昼休み開始','昼休憩','休憩開始時刻'],
  kmcost:['距離あたり費用','距離あたり費用(円/km)','円/km','km単価','費用']
};
function canon(h){return String(h==null?'':h).replace(/[\s　]/g,'').replace(/（/g,'(').replace(/）/g,')').toLowerCase()}
function mapCols(row,spec){
  var cols={},used={},keys=Object.keys(spec),h=row.map(canon),i;
  keys.forEach(function(k){for(i=0;i<h.length;i++){if(used[i]||!h[i])continue;
    if(spec[k].some(function(s){return canon(s)===h[i]})){cols[k]=i;used[i]=1;break}}});
  keys.forEach(function(k){if(cols[k]!==undefined)return;for(i=0;i<h.length;i++){if(used[i]||!h[i])continue;
    if(spec[k].some(function(s){var c=canon(s);return c.length>=2&&h[i].indexOf(c)>=0})){cols[k]=i;used[i]=1;break}}});
  return cols;
}
function classify(rows){
  for(var ri=0;ri<Math.min(6,rows.length);ri++){
    var v=mapCols(rows[ri],SPEC_VEH);
    if(v.cap!==undefined&&(v.vname!==undefined||v.driver!==undefined||v.kmcost!==undefined))return {kind:'veh',row:ri,cols:v};
    var s=mapCols(rows[ri],SPEC_STOP);
    if((s.name!==undefined||s.addr!==undefined)&&Object.keys(s).length>=2)return {kind:'stop',row:ri,cols:s};
  }
  return null;
}

/* ---------- 値の読み取り ---------- */
function half(s){return String(s).replace(/[０-９．－：]/g,function(c){return c==='：'?':':c==='－'?'-':String.fromCharCode(c.charCodeAt(0)-0xFEE0)})}
function num(v){
  if(typeof v==='number')return isFinite(v)?v:null;
  if(v==null||v==='')return null;
  var t=half(v).replace(/,/g,'').match(/-?\d+(\.\d+)?/);return t?parseFloat(t[0]):null;
}
function parseTime(v){
  if(v==null||v==='')return null;
  if(typeof v==='number'){if(v>=0&&v<1)return Math.round(v*1440);if(v>=1&&v<=24&&v===Math.floor(v))return v*60;return null}
  var t=half(v).match(/(\d{1,2})\s*[:時]\s*(\d{1,2})?/);
  if(t)return (+t[1])*60+(+(t[2]||0))+(/翌/.test(String(v))?1440:0);
  var t2=half(v).match(/^\s*(\d{1,2})\s*$/);return t2&&+t2[1]<=24?(+t2[1])*60:null;
}
function fixEnd(a,b){return a!=null&&b!=null&&b<a?b+1440:b}
function parseRange(v){
  if(typeof v!=='string')return null;
  var p=half(v).split(/[-~〜～–—]|から|ー/);if(p.length<2)return null;
  var a=parseTime(p[0].trim()),b=parseTime(p[1].trim());if(a!=null&&b!=null&&b<a)b+=1440;return a!=null&&b!=null?[a,b]:null;
}
function validPos(lat,lon){
  if(lat==null||lon==null)return null;
  if(lat>100&&lon<100){var t=lat;lat=lon;lon=t}
  return lat>=20&&lat<=46&&lon>=122&&lon<=154?{lat:lat,lon:lon}:null;
}
function parseTemp(v){var t=String(v==null?'':v);if(/冷凍|フローズン|frozen/i.test(t))return 2;if(/冷蔵|チルド|定温|chill|cool/i.test(t))return 1;return 0}
function parseDur(v){
  if(v==null||v==='')return null;
  var m;
  if(typeof v==='number'){m=(v>0&&v<1)?Math.round(v*1440):(v<=24?v*60:v)}
  else{var t=half(v);if(/:/.test(t))m=parseTime(t);else{var n=num(t);if(n==null)return null;m=/分/.test(t)?n:(n<=24?n*60:n)}}
  return m!=null&&m>=60&&m<=1440?m:null;
}
function parseDur2(v){var m=parseDur(v);return m!=null&&m>=30?m:null}
function parseUsable(v){if(v==null||v==='')return null;var t=half(String(v)).trim();if(/^(0|×|✕|不可|不|否|いいえ|no|false|停止|休|使わない|使用しない)/i.test(t))return false;if(/^(1|○|〇|◯|可|はい|yes|true|使用|稼働)/i.test(t))return true;return null}
function pct(v){var n=num(typeof v==='string'?v.replace(/[%％]/g,''):v);if(n==null)return null;if(n>0&&n<=1.5&&String(v).indexOf('%')<0&&String(v).indexOf('％')<0)n=n*100;return n>0&&n<=300?Math.round(n*10)/10:null}
function pad2(n){n=+n;return (n<10?'0':'')+n}
function dateKey(v){
  if(v==null||v==='')return '';
  var d=null;
  if(typeof v==='number'&&v>20000&&v<80000)d=new Date(Date.UTC(1899,11,30)+Math.round(v)*86400000);
  if(d)return d.getUTCFullYear()+'-'+pad2(d.getUTCMonth()+1)+'-'+pad2(d.getUTCDate());
  var s=half(String(v)).trim(),m=s.match(/(\d{4})\s*[\/\-年.]\s*(\d{1,2})\s*[\/\-月.]\s*(\d{1,2})/);
  if(m)return m[1]+'-'+pad2(m[2])+'-'+pad2(m[3]);
  m=s.match(/(\d{1,2})\s*[\/月]\s*(\d{1,2})/);if(m)return '0000-'+pad2(m[1])+'-'+pad2(m[2]);
  return s.slice(0,12);
}
function dayLabel(k){
  if(k==='')return '日付なし';
  var m=k.match(/^(\d{4})-(\d\d)-(\d\d)$/);if(!m)return k;
  var w=m[1]==='0000'?'':'（'+'日月火水木金土'.charAt(new Date(+m[1],+m[2]-1,+m[3]).getDay())+'）';
  return (+m[2])+'/'+(+m[3])+w;
}
function splitList(v){var a=String(v==null?'':v).split(/[,、，\/／・;；\s]+/).map(function(x){return x.trim()}).filter(Boolean);return a.length?a:null}
function deriveArea(addr){var m=String(addr||'').match(/(?:[^\s　]{2,3}[都道府県])?([^\s　0-9０-９]{1,6}?[市区町村])/);return m?m[1]:''}
function cell(r,cols,k){return cols[k]===undefined?'':r[cols[k]]}

function rowsToStops(rows,info){
  var out=[];
  for(var i=info.row+1;i<rows.length;i++){
    var r=rows[i],c=info.cols;
    if(!r||r.every(function(x){return x===''||x==null}))continue;
    var name=String(cell(r,c,'name')||'').trim(),addr=String(cell(r,c,'addr')||'').trim();
    if(!name&&!addr)continue;
    var pos=validPos(num(cell(r,c,'lat')),num(cell(r,c,'lon')));
    var t0=parseTime(cell(r,c,'tw0')),t1=parseTime(cell(r,c,'tw1'));
    if(t0==null&&t1==null){var rg=parseRange(cell(r,c,'tw'));if(rg){t0=rg[0];t1=rg[1]}}
    if(t0!=null&&t1!=null&&t1<t0)t1+=1440;
    out.push({name:name||addr.slice(0,14),addr:addr,pos:pos,w:num(cell(r,c,'w')),temp:parseTemp(cell(r,c,'temp')),svc:num(cell(r,c,'svc')),tw0:t0,tw1:t1,allowRaw:String(cell(r,c,'allow')||'').trim(),tw2a:parseTime(cell(r,c,'tw2a')),tw2b:fixEnd(parseTime(cell(r,c,'tw2a')),parseTime(cell(r,c,'tw2b'))),vol:num(cell(r,c,'vol')),grp:String(cell(r,c,'grp')||'').trim(),date:dateKey(cell(r,c,'date')),area:String(cell(r,c,'area')||'').trim(),msgs:[]});
  }
  return out;
}
function rowsToVehicles(rows,info){
  var out=[];
  for(var i=info.row+1;i<rows.length;i++){
    var r=rows[i],c=info.cols;
    if(!r||r.every(function(x){return x===''||x==null}))continue;
    var cap=num(cell(r,c,'cap'));if(cap==null)continue;
    if(cap<=30)cap=cap*1000;
    var k=num(cell(r,c,'kmcost'));
    out.push({name:String(cell(r,c,'vname')||'').trim()||((out.length+1)+'号車'),cap:cap,temp:parseTemp(cell(r,c,'vtemp')),start:parseTime(cell(r,c,'vstart')),lunchFrom:parseTime(cell(r,c,'vlunch')),lunchMin:num(cell(r,c,'vlunchmin')),maxDuty:parseDur(cell(r,c,'vduty')),maxDrive:parseDur(cell(r,c,'vdrive')),capVol:num(cell(r,c,'vcapvol')),trips:num(cell(r,c,'vtrips')),areas:splitList(cell(r,c,'vareas')),depotAddr:String(cell(r,c,'vdepot')||'').trim(),contMax:parseDur2(cell(r,c,'vcont')),contBrk:num(cell(r,c,'vcbrk')),usable:parseUsable(cell(r,c,'vusable')),maxDist:num(cell(r,c,'vmaxdist')),minDist:num(cell(r,c,'vmindist')),maxStops:num(cell(r,c,'vmaxstops')),minStops:num(cell(r,c,'vminstops')),maxLoad:pct(cell(r,c,'vmaxload')),minLoad:pct(cell(r,c,'vminload')),driver:String(cell(r,c,'driver')||'').trim()||('ドライバー'+String.fromCharCode(65+out.length%26)),kmCost:k||((cap>=3000?CFG.km4:CFG.km2)+tempCost(parseTemp(cell(r,c,'vtemp'))))});
  }
  return out;
}

/* ---------- ファイル・貼り付けの読み込み ---------- */
function decodeText(buf){
  var t;try{t=new TextDecoder('utf-8',{fatal:true}).decode(buf)}catch(e){t=new TextDecoder('shift_jis').decode(buf)}
  return t.replace(/^﻿/,'');
}
async function readFiles(files){
  if(typeof XLSX==='undefined')throw new Error('Excelを読む部品を読み込めませんでした。ネットワークを確認してください。');
  var tables=[];
  for(var i=0;i<files.length;i++){
    var f=files[i],buf=await f.arrayBuffer(),wb;
    if(/\.(xlsx|xlsm|xls)$/i.test(f.name))wb=XLSX.read(buf,{type:'array'});
    else wb=XLSX.read(decodeText(buf),{type:'string',raw:true});
    wb.SheetNames.forEach(function(n){
      tables.push({label:f.name+(wb.SheetNames.length>1?' / '+n:''),rows:XLSX.utils.sheet_to_json(wb.Sheets[n],{header:1,raw:true,defval:''})});
    });
  }
  return tables;
}
function parsePaste(text){
  var lines=text.replace(/\r/g,'').split('\n').filter(function(l){return l.trim()!==''});
  var tab=lines.some(function(l){return l.indexOf('\t')>=0}),sep=tab?'\t':',';
  return [{label:'貼り付け',rows:lines.map(function(l){return l.split(sep).map(function(x){return x.trim().replace(/^"|"$/g,'')})})}];
}

/* ---------- 住所 → 位置（国土地理院） ---------- */
function loadCache(){try{return JSON.parse(store.get(KEY_GEO)||'{}')}catch(e){return {}}}
var sleep=function(ms){return new Promise(function(r){setTimeout(r,ms)})};
async function geocode(addr){
  var cache=loadCache();if(cache[addr])return cache[addr];
  var a=addr.replace(/[\s　].*$/,''),b=a.replace(/[0-9０-９一二三四五六七八九十丁目番地号\-－ー−]+$/,'');
  var qs=[addr,a,b].filter(function(q,i,arr){return q&&arr.indexOf(q)===i});
  for(var i=0;i<qs.length;i++){
    var res=await fetch('https://msearch.gsi.go.jp/address-search/AddressSearch?q='+encodeURIComponent(qs[i]));
    if(!res.ok)throw new Error('住所検索につながりませんでした（'+res.status+'）');
    var j=await res.json();
    if(j&&j.length){var g={lat:j[0].geometry.coordinates[1],lon:j[0].geometry.coordinates[0],title:j[0].properties.title,exact:qs[i]===addr};
      cache[addr]=g;store.set(KEY_GEO,JSON.stringify(cache));return g}
    await sleep(120);
  }
  return null;
}
async function geocodeItems(items){
  var todo=items.filter(function(it){return !it.pos&&it.addr});
  for(var i=0;i<todo.length;i++){
    status('住所から位置を調べています… '+(i+1)+'/'+todo.length);
    var cached=!!loadCache()[todo[i].addr];
    try{var g=await geocode(todo[i].addr);if(g){todo[i].pos={lat:g.lat,lon:g.lon};todo[i].posNote=g.exact?g.title:'町名までの目安：'+g.title}}
    catch(e){throw e}
    if(!cached)await sleep(150);
  }
}

/* ---------- 取り込みの流れ ---------- */
function status(msg,cls){var e=$('imp-status');e.textContent=msg||'';e.className='small'+(cls?' '+cls:'')}
async function ingest(tables,over){
  lastTables=tables;lastOver=over||{};
  var stops=[],veh=[],found=false;
  tables.forEach(function(t,ti){
    var info=lastOver[ti]||classify(t.rows);t.info=info||null;if(!info||!Object.keys(info.cols).length)return;found=true;
    if(info.kind==='veh')veh=veh.concat(rowsToVehicles(t.rows,info));
    else stops=stops.concat(rowsToStops(t.rows,info));
  });
  if(!stops.length){
    status(found?'配送先の行が見つかりませんでした。':'配送先の表が見つかりません。1行目に「届け先名」「住所」「荷量」などの見出しが必要です。ひな形をご利用ください。','err');pending=null;mapOpen=true;$('imp-result').innerHTML=mappingPanel(tables);return;
  }
  if(stops.length>MAX_STOPS){status('配送先が多すぎるため、先頭の'+MAX_STOPS+'件だけ使います。','err');stops=stops.slice(0,MAX_STOPS)}
  await geocodeItems(stops);
  var wdef=num($('w-def').value)||0;
  stops.forEach(function(it){
    if(!it.pos)it.msgs.push(it.addr?'位置が分かりません（住所を確認してください）':'住所も緯度経度もありません');
    if(!(it.w>0)){if(wdef>0){it.w=wdef;it.msgs.push('荷量が空のため仮に'+wdef+'kg')}else it.msgs.push('荷量がありません')}
    it.ok=!!it.pos&&it.w>0;
  });
  pending={stops:stops,veh:veh};
  status('');showPreview();
}
function twText(it){
  if(it.tw0==null&&it.tw1==null)return '終日';
  return hm(it.tw0==null?0:it.tw0)+'〜'+(it.tw1==null?'':hm(it.tw1));
}
function showPreview(){
  var p=pending,okN=p.stops.filter(function(x){return x.ok}).length,ng=p.stops.length-okN;
  var h='<div class="card" style="margin-top:6px"><h2>読み取り結果<small>配送先 '+p.stops.length+'件'+(p.veh.length?'・車両 '+p.veh.length+'台':'')+'</small></h2>'+
   '<div class="tblwrap"><table><thead><tr><th class="r">#</th><th>届け先</th><th>住所</th><th class="r">荷量</th><th>温度帯</th><th>時間指定</th><th>位置</th><th>状態</th></tr></thead><tbody>';
  p.stops.forEach(function(it,i){
    var st=it.ok?(it.msgs.length?'<span class="warn">'+esc(it.msgs.join(' / '))+'</span>':'<span class="good">OK</span>'):'<span class="bad">'+esc(it.msgs.join(' / '))+'（この行は使いません）</span>';
    h+='<tr><td class="r">'+(i+1)+'</td><td class="name">'+esc(it.name)+'</td><td class="name">'+esc(it.addr)+'</td><td class="r">'+(it.w!=null?it.w+'kg':'')+'</td><td>'+tempLabel(it.temp||0,false)+'</td><td>'+twText(it)+'</td><td class="name">'+(it.pos?esc(it.posNote||(it.pos.lat.toFixed(4)+', '+it.pos.lon.toFixed(4))):'')+'</td><td class="name">'+st+'</td></tr>';
  });
  h+='</tbody></table></div>';
  if(p.veh.length)h+='<p class="small">車両：'+p.veh.map(function(v){return esc(v.name)+'('+v.cap+'kg'+(v.temp?'・'+TEMP[v.temp]:'')+(v.start!=null?'・'+hm(v.start)+'開始':'')+(v.lunchFrom!=null?'・昼休憩'+hm(v.lunchFrom)+'〜':'')+(v.lunchMin!=null?'・昼休憩'+v.lunchMin+'分':'')+(v.maxDuty!=null?'・拘束上限'+(v.maxDuty/60)+'時間':'')+(v.maxDrive!=null?'・運転上限'+(v.maxDrive/60)+'時間':'')+(v.usable===false?'・使用しない':'')+(v.trips>1?'・'+v.trips+'回転':'')+(v.depotAddr?'・出発：'+esc(v.depotAddr):'')+(v.areas?'・担当'+esc(v.areas.join('/')):'')+(v.maxDist!=null?'・最大'+v.maxDist+'km':'')+(v.maxStops!=null?'・最大'+v.maxStops+'件':'')+(v.maxLoad!=null?'・積載率'+v.maxLoad+'%まで':'')+')'}).join('、')+'</p>';
  h+='<p><button type="button" id="imp-go" class="primary"'+(okN?'':' disabled')+'>'+okN+'件で配車する</button> <button type="button" id="imp-cancel">やめる</button>'+(ng?' <span class="bad small">'+ng+'件は使えません</span>':'')+'</p></div>';
  $('imp-result').innerHTML=h+(lastTables?mappingPanel(lastTables):'');
}

async function applyImport(){
  var p=pending;if(!p)return;
  var btn=$('imp-go');if(btn)btn.disabled=true;
  try{
    status('出発地の位置を調べています…');
    var dname=$('dp-name').value.trim()||'デポ',daddr=$('dp-addr').value.trim(),depot=null;
    if(daddr&&daddr===DEFAULT_DEPOT_ADDR&&dname===DEFAULT_DEPOT.name)depot={lat:DEFAULT_DEPOT.lat,lon:DEFAULT_DEPOT.lon};
    else if(daddr){var g=await geocode(daddr);if(g)depot={lat:g.lat,lon:g.lon}}
    if(!depot){status('出発地の住所から位置を調べられませんでした。住所を確認してください。','err');if(btn)btn.disabled=false;return}
    var stops=[{id:0,name:dname,lat:depot.lat,lon:depot.lon}],id=0;
    p.stops.filter(function(x){return x.ok}).forEach(function(it){id++;
      var svc=it.svc>0?it.svc:autoSvc(it.w);
      stops.push({id:id,name:it.name,area:it.area||deriveArea(it.addr),lat:it.pos.lat,lon:it.pos.lon,w:it.w,temp:it.temp||0,svc:svc,svcAuto:!(it.svc>0),tw0:it.tw0==null?0:it.tw0,tw1:it.tw1==null?2880:it.tw1,addr:it.addr||'',allowRaw:it.allowRaw||'',tw2a:(it.tw2a!=null&&it.tw2b!=null)?it.tw2a:null,tw2b:(it.tw2a!=null&&it.tw2b!=null)?it.tw2b:null,vol:it.vol>0?it.vol:0,grp:it.grp||'',date:it.date||''});
    });
    var V=[],wT=[0,0,0];
    stops.forEach(function(x,k){if(k)wT[x.temp||0]+=x.w});
    if(p.veh.length){p.veh.forEach(function(v,i){V.push({idx:i,name:v.name,cls:v.cap>=1000?(Math.round(v.cap/100)/10)+'t':v.cap+'kg',temp:v.temp||0,start:v.start==null?null:v.start,lunchFrom:v.lunchFrom==null?null:v.lunchFrom,lunchMin:v.lunchMin==null?null:v.lunchMin,maxDuty:v.maxDuty==null?null:v.maxDuty,maxDrive:v.maxDrive==null?null:v.maxDrive,capVol:v.capVol==null?null:v.capVol,contMax:v.contMax==null?null:v.contMax,contBrk:v.contBrk==null?null:v.contBrk,usable:v.usable===false?false:true,maxDist:v.maxDist==null?null:v.maxDist,minDist:v.minDist==null?null:v.minDist,maxStops:v.maxStops==null?null:v.maxStops,minStops:v.minStops==null?null:v.minStops,maxLoad:v.maxLoad==null?null:v.maxLoad,minLoad:v.minLoad==null?null:v.minLoad,trips:v.trips>1?Math.round(v.trips):null,areas:v.areas&&v.areas.length?v.areas:null,depotAddr:v.depotAddr||'',cap:v.cap,kmCost:v.kmCost,driver:v.driver,color:COLORS[i%COLORS.length]})})}
    else{
      var n4=num($('n4').value),n2=num($('n2').value),nc=num($('n-c').value),nf=num($('n-f').value),cap=CFG.cap4;
      if(nf==null)nf=wT[2]>0?Math.ceil((wT[2]+(CFG.mix?wT[1]:0))*1.3/cap):0;
      if(nc==null)nc=wT[1]>0&&!(CFG.mix&&nf>0)?Math.ceil(wT[1]*1.3/cap):0;
      if(n4==null&&n2==null){n4=wT[0]>0?Math.max(1,Math.ceil(wT[0]*1.3/cap)):0;n2=Math.ceil(n4/2)}
      n4=n4||0;n2=n2||0;var k=0,q;
      for(q=0;q<n4;q++)V.push(mkVehicle(k++,true,0));
      for(q=0;q<nc;q++)V.push(mkVehicle(k++,true,1));
      for(q=0;q<nf;q++)V.push(mkVehicle(k++,true,2));
      for(q=0;q<n2;q++)V.push(mkVehicle(k++,false,0));
    }
    if(!V.length){status('車両が0台です。台数を入れてください。','err');if(btn)btn.disabled=false;return}
    var daddrs=[],extra=[];
    V.forEach(function(v){if(v.depotAddr&&v.depotAddr!==daddr&&v.depotAddr!==dname&&daddrs.indexOf(v.depotAddr)<0)daddrs.push(v.depotAddr)});
    for(var di=0;di<daddrs.length;di++){
      status('車両の出発地を調べています… '+(di+1)+'/'+daddrs.length);
      var gg=await geocode(daddrs[di]);
      if(!gg){status('出発地の住所から位置を調べられませんでした：'+daddrs[di],'err');if(btn)btn.disabled=false;return}
      extra.push({name:daddrs[di].replace(/^.{2,3}[都道府県]/,'').slice(0,12)+'（出発地）',area:'',lat:gg.lat,lon:gg.lon,depot:true,addr:daddrs[di]});
    }
    V.forEach(function(v){var o=v.depotAddr?daddrs.indexOf(v.depotAddr):-1;v.depotOrd=o>=0?o:null});
    var unk=[];
    stops.forEach(function(x){if(!x.allowRaw)return;var ids=[];
      x.allowRaw.split(/[,、，\/／・;；\s]+/).forEach(function(nm){nm=canon(nm);if(!nm)return;
        var hit=V.filter(function(v){var c=canon(v.name);return c===nm||c===nm+'号車'||c.replace('号車','')===nm});
        if(hit.length)ids.push(hit[0].idx);else unk.push(nm)});
      if(ids.length)x.allow=ids;delete x.allowRaw});
    if(unk.length)status('指定車両に、車両の表にない名前があります（無視しました）：'+unk.slice(0,5).join('、'),'warn');
    var maxCap=Math.max.apply(null,V.map(function(v){return v.cap*(v.maxLoad!=null?v.maxLoad/100:1)})),ns=[stops[0]],nSplit=0;
    stops.slice(1).forEach(function(x){
      if(x.w>maxCap&&maxCap>0){var n=Math.ceil(x.w/maxCap),per=Math.floor(x.w/n/10)*10||Math.floor(x.w/n),left=x.w,k;nSplit++;
        for(k=1;k<=n;k++){var c=Object.assign({},x),pw=k<n?per:left;c.w=pw;left-=pw;c.vol=x.vol?Math.round(x.vol*pw/x.w*10)/10:0;c.name=x.name+'（分割'+k+'/'+n+'）';c.svcAuto=true;c.svc=autoSvc(pw);ns.push(c)}
      }else ns.push(x);
    });
    if(nSplit){stops=ns;stops.forEach(function(x,i){x.id=i})}
    readOpt();
    var dkeys=[],dgrp={};
    stops.slice(1).forEach(function(x){var k=x.date||'';if(!(k in dgrp)){dgrp[k]=[];dkeys.push(k)}dgrp[k].push(x)});
    dkeys.sort(function(a,b){return a===''?1:b===''?-1:(a<b?-1:a>b?1:0)});
    function mkDay(list){
      var arr=[stops[0]].concat(list.map(function(x,i){return Object.assign({},x,{id:i+1})})),n=arr.length;
      extra.forEach(function(e,k){arr.push(Object.assign({},e,{id:n+k}))});
      return buildScenario(1,arr,V,'import');
    }
    DAYS=null;curDay=0;DP.src=null;
    if(dkeys.length>1){
      DAYS=dkeys.map(function(k){var sc=mkDay(dgrp[k]),m=manualPlan(sc,opt);return {label:dayLabel(k),S:sc,plans:{man:m,auto:clonePlan(m)},solved:false,sel:0,edited:false}});
      S=DAYS[0].S;plans.man=DAYS[0].plans.man;plans.auto=DAYS[0].plans.auto;
    }else{
      S=mkDay(stops.slice(1));plans.man=manualPlan(S,opt);plans.auto=clonePlan(plans.man);
    }
    edited=false;sel=0;mode='man';
    setSampleMode(false);
    $('sub').textContent='取り込んだデータ：配送先 '+(stops.length-1)+'件・車両 '+V.length+'台（出発地：'+dname+'）'+(DAYS?'・配送日'+DAYS.length+'日分':'')+(extra.length?'・出発地'+(extra.length+1)+'か所':'');
    status('取り込みました。'+(nSplit?'1台に積めない配送先'+nSplit+'件を分割しました。':'')+'自動配車を計算しています…','okk');
    render();await run();
    status('配車できました。','okk');
    $('imp').open=false;window.scrollTo({top:0,behavior:'smooth'});
  }catch(e){status(e.message,'err');if(btn)btn.disabled=false}
}
var DEFAULT_DEPOT_ADDR='埼玉県草加市旭町';

/* ---------- ひな形 ---------- */
function download(name,text,type){
  var b=new Blob([text],{type:type||'text/csv;charset=utf-8'}),a=document.createElement('a');
  a.href=URL.createObjectURL(b);a.download=name;document.body.appendChild(a);a.click();
  setTimeout(function(){URL.revokeObjectURL(a.href);a.remove()},500);
}
$('tpl-stop').addEventListener('click',function(){
  download('配送先ひな形.csv','﻿届け先名,住所,緯度,経度,荷量(kg),荷降ろし時間(分),時間指定開始,時間指定終了,温度帯,指定車両,時間指定2開始,時間指定2終了,容積,区分,配送日,エリア\n'+
   '越谷食品卸,埼玉県越谷市南越谷1-11-4,,,650,20,09:00,12:00,冷蔵,,,,,食品,2026/12/03,\n'+
   '柏スーパー,千葉県柏市柏4-5-6,,,420,15,10:00,13:00,常温,1号車,15:00,17:00,2.5,日用品,2026/12/03,\n'+
   '板橋倉庫,東京都板橋区板橋2-1-1,35.7510,139.7090,380,,,,冷凍,,,,,食品,2026/12/04,\n');
});
$('tpl-veh').addEventListener('click',function(){
  download('車両ひな形.csv','﻿車両名,積載量(kg),ドライバー名,距離あたり費用(円/km),温度帯,運行開始時刻,昼休憩開始時刻,昼休憩時間(分),拘束時間の上限(時間),運転時間の上限(時間),使用可否,最大走行距離(km),最小走行距離(km),最大件数,最小件数,最大積載率(%),最小積載率(%),連続運転の上限(時間),連続運転後の休憩(分),容積上限,回転数,担当エリア,出発地住所\n1号車,4000,山田,38,常温,08:00,11:30,60,13,9,可,200,,12,,90,,4,30,12,2,,\n2号車,4000,佐藤,46,冷蔵,07:00,11:00,45,13,9,可,,,,,,,4,30,,,,\n3号車,2000,鈴木,53,冷凍,09:00,12:30,60,12,8,可,,,,,,,4,30,,,,\n');
});

/* ---------- Gemini（注文書の画像） ---------- */
var g0=store.get(KEY_GEM);if(g0){$('g-key').value=g0;$('g-save').checked=true}
var m0=store.get(KEY_MODEL);if(m0)$('g-model').value=m0;
var ERRMAP={400:'キーかモデル名が正しくないようです。',403:'このキーは使えません（権限・地域・キーの制限を確認してください）。',404:'モデル名が見つかりません。',429:'無料枠の回数や量の上限に達しました。しばらく待ってからやり直してください。',503:'Googleのサーバーが混み合っています。'};
async function geminiOnce(key,model,parts){
  var ctl=new AbortController(),to=setTimeout(function(){ctl.abort()},120000);
  try{
    var res=await fetch('https://generativelanguage.googleapis.com/v1beta/models/'+encodeURIComponent(model)+':generateContent',{
      method:'POST',signal:ctl.signal,headers:{'Content-Type':'application/json','x-goog-api-key':key},
      body:JSON.stringify({contents:[{role:'user',parts:parts}],generationConfig:{temperature:0,responseMimeType:'application/json'}})});
    if(!res.ok){var d='';try{var jb=await res.json();d=String(jb.error&&jb.error.message||'').slice(0,140)}catch(x){}
      var e=new Error((ERRMAP[res.status]||'Geminiからエラーが返りました。')+'（'+res.status+'）'+(d&&res.status!==404?' '+d:''));e.status=res.status;throw e}
    var j=await res.json(),c=j.candidates&&j.candidates[0];
    var text=c&&c.content&&c.content.parts?c.content.parts.map(function(x){return x.text||''}).join(''):'';
    if(!text)throw new Error('Geminiから結果が返りませんでした。画像が読み取れなかった可能性があります。');
    return text;
  }catch(e){
    if(e.name==='AbortError')throw new Error('時間がかかりすぎたため中止しました。もう一度試してください。');
    if(e instanceof TypeError)throw new Error('Geminiにつながりませんでした。ネットワークを確認してください。');
    throw e;
  }finally{clearTimeout(to)}
}
async function listFlash(key){
  var res=await fetch('https://generativelanguage.googleapis.com/v1beta/models?pageSize=200',{headers:{'x-goog-api-key':key}});
  if(!res.ok)return [];
  var j=await res.json(),names=(j.models||[]).filter(function(m){return (m.supportedGenerationMethods||[]).indexOf('generateContent')>=0})
    .map(function(m){return String(m.name).replace(/^models\//,'')}).filter(function(n){return /^gemini-\d+(\.\d+)?-flash(-lite)?$/.test(n)});
  var fv=function(n){var m=n.match(/^gemini-(\d+(?:\.\d+)?)-flash(-lite)?$/);return parseFloat(m[1])*10+(m[2]?0:1)};
  return names.sort(function(a,b){return fv(b)-fv(a)});
}
async function geminiRun(key,model,parts){
  var tried=[],order=[model],cands=null;
  for(var mi=0;mi<order.length&&mi<4;mi++){
    tried.push(order[mi]);
    for(var i=0;;i++){
      try{var t=await geminiOnce(key,order[mi],parts);if(order[mi]!==model){$('g-model').value=order[mi]}store.set(KEY_MODEL,$('g-model').value);return t}
      catch(e){
        if(e.status===503&&i<2){status('Googleが混み合っています。しばらくしてやり直します（'+(i+1)+'/2）…');await sleep(5000);continue}
        if(e.status===429||e.status===404||e.status===503){
          if(!cands)cands=await listFlash(key);
          cands.forEach(function(n){if(order.indexOf(n)<0)order.push(n)});
          if(mi+1<order.length&&mi+1<4){status('このモデルは使えないため、別のモデル（'+order[mi+1]+'）で試します…');break}
        }
        throw e;
      }
    }
  }
  throw new Error('使えるモデルが見つかりませんでした。');
}
/* 電話メモの読み取り用（extras.js から使う） */
window.hsGemHasKey=function(){return !!$('g-key').value.trim()};
window.hsGemText=function(prompt){var key=$('g-key').value.trim();if(!key)return Promise.reject(new Error('キー未入力'));return geminiRun(key,$('g-model').value.trim()||'gemini-3.6-flash',[{text:prompt}])};
function readBase64(file){return new Promise(function(res,rej){var r=new FileReader();r.onload=function(){res(String(r.result).split(',')[1])};r.onerror=rej;r.readAsDataURL(file)})}
async function filePart(f){
  if(/^image\//.test(f.type)){
    try{
      var bmp=await createImageBitmap(f),sc=Math.min(1,2000/Math.max(bmp.width,bmp.height)),cv=document.createElement('canvas');
      cv.width=Math.round(bmp.width*sc);cv.height=Math.round(bmp.height*sc);cv.getContext('2d').drawImage(bmp,0,0,cv.width,cv.height);
      return {inlineData:{mimeType:'image/jpeg',data:cv.toDataURL('image/jpeg',.88).split(',')[1]}};
    }catch(e){}
  }
  return {inlineData:{mimeType:f.type||'application/pdf',data:await readBase64(f)}};
}
var PROMPT='これは運送会社への配送依頼書（注文書・FAX・メモなど）です。書かれている配送先をすべて読み取り、次の形のJSON配列だけを返してください。\n'+
 '[{"name":"届け先名","address":"住所（都道府県から。読み取れた範囲）","weight_kg":荷量をkgの数値（不明ならnull）,"tw_start":"時間指定の開始 HH:MM（なければnull）","tw_end":"時間指定の終了 HH:MM（なければnull）","temp":"常温・冷蔵・冷凍のどれか（書類に書かれている場合のみ。なければnull）"}]\n'+
 '読み取れない項目はnullにして、推測で補わないでください。トンやケースなどkg以外の単位は、書かれている数値と単位をそのまま使わず、kgに換算できるときだけ換算してください。';
function parseGeminiJson(text){
  var t=text.trim().replace(/^```(?:json)?/i,'').replace(/```$/,'').trim(),j=JSON.parse(t);
  if(!Array.isArray(j)){var k=Object.keys(j).find(function(x){return Array.isArray(j[x])});j=k?j[k]:[]}
  return j.map(function(o){return {name:String(o.name||'').trim()||String(o.address||'').slice(0,14),addr:String(o.address||'').trim(),pos:null,
    w:num(o.weight_kg),temp:parseTemp(o.temp),svc:null,tw0:parseTime(o.tw_start),tw1:parseTime(o.tw_end),msgs:[]}}).filter(function(o){return o.name||o.addr});
}
async function processImages(files){
  var key=$('g-key').value.trim();
  if(!key){status('Gemini APIキーを入力してください。','err');return}
  if($('g-save').checked)store.set(KEY_GEM,key);else store.del(KEY_GEM);
  var model=$('g-model').value.trim()||'gemini-3.6-flash';
  status('注文書を読み取っています。30秒ほどかかります…');
  try{
    var parts=[{text:PROMPT}];
    for(var i=0;i<files.length;i++)parts.push(await filePart(files[i]));
    var text=await geminiRun(key,model,parts),items;
    try{items=parseGeminiJson(text)}catch(e){throw new Error('読み取り結果を表にできませんでした。もう一度試してください。')}
    if(!items.length){status('配送先が見つかりませんでした。','err');return}
    await geocodeItems(items);
    var wdef=num($('w-def').value)||0;
    items.forEach(function(it){
      if(!it.pos)it.msgs.push(it.addr?'位置が分かりません（住所を確認してください）':'住所がありません');
      if(!(it.w>0)){if(wdef>0){it.w=wdef;it.msgs.push('荷量が読めなかったため仮に'+wdef+'kg')}else it.msgs.push('荷量がありません')}
      it.ok=!!it.pos&&it.w>0;
    });
    lastTables=null;pending={stops:items,veh:[]};status('読み取れました。内容を確認してください。','okk');showPreview();
  }catch(e){status(e.message,'err')}
}

/* ---------- サンプル注文書（架空） ---------- */
async function drawSample(){
  try{await document.fonts.load('16px "Noto Sans JP"')}catch(e){}
  var cv=$('smp-cv'),c=cv.getContext('2d'),F='"Noto Sans JP","Yu Gothic UI",sans-serif';
  c.fillStyle='#fffef8';c.fillRect(0,0,900,760);c.strokeStyle='#333';c.lineWidth=2;c.strokeRect(20,20,860,720);
  c.fillStyle='#111';c.font='bold 34px '+F;c.fillText('配 送 依 頼 書',320,80);
  c.font='18px '+F;c.fillText('令和8年12月3日',680,120);c.fillText('株式会社サンプル商事（架空）　御中',40,120);
  var rows=[['届け先','住所','荷量','時間指定','温度帯'],
   ['越谷食品卸','埼玉県越谷市南越谷1-11-4','650kg','9:00〜12:00','冷蔵'],
   ['柏スーパー','千葉県柏市柏4-5-6','420kg','10:00〜13:00','常温'],
   ['船橋建材ショップ','千葉県船橋市本町2-3-4','900kg','13:00〜17:00','常温'],
   ['板橋スーパー本店','東京都板橋区板橋2-1-1','380kg','9:00〜11:00','冷凍'],
   ['練馬資材センター','東京都練馬区豊玉北5-2-1','720kg','指定なし','常温'],
   ['川口工場','埼玉県川口市栄町3-2-1','540kg','14:00〜17:00','常温']];
  var xs=[40,215,500,590,740,860],y=150,rh=70;
  rows.forEach(function(r,i){
    c.strokeRect(40,y+i*rh,820,rh);
    if(i===0){c.fillStyle='#e8eef5';c.fillRect(41,y+1,818,rh-2)}
    c.fillStyle='#111';c.font=(i?'18px ':'bold 18px ')+F;
    r.forEach(function(t,k){c.fillText(t,xs[k]+8,y+i*rh+42)});
  });
  xs.slice(1,5).forEach(function(x){c.beginPath();c.moveTo(x,y);c.lineTo(x,y+rows.length*rh);c.stroke()});
  c.font='16px '+F;c.fillStyle='#555';c.fillText('※このページは試用のための架空の書類です。',40,720);
}
$('smp-make').addEventListener('click',async function(){$('smp-box').hidden=false;await drawSample()});
$('smp-save').addEventListener('click',function(){$('smp-cv').toBlob(function(b){var a=document.createElement('a');a.href=URL.createObjectURL(b);a.download='サンプル注文書.png';document.body.appendChild(a);a.click();setTimeout(function(){URL.revokeObjectURL(a.href);a.remove()},500)})});
$('smp-read').addEventListener('click',function(){$('smp-cv').toBlob(function(b){processImages([new File([b],'sample.png',{type:'image/png'})])},'image/png')});

/* ---------- 列の対応（手で直す） ---------- */
var KEYS_S=['name','addr','lat','lon','w','temp','svc','tw0','tw1','tw','tw2a','tw2b','vol','grp','allow','date','area'];
var KEYS_V=['vname','cap','driver','vtemp','kmcost','vstart','vlunch','vlunchmin','vduty','vdrive','vcont','vcbrk','vusable','vtrips','vareas','vdepot','vcapvol','vmaxdist','vmindist','vmaxstops','vminstops','vmaxload','vminload'];
var KL={name:'届け先名',addr:'住所',lat:'緯度',lon:'経度',w:'荷量(kg)',temp:'温度帯',svc:'荷降ろし時間',tw0:'時間指定の開始',tw1:'時間指定の終了',tw:'時間指定（範囲で1列）',tw2a:'第2時間指定の開始',tw2b:'第2時間指定の終了',vol:'容積',grp:'区分',allow:'指定車両',date:'配送日',area:'エリア',
  vname:'車両名',cap:'積載量(kg)',driver:'ドライバー名',vtemp:'温度帯',kmcost:'距離あたり費用',vstart:'運行開始',vlunch:'昼休憩の開始',vlunchmin:'昼休憩の長さ',vduty:'拘束時間の上限',vdrive:'運転時間の上限',vcont:'連続運転の上限',vcbrk:'連続運転後の休憩',vusable:'使用可否',vtrips:'回転数',vareas:'担当エリア',vdepot:'出発地住所',vcapvol:'容積上限',vmaxdist:'最大走行距離',vmindist:'最小走行距離',vmaxstops:'最大件数',vminstops:'最小件数',vmaxload:'最大積載率',vminload:'最小積載率'};
function mappingPanel(tables){
  var h='<details class="card" style="margin-top:6px"'+(mapOpen?' open':'')+' id="map-det"><summary><b>列の対応を確認・修正する</b> <span class="mut">見出しの書き方が違って読み取れない列は、ここで選べます</span></summary>';
  tables.forEach(function(t,ti){
    var info=lastOver[ti]||t.info||null,row=info?info.row:0,hdr=t.rows[row]||[],kind=info?info.kind:'stop',keys=kind==='veh'?KEYS_V:KEYS_S;
    h+='<div class="mapt"><p class="small"><b>'+esc(t.label)+'</b>　この表は <select class="mapkind" data-t="'+ti+'"><option value="stop"'+(kind==='stop'?' selected':'')+'>配送先の表</option><option value="veh"'+(kind==='veh'?' selected':'')+'>車両の表</option></select>　見出しの行 <input class="maprow" data-t="'+ti+'" type="number" min="1" max="6" value="'+(row+1)+'" style="width:4em">行目</p><div class="cfg-grid">';
    keys.forEach(function(k){
      var cur=info&&info.cols[k]!==undefined?info.cols[k]:'';
      h+='<div class="field"><label>'+KL[k]+'</label><select class="mapsel" data-t="'+ti+'" data-k="'+k+'"><option value="">（なし）</option>'+hdr.map(function(x,ci){return (x===''||x==null)?'':'<option value="'+ci+'"'+(cur===ci?' selected':'')+'>'+esc(String(x))+'</option>'}).join('')+'</select></div>';
    });
    h+='</div></div>';
  });
  return h+'<p><button type="button" id="map-go" class="primary">この対応で読み直す</button></p></details>';
}
function readMap(tables){
  var over={};
  tables.forEach(function(t,ti){
    var kd=document.querySelector('.mapkind[data-t="'+ti+'"]'),rw=document.querySelector('.maprow[data-t="'+ti+'"]');if(!kd||!rw)return;
    var cols={};Array.prototype.forEach.call(document.querySelectorAll('.mapsel[data-t="'+ti+'"]'),function(s){if(s.value!=='')cols[s.getAttribute('data-k')]=+s.value});
    over[ti]={kind:kd.value,row:Math.max(0,Math.min(5,(+rw.value||1)-1)),cols:cols};
  });
  return over;
}

/* ---------- 画面の操作 ---------- */
Array.prototype.forEach.call(document.querySelectorAll('.tab2'),function(b){
  b.addEventListener('click',function(){
    Array.prototype.forEach.call(document.querySelectorAll('.tab2'),function(x){x.setAttribute('aria-pressed',x===b)});
    ['p-file','p-paste','p-img'].forEach(function(id){$(id).hidden=id!==b.getAttribute('data-pane')});
  });
});
$('f-in').addEventListener('change',async function(e){
  var files=Array.prototype.slice.call(e.target.files);if(!files.length)return;
  status('読み込んでいます…');
  mapOpen=false;lastOver={};try{await ingest(await readFiles(files))}catch(err){status(err.message,'err')}
  e.target.value='';
});
$('p-go').addEventListener('click',async function(){
  var t=$('p-text').value;if(!t.trim()){status('表を貼り付けてください。','err');return}
  mapOpen=false;lastOver={};try{await ingest(parsePaste(t))}catch(err){status(err.message,'err')}
});
$('i-in').addEventListener('change',function(e){var files=Array.prototype.slice.call(e.target.files);if(files.length)processImages(files);e.target.value=''});
document.addEventListener('click',function(e){
  if(e.target.id==='imp-go')applyImport();
  if(e.target.id==='map-go'&&lastTables){mapOpen=true;var ov=readMap(lastTables);ingest(lastTables,ov).catch(function(err){status(err.message,'err')})}
  if(e.target.id==='imp-cancel'){pending=null;$('imp-result').innerHTML='';status('')}
});
document.addEventListener('change',function(e){
  var el=e.target;if(!lastTables||!el.classList)return;
  if(!el.classList.contains('mapkind')&&!el.classList.contains('maprow'))return;
  var ti=+el.getAttribute('data-t'),ov=readMap(lastTables),kd=document.querySelector('.mapkind[data-t="'+ti+'"]').value,row=ov[ti].row;
  ov[ti]={kind:kd,row:row,cols:mapCols(lastTables[ti].rows[row]||[],kd==='veh'?SPEC_VEH:SPEC_STOP)};
  lastOver=ov;mapOpen=true;
  if(pending)showPreview();else $('imp-result').innerHTML=mappingPanel(lastTables);
});
})();
