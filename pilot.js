/* 実運用向けの機能: 利用者と権限、操作記録、条件違反の確認、承認。index.html と extras.js の後に読み込む。 */
(function(){
'use strict';
var $=function(id){return document.getElementById(id)};
var ROLE_NAMES={admin:'管理者',dispatcher:'配車担当',viewer:'閲覧のみ'};
var USERS=[];

var css=document.createElement('style');
css.textContent='body.viewer .wrap,body.viewer .appbar{display:none!important}'+
  '#pane-admin table{width:100%}#pane-admin input,#pane-admin select{max-width:100%}'+
  '.pilot-row{display:flex;flex-wrap:wrap;gap:8px;align-items:flex-end}'+
  '#pwbox{position:fixed;inset:0;z-index:9998;background:rgba(15,23,42,.55);display:none;align-items:center;justify-content:center;padding:16px}#pwbox.on{display:flex}'+
  '#pwbox .box{background:var(--surface,#fff);border-radius:12px;padding:20px;width:100%;max-width:340px}#pwbox input{display:block;width:100%;box-sizing:border-box;padding:9px;margin:6px 0;font-size:16px}';
document.head.appendChild(css);

function api(path,method,body){
  return hsApi(path,{method:method||'GET',headers:{'Content-Type':'application/json'},body:body?JSON.stringify(body):undefined}).then(function(r){
    if(r.status===401){hsShowLogin();throw new Error('ログインし直してください')}
    return r.json().catch(function(){return {}}).then(function(j){if(!r.ok)throw new Error(j.error||'失敗しました（'+r.status+'）');return j});
  });
}
window.pilotApi=api;

/* ---------- ログイン後の振り分け ---------- */
window.pilotSignedIn=function(user){
  if(user.role==='viewer'){viewerStart(user);return false}
  if(user.role==='admin')adminTab();
  return true;
};

/* ---------- 閲覧のみ（ドライバー向け画面） ---------- */
function viewerStart(user){
  hsForget();
  document.body.classList.add('viewer');
  viewerLoad(user);
}
function viewerLoad(user){
  var o=$('drv');o.className='on';
  o.innerHTML=viewerHead(user)+'<p class="dn">読み込み中…</p>';
  api('/api/driver').then(function(j){o.innerHTML=viewerHead(user)+viewerBody(j)}).catch(function(e){o.innerHTML=viewerHead(user)+'<p class="dn">'+esc(e.message)+'</p>'});
}
function viewerHead(u){
  return '<div class="dh"><b>'+u.veh+'号車　'+esc(u.name)+'</b><button type="button" data-pl="reload">更新</button> <button type="button" id="hs-pw">パスワード変更</button> <button type="button" id="hs-out">ログアウト</button></div>';
}
function viewerBody(){return '<p class="dn">承認された運行指示書は、まだありません。</p>'}
window.pilotViewerBody=function(fn){viewerBody=fn};

/* ---------- パスワード変更 ---------- */
var pw=document.createElement('div');pw.id='pwbox';
pw.innerHTML='<form class="box"><h2 style="margin:0 0 6px;font-size:17px">パスワード変更</h2><input type="password" id="pw-cur" autocomplete="current-password" placeholder="いまのパスワード"><input type="password" id="pw-new" autocomplete="new-password" placeholder="新しいパスワード（8文字以上）"><div class="bad small" id="pw-err"></div><button type="submit" class="primary">変更する</button> <button type="button" data-pl="pw-close">閉じる</button></form>';
document.body.appendChild(pw);
pw.querySelector('form').addEventListener('submit',function(ev){
  ev.preventDefault();
  api('/api/me','POST',{action:'password',current:$('pw-cur').value,next:$('pw-new').value}).then(function(){pw.className='';$('pw-cur').value=$('pw-new').value='';alert('パスワードを変更しました。')}).catch(function(e){$('pw-err').textContent=e.message});
});

/* ---------- 利用者の管理（管理者だけ） ---------- */
function adminTab(){
  if($('pane-admin'))return;
  var nav=document.querySelector('.apptabs'),b=document.createElement('button');
  b.type='button';b.className='apptab';b.setAttribute('role','tab');b.setAttribute('data-tab','admin');b.setAttribute('aria-selected','false');b.textContent='利用者・記録';
  nav.appendChild(b);
  var sec=document.createElement('section');sec.className='apppane';sec.id='pane-admin';sec.setAttribute('role','tabpanel');sec.hidden=true;
  sec.innerHTML='<div class="card" id="adm-users"></div><div class="card" id="adm-log" style="margin-top:12px"></div>';
  $('pane-data').parentNode.appendChild(sec);
  b.addEventListener('click',function(){showTab('admin');loadUsers();if(window.pilotLoadLog)pilotLoadLog()});
}
function roleOptions(cur){return Object.keys(ROLE_NAMES).map(function(k){return '<option value="'+k+'"'+(k===cur?' selected':'')+'>'+ROLE_NAMES[k]+'</option>'}).join('')}
function loadUsers(){
  api('/api/users').then(function(j){USERS=j.items;renderUsers('')}).catch(function(e){$('adm-users').innerHTML='<p class="bad">'+esc(e.message)+'</p>'});
}
function renderUsers(msg){
  var h='<h2>利用者<small>権限：管理者＝すべて＋承認／配車担当＝配車と受注の編集／閲覧のみ＝自分の車両の承認済み指示書</small></h2>'+(msg?'<p class="bad" role="alert">'+esc(msg)+'</p>':'')+
    '<div class="tblwrap"><table><thead><tr><th>名前</th><th>ログインID</th><th>権限</th><th>号車</th><th>状態</th><th>操作</th></tr></thead><tbody>'+
    USERS.map(function(u){return '<tr><td class="name">'+esc(u.name)+'</td><td>'+esc(u.login)+'</td><td><select data-pl="role" data-id="'+u.id+'" aria-label="権限">'+roleOptions(u.role)+'</select></td><td><input type="number" min="1" max="99" style="width:4.5em" data-pl="veh" data-id="'+u.id+'" value="'+(u.veh||'')+'" aria-label="号車"></td><td>'+(!u.active?'<span class="bad">停止中</span>':u.locked?'<span class="bad">一時停止中</span>':'利用中')+'</td>'+
      '<td><button type="button" data-pl="reset" data-id="'+u.id+'">パスワード再設定</button> '+(u.locked?'<button type="button" data-pl="unlock" data-id="'+u.id+'">一時停止を解除</button> ':'')+'<button type="button" data-pl="active" data-id="'+u.id+'">'+(u.active?'利用を停止':'利用を再開')+'</button></td></tr>'}).join('')+
    '</tbody></table></div><h3>利用者を追加</h3><form id="adm-add" class="pilot-row">'+
    '<div class="field"><label for="au-name">名前</label><input id="au-name" type="text" autocomplete="off"></div>'+
    '<div class="field"><label for="au-login">ログインID</label><input id="au-login" type="text" autocomplete="off"></div>'+
    '<div class="field"><label for="au-pass">最初のパスワード</label><input id="au-pass" type="password" autocomplete="new-password"></div>'+
    '<div class="field"><label for="au-role">権限</label><select id="au-role">'+roleOptions('dispatcher')+'</select></div>'+
    '<div class="field"><label for="au-veh">号車（閲覧のみ）</label><input id="au-veh" type="number" min="1" max="99" style="width:5em"></div>'+
    '<button type="submit" class="primary">追加</button></form>';
  $('adm-users').innerHTML=h;
}
function change(body){api('/api/users','PUT',body).then(loadUsers).then(function(){if(window.pilotLoadLog)pilotLoadLog()}).catch(function(e){renderUsers(e.message)})}
function vehNum(v){var n=parseInt(v,10);return isFinite(n)?n:null}
document.addEventListener('submit',function(ev){
  if(ev.target.id!=='adm-add')return;ev.preventDefault();
  api('/api/users','POST',{name:$('au-name').value,login:$('au-login').value,password:$('au-pass').value,role:$('au-role').value,veh:vehNum($('au-veh').value)}).then(function(){loadUsers();if(window.pilotLoadLog)pilotLoadLog()}).catch(function(e){
    var keep=['au-name','au-login','au-role','au-veh'].map(function(i){return $(i).value});renderUsers(e.message);['au-name','au-login','au-role','au-veh'].forEach(function(i,k){$(i).value=keep[k]})});
});
document.addEventListener('change',function(ev){
  var t=ev.target,a=t.getAttribute&&t.getAttribute('data-pl');if(a!=='role'&&a!=='veh')return;
  var id=+t.getAttribute('data-id'),u=USERS.filter(function(x){return x.id===id})[0];
  var role=a==='role'?t.value:u.role,veh=a==='veh'?vehNum(t.value):u.veh;
  if(role==='viewer'&&!veh){if(a==='role'){u.role=role;renderUsers('号車を入れると保存されます')}return}
  change({id:id,role:role,veh:veh});
});
document.addEventListener('click',function(ev){
  var t=ev.target;if(!t||!t.closest)return;
  if(t.id==='hs-pw'){$('pw-err').textContent='';pw.className='on';return}
  var b=t.closest('[data-pl]');if(!b||b.tagName!=='BUTTON')return;
  var a=b.getAttribute('data-pl'),id=+b.getAttribute('data-id'),u=USERS.filter(function(x){return x.id===id})[0];
  if(a==='pw-close')pw.className='';
  else if(a==='reload')viewerLoad(HS.user);
  else if(a==='unlock')change({id:id,unlock:true});
  else if(a==='active'){if(confirm(u.name+'さんの利用を'+(u.active?'停止':'再開')+'します。よろしいですか？'))change({id:id,active:!u.active})}
  else if(a==='reset'){var p=prompt(u.name+'さんの新しいパスワード（8文字以上）');if(p)change({id:id,password:p})}
});

/* ---------- 操作記録 ---------- */
// 保存内容に、配送先の名前を添える（記録を番号ではなく名前で残すため）
var dpRec0=window.dpRec;
window.dpRec=function(){
  var r=dpRec0();if(!r)return r;
  var names=function(s){return s.stops.map(function(x){return x.name})};
  if(r.kind==='plans')r.days.forEach(function(d,i){d.names=names(DAYS[i].S)});else r.names=names(S);
  return r;
};
var LOG=[],LOG_MORE=false;
function loadLog(older){
  api('/api/audit'+(older&&LOG.length?'?before='+LOG[LOG.length-1].id:'')).then(function(j){LOG=older?LOG.concat(j.items):j.items;LOG_MORE=j.more;renderLog()}).catch(function(e){$('adm-log').innerHTML='<p class="bad">'+esc(e.message)+'</p>'});
}
window.pilotLoadLog=function(){loadLog(false)};
function renderLog(){
  $('adm-log').innerHTML='<h2>操作記録<small>新しい順。画面からは消せません</small></h2><p><button type="button" data-pl="log-reload">更新</button></p>'+
    (LOG.length?'<div class="tblwrap"><table><thead><tr><th>日時</th><th>利用者</th><th>操作</th><th>内容</th></tr></thead><tbody>'+LOG.map(function(x){
      return '<tr><td style="white-space:nowrap">'+esc(new Date(x.at).toLocaleString('ja-JP'))+'</td><td>'+esc(x.user_name)+(x.role?'<br><span class="mut small">'+esc(ROLE_NAMES[x.role]||x.role)+'</span>':'')+'</td><td>'+esc(x.action)+'</td><td class="name small">'+(x.detail||[]).map(esc).join('<br>')+'</td></tr>'}).join('')+'</tbody></table></div>':'<p class="small mut">記録はまだありません。</p>')+
    (LOG_MORE?'<p><button type="button" data-pl="log-more">もっと前の記録を表示</button></p>':'');
}
document.addEventListener('click',function(ev){
  var b=ev.target.closest&&ev.target.closest('[data-pl^="log-"]');if(b)loadLog(b.getAttribute('data-pl')==='log-more');
});

/* ---------- 手で変えた結果が条件違反になる時は、内容を見せて確認してから保存する ---------- */
function violations(plan){
  var out={};
  plan.routes.forEach(function(rt,vi){
    var v=S.vehicles[vi],x=simulate(rt,v,S,opt,true),n=v.name,n0=Object.keys(out).length,any=false;
    if(!rt.length)return;
    function add(k,val,text){out[k]={val:val,text:text};any=true}
    (x.rows||[]).forEach(function(r){
      if(!r.id)return;var s=S.stops[r.id];
      if(r.late)add('late:'+r.id,r.arrive,s.name+'：到着 '+hm(r.arrive)+' が時間指定（'+twLabel(s)+'）に間に合いません（'+n+'）');
      if(r.bad)add('veh:'+r.id,1,s.name+'：'+n+'の車両条件に合いません');
    });
    if(x.unusable)add('unusable:'+vi,1,n+'は使用しない設定の車両です');
    if(x.over)add('load:'+vi,x.load,n+'：積載量の上限を超えます（'+x.load+'kg）');
    if(x.volOver)add('vol:'+vi,x.load,n+'：容積の上限を超えます');
    if(x.tripsOver)add('trips:'+vi,x.trips,n+'：回転数の上限を超えます');
    if(x.dutyOver)add('duty:'+vi,x.duty,n+'：拘束時間が上限を超えます（'+dur(x.duty)+'／上限 '+dur(dutyLimit(v))+'）');
    if(x.driveOver)add('drive:'+vi,x.drive,n+'：運転時間が上限を超えます（'+dur(x.drive)+'／上限 '+dur(driveLimit(v))+'）');
    if(x.distOver)add('dist:'+vi,x.dist,n+'：走行距離の上限を超えます（'+Math.round(x.dist)+'km）');
    if(x.stopsOver)add('stops:'+vi,x.nStops,n+'：件数の上限を超えます');
    if(!any&&x.feasible===false)add('mix:'+vi,1,n+'：一緒に積めない荷物の組み合わせがあります');
  });
  plan.un.forEach(function(id){out['un:'+id]={val:1,text:S.stops[id].name+'：どの車両にも割り当てられていません'}});
  return out;
}
window.pilotViolations=violations;
// 変更の前後を比べ、新しく出た違反と、悪くなった違反だけを返す
function worse(before,after){
  return Object.keys(after).filter(function(k){return !before[k]||after[k].val>before[k].val+0.5}).map(function(k){return after[k].text});
}
var box=document.createElement('div');box.id='vbox';box.setAttribute('role','alertdialog');box.setAttribute('aria-modal','true');box.setAttribute('aria-labelledby','v-title');
css.textContent+='#vbox{position:fixed;inset:0;z-index:9998;background:rgba(15,23,42,.55);display:none;align-items:center;justify-content:center;padding:16px}#vbox.on{display:flex}#vbox .box{background:var(--surface,#fff);border-radius:12px;padding:20px;width:100%;max-width:520px;max-height:85vh;overflow:auto}';
document.body.appendChild(box);
var vDone=null;
function ask(title,list,okText){
  box.innerHTML='<div class="box"><h2 id="v-title" class="bad" style="margin:0 0 6px;font-size:17px">'+esc(title)+'</h2><ul>'+list.map(function(t){return '<li>'+esc(t)+'</li>'}).join('')+'</ul><button type="button" id="v-no" class="primary">やめる（元に戻す）</button> <button type="button" id="v-yes">'+esc(okText)+'</button></div>';
  box.className='on';$('v-no').focus();
  return new Promise(function(res){vDone=res});
}
window.pilotAsk=ask;
function answer(ok){box.className='';var f=vDone;vDone=null;if(f)f(ok)}
box.addEventListener('click',function(ev){if(ev.target.id==='v-yes')answer(true);else if(ev.target.id==='v-no')answer(false)});
document.addEventListener('keydown',function(ev){if(ev.key==='Escape'&&vDone)answer(false)});
var edit0=window.edit;
window.edit=function(fn){
  var p=clonePlan(plans[mode]),locks=S.locks;
  S.locks=Object.assign({},locks||{});fn(p);S.locks=locks;
  p.routes=p.routes.map(normRoute);
  var list=worse(violations(plans[mode]),violations(p));
  if(!list.length){edit0(fn);return}
  var S0=S;
  ask('この変更をすると、条件違反になります',list,'違反を承知して保存').then(function(ok){
    if(S!==S0)return;
    if(!ok){render();return}
    if(typeof HS!=='undefined'&&HS.on&&dpRec())HS.ack=(HS.ack||[]).concat(list);
    edit0(fn);
  });
};

hsInit();
})();
