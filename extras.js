/* 追加機能：急な変更の再配車／帰り荷の提案／月間の拘束時間／粗利の見える化／電話メモの自動入力
   index.html の本体（配車・日報・受発注・先の受注）の後に読み込まれ、本体の関数と変数を使います。 */
(function(){
'use strict';
var XT={view:'chg',why:'ドライバーが休み',pick:'',busy:false,last:null};
var XM={text:'',note:'',busy:false};
var WHYS=['ドライバーが休み','車両の故障','事故・その他'];
// 急な変更の結果は、その車両が外れたままの間だけ有効（戻したら表示も保存もしない）
function stillOut(){return !!(XT.last&&S&&S.vehicles.some(function(v){return v.name===XT.last.veh&&v.usable===false}))}
/* 急な変更の結果（外した車両と理由を含む）を、配車と一緒に保存・復元する */
window.xtState=function(){
  if(!S)return null;
  var off=[];S.vehicles.forEach(function(v,i){if(v.usable===false&&v.absentWhy)off.push({i:i,why:v.absentWhy})});
  var last=stillOut()?XT.last:null;
  return last||off.length?{last:last,off:off}:null;
};
window.xtRestore=function(st){
  XT.last=(st&&st.last)||null;
  ((st&&st.off)||[]).forEach(function(o){var v=S&&S.vehicles[o.i];if(v&&v.usable===false)v.absentWhy=o.why});
  if(typeof lastCur!=='undefined'&&lastCur&&typeof renderXtra==='function')renderXtra();
};
var $=function(id){return document.getElementById(id)};
function cur(){return (typeof lastCur!=='undefined'&&lastCur)?lastCur:evalPlan(plans[mode])}
function money(n){return n<0?'−'+yen(-n):yen(n)}
function pct(x){return (Math.round(x*10)/10)+'%'}
function mclass(m,t){return m<0?'bad':m<t?'warn':'good'}

/* ===== 1. 急な変更への対応（車両を外して組み直す） ===== */
function chgBox(){
  var c=cur(),used=[],off=[],blk=[];
  S.vehicles.forEach(function(v,i){if(v.usable===false){(v.vhBlock?blk:off).push(i)}else if(c.per[i].used)used.push(i)});
  if(!XT.pick||used.indexOf(+XT.pick)<0){var lp=null;used.forEach(function(i){if(lp===null||c.per[i].load<c.per[lp].load)lp=i});XT.pick=lp===null?'':String(lp)}
  var h='<p class="small mut">朝になって「ドライバーが休み」「車両が故障した」となったときに、その車両を外して、残りの車両で配車を組み直します。外した車両の配送先がどこへ移ったか、荷主への連絡が要るものはどれかを出します。</p>';
  if(used.length){
    h+='<div class="rate"><div class="field"><label for="xt-v">外す車両</label><select id="xt-v" data-xt="pick">'+used.map(function(i){var v=S.vehicles[i];return '<option value="'+i+'"'+(String(i)===XT.pick?' selected':'')+'>'+esc(v.name)+'（'+esc(v.driver)+'）'+c.per[i].nStops+'件</option>'}).join('')+'</select></div>'+
      '<div class="field"><label for="xt-w">理由</label><select id="xt-w" data-xt="why">'+WHYS.map(function(w){return '<option'+(w===XT.why?' selected':'')+'>'+w+'</option>'}).join('')+'</select></div></div>'+
      '<p><button type="button" class="primary" data-xt-go'+(XT.busy||solving?' disabled':'')+'>'+(XT.busy?'組み直しています…':'この車両を外して組み直す')+'</button></p>';
  }else h+='<p class="small mut">使っている車両がありません。</p>';
  var L=stillOut()?XT.last:null;
  if(L){
    var by={};L.moved.forEach(function(m){var k=m.to==null?'未割当':S.vehicles[m.to]?S.vehicles[m.to].name:'—';by[k]=(by[k]||0)+1});
    var sm=Object.keys(by).map(function(k){return k+' '+by[k]+'件'}).join('、');
    h+='<div class="doc"><h3>'+esc(L.veh)+'（'+esc(L.driver)+'）を外しました　<span class="small mut">'+esc(L.why)+'</span></h3>'+
      '<p>'+L.moved.length+'件の配送先を組み直しました：<b>'+esc(sm||'なし')+'</b>。　未割当 <b class="'+(L.un?'bad':'good')+'">'+L.un+'件</b>／条件違反 <b class="'+(L.viol?'bad':'good')+'">'+L.viol+'件</b>'+(L.viol||L.un?'　<span class="bad">残りの車両では入りきりません。配車タブの「未割当」を確認し、協力会社への外注や日程の調整を検討してください</span>':'　<span class="good">すべての条件を満たしています</span>')+(L.note?'　<span class="mut">'+esc(L.note)+'</span>':'')+'</p>';
    if(L.moved.length){
      h+='<div style="overflow:auto"><table><thead><tr><th>届け先</th><th>荷主</th><th>もとの担当</th><th>新しい担当</th><th>到着の変化</th><th>連絡</th></tr></thead><tbody>';
      L.moved.forEach(function(m){var dt=m.arrA!=null?m.arrA-m.arrB:null,big=dt!=null&&Math.abs(dt)>=15;
        h+='<tr><td>'+esc(m.name)+'</td><td>'+esc(m.cust)+'</td><td>'+esc(L.veh)+'</td><td>'+(m.to==null?'<span class="bad">未割当</span>':esc(S.vehicles[m.to]?S.vehicles[m.to].name:''))+'</td><td>'+hm(m.arrB)+' → '+(m.arrA!=null?hm(m.arrA):'—')+(dt!=null?'（'+(dt>=0?'+':'−')+Math.abs(Math.round(dt))+'分）':'')+'</td><td>'+(big?'<span class="warn">到着が'+(dt>0?'遅く':'早く')+'なるので、荷主に連絡</span>':'<span class="mut">そのまま</span>')+'</td></tr>'});
      h+='</tbody></table></div>';
    }
    if(L.chg.length){
      h+='<p class="small" style="margin-top:8px"><b>ほかの車両の配送先で、到着が15分以上ずれるもの（'+L.chg.length+'件）</b></p><ul class="imp">'+L.chg.slice(0,8).map(function(m){return '<li class="warn">'+esc(m.name)+'（'+esc(m.cust)+'）　'+hm(m.arrB)+' → '+hm(m.arrA)+'</li>'}).join('')+'</ul>';
    }
    h+='</div>';
  }
  if(off.length||blk.length){
    h+='<div class="small" style="margin-top:8px"><b>いま配車から外れている車両</b><ul>';
    off.forEach(function(i){var v=S.vehicles[i];h+='<li>'+esc(v.name)+'（'+esc(v.driver)+'）　'+esc(v.absentWhy||'使用しない設定')+'　<button type="button" data-xt-back="'+i+'">使えるように戻す</button></li>'});
    blk.forEach(function(i){var v=S.vehicles[i];h+='<li>'+esc(v.name)+'（'+esc(v.driver)+'）　<span class="bad">'+esc(String(v.vhBlock))+'</span>　<span class="mut">台帳の日付を直すと、自動で戻ります</span></li>'});
    h+='</ul></div>';
  }
  return h;
}
function snap(P,c){var o={};P.routes.forEach(function(rt,i){rt.forEach(function(id,k){if(id!==0)o[id]={v:i,arr:c.per[i].rows[k].arrive}})});return o}
// 外した車両の配送先だけを、ほかの車両の「いちばん無理のない位置」へ入れ直す（ほかの車両の順番は変えない）
function reinsert(P,vi){
  var V=S.vehicles,routes=P.routes.map(function(r){return r.slice()}),left=[],ids=routes[vi].filter(function(id){return id!==0});routes[vi]=[];
  ids.sort(function(x,y){return S.stops[x].tw1-S.stops[y].tw1});
  var R=V.map(function(v,i){return simulate(routes[i],v,S,opt)});
  ids.forEach(function(id){
    var best=null;
    V.forEach(function(v,j){if(v.usable===false)return;
      for(var q=0;q<=routes[j].length;q++){var nr=routes[j].slice();nr.splice(q,0,id);var res=simulate(nr,v,S,opt);
        if(res.feasible){var d=res.obj-R[j].obj;if(!best||d<best.d)best={j:j,nr:nr,res:res,d:d}}}});
    if(best){routes[best.j]=best.nr;R[best.j]=best.res}else left.push(id)});
  return {routes:routes,un:P.un.concat(left)};
}
async function doOut(){
  if(XT.busy||solving||!S)return;var vi=+XT.pick,v=S.vehicles[vi];if(!v)return;
  var S0=S,P0=plans[mode],b=snap(P0,cur()),L0=Object.assign({},S.locks||{}),note='';
  Object.keys(L0).forEach(function(k){if(L0[k]===vi)delete L0[k]});
  v.usable=false;v.absentWhy=XT.why;XT.busy=true;renderXtra();
  var again=async function(){readOpt();plans.man=manualPlan(S,opt);render();await run()};
  try{
    S.locks=Object.assign({},L0);readOpt();
    var M={plan:reinsert(P0,vi)};M.viol=evalPlan(M.plan).t.viol;var best=M;
    if(M.viol>0){
      // 入れ直しで入りきらないときは、ほかの車両の担当を固定して組み直し、それでも無理なら全体を組み替える
      P0.routes.forEach(function(rt,i){if(i!==vi)rt.forEach(function(id){if(id!==0&&S.locks[id]===undefined)S.locks[id]=i})});
      await again();if(S!==S0)return;
      var A={plan:clonePlan(plans.auto)};A.viol=evalPlan(A.plan).t.viol;if(A.viol<best.viol)best=A;
      if(best.viol>0){S.locks=Object.assign({},L0);await again();if(S!==S0)return;
        var B={plan:clonePlan(plans.auto)};B.viol=evalPlan(B.plan).t.viol;if(B.viol<best.viol){best=B;note='ほかの車両の担当も組み替えました。'}}
    }
    S.locks=Object.assign({},L0);plans.auto=best.plan;plans.man=manualPlan(S,opt);edited=false;mode='auto';render();dpSave();
    var P2=plans.auto,c2=evalPlan(P2),a=snap(P2,c2),moved=[],chg=[];
    Object.keys(b).forEach(function(k){var id=+k,s=S.stops[id];
      if(b[id].v===vi)moved.push({name:s.name,cust:custOf(s),to:a[id]?a[id].v:null,arrB:b[id].arr,arrA:a[id]?a[id].arr:null});
      else if(a[id]&&Math.abs(a[id].arr-b[id].arr)>=15)chg.push({name:s.name,cust:custOf(s),arrB:b[id].arr,arrA:a[id].arr})});
    chg.sort(function(x,y){return Math.abs(y.arrA-y.arrB)-Math.abs(x.arrA-x.arrB)});
    XT.last={veh:v.name,driver:v.driver,why:XT.why,moved:moved,chg:chg,un:P2.un.length,viol:c2.t.viol,note:note};
  }finally{XT.busy=false;renderXtra()}
}
async function doBack(i){
  if(XT.busy||solving||!S)return;var v=S.vehicles[i];if(!v)return;
  v.usable=true;delete v.absentWhy;XT.busy=true;
  if(XT.last&&XT.last.veh===v.name)XT.last=null;
  try{readOpt();plans.man=manualPlan(S,opt);render();await run()}finally{XT.busy=false;renderXtra()}
}

/* ===== 4. 帰り荷の提案 ===== */
function backRows(){
  var c=cur(),P=plans[mode],out=[],G=ORD.gp;
  S.vehicles.forEach(function(v,i){
    var x=c.per[i];if(!x.used||v.usable===false)return;
    var rt=P.routes[i],last=null;for(var k=rt.length-1;k>=0;k--)if(rt[k]!==0){last=S.stops[rt[k]];break}
    if(!last)return;
    var home=S.stops[homeOf(v,S)],back=hav(last,home),cands=[];
    ORD.BK.forEach(function(b){
      var pl=null;PLACES_TAKA.forEach(function(q){if(q[0]===b.place)pl=q});if(!pl)return;
      var pt={lat:pl[1],lon:pl[2]},go=hav(last,pt),ret=hav(pt,home),ex=Math.max(0,go+ret-back),
        exDrive=ex*60/SPEED,exMin=exDrive+LOAD_MIN,cost=ex*(v.kmCost+G.hwy)+WAGE*exMin/60,gain=b.price-cost,why='';
      if(x.slept)why='泊まり運行の日は対象外';
      else if(b.crane&&!(v.spec&&v.spec.crane))why='ユニック車が必要';
      else if(b.kg>v.cap)why='積載量を超える（'+b.kg+'kg／'+v.cap+'kg）';
      else if(x.duty+exMin>dutyLimit(v)+.01)why='拘束時間の上限を超える（+'+dur(x.duty+exMin-dutyLimit(v))+'）';
      else if(x.drive+exDrive>driveLimit(v)+.01)why='運転時間の上限を超える';
      cands.push({b:b,ex:ex,exMin:exMin,cost:cost,gain:gain,why:why,fin:x.finish+exMin,duty:x.duty+exMin});
    });
    cands.sort(function(a,b){return (a.why?1:0)-(b.why?1:0)||b.gain-a.gain});
    out.push({i:i,v:v,x:x,last:last,back:back,cands:cands});
  });
  return out;
}
function backBox(){
  var rows=backRows(),G=ORD.gp,tot=0,taken=0,gain=0,h;
  rows.forEach(function(r){tot+=r.back});
  // 取った帰り荷が、いまの配車で成り立たなくなっていたら取り消す
  ORD.BK.forEach(function(b){if(b.take==null)return;var r=rows.filter(function(q){return q.i===b.take})[0],cd=r&&r.cands.filter(function(z){return z.b===b})[0];
    if(!cd||cd.why)b.take=null;else{taken++;gain+=cd.gain}});
  h='<p class="small mut">各車両が最後の配送を終えて、デポへ戻る道のりを、空車で走らせずに済むかを調べます。取引先から出ている帰り便向けの荷物（サンプル）のうち、積載量・ユニックの要否・拘束時間の上限を守れるものを、追加の粗利が大きい順に並べます。荷主名・金額は架空の例です。</p>'+
    '<div class="kpis"><div class="kpi"><div class="l">空車で戻る距離の合計</div><div class="v">'+Math.round(tot)+'<small>km</small></div></div><div class="kpi"><div class="l">受ける予定の帰り荷</div><div class="v">'+taken+'<small>件</small></div></div><div class="kpi"><div class="l">追加の粗利（見込み）</div><div class="v '+(gain>0?'good':'')+'">'+yen(gain)+'</div></div></div>';
  if(!rows.length)return h+'<p class="small mut">運行している車両がありません。</p>';
  rows.forEach(function(r){
    h+='<div class="doc"><h3>'+esc(r.v.name)+'（'+esc(r.v.driver)+'）　<span class="small mut">最後の配送先 '+esc(r.last.name)+'　→　'+esc(S.stops[homeOf(r.v,S)].name)+'まで、空車だと約 '+Math.round(r.back)+'km　帰着 '+hm(r.x.finish)+'</span></h3>';
    var show=r.cands.slice(0,4);
    h+='<div style="overflow:auto"><table><thead><tr><th>荷主</th><th>積み込む場所</th><th>荷物</th><th class="r">運賃</th><th class="r">追加の走行</th><th class="r">追加の費用</th><th class="r">追加の粗利</th><th>帰着（拘束）</th><th></th></tr></thead><tbody>';
    show.forEach(function(z){var b=z.b,mine=b.take===r.i,other=b.take!=null&&!mine;
      h+='<tr'+(z.why?' class="mut"':'')+'><td>'+esc(b.cust)+'</td><td>'+esc(b.place)+'</td><td>'+esc(b.cargo)+'<br><span class="small mut">'+b.kg+'kg</span></td><td class="r">'+yen(b.price)+'</td><td class="r">+'+Math.round(z.ex)+'km</td><td class="r">'+yen(z.cost)+'</td><td class="r '+(z.gain>=0?'good':'bad')+'">'+(z.gain>=0?'+':'−')+yen(Math.abs(z.gain))+'</td><td>'+hm(z.fin)+'（'+hm(z.duty)+'）</td><td>'+
        (z.why?'<span class="small">'+esc(z.why)+'</span>':mine?'<b class="good">受ける予定</b> <button type="button" data-bk-free="'+b.id+'">取り消す</button>':other?'<span class="small mut">他の車で受ける予定</span>':'<button type="button" data-bk-take="'+b.id+'" data-v="'+r.i+'">仮で受ける</button>')+'</td></tr>'});
    h+='</tbody></table></div></div>';
  });
  h+='<p class="small mut">追加の費用は、走行距離あたりの費用と高速代の単価（粗利タブの設定、'+G.hwy+'円/km）、追加の運転・積込の時間の人件費で計算した目安です。「仮で受ける」は、見込みを足し上げるだけで、配車の計算や荷主への連絡はしません。</p>';
  return h;
}

/* ===== 3. 月間の拘束時間 ===== */
function hrsBox(){
  var c=cur(),md=monthDays(),G=ORD.gp,rows=[],nb=0,nw=0;
  ORD.DR.forEach(function(d){
    var vi=-1;S.vehicles.forEach(function(w,i){if(w.driver===d.name)vi=i});
    var today=(vi>=0&&c.per[vi].used)?c.per[vi].duty/60:0,cum=+d.cumH||0,avg=md.past?cum/md.past:today,
      proj=cum+today+avg*md.rest,remain=G.limH-cum-today,per=md.rest>0?remain/md.rest:null,st,cl;
    if(cum+today>G.limH){cl='bad';st='今日の配車で上限を超える'}
    else if(proj>G.limH){cl='bad';st='月末に上限を超える見込み'}
    else if(proj>G.limH-15){cl='warn';st='余裕が少ない'}
    else{cl='good';st='問題なし'}
    if(cl==='bad')nb++;else if(cl==='warn')nw++;
    rows.push({d:d,vn:vi>=0?S.vehicles[vi].name:'',today:today,cum:cum,avg:avg,proj:proj,remain:remain,per:per,cl:cl,st:st});
  });
  var h='<p class="small mut">ドライバーごとに、今月ここまでの拘束時間と、今日の配車で増える分、月末までの見込みを出します。上限は、改善基準告示の「1か月293時間」を初期値にしています（労使協定があれば年6か月までは320時間）。</p>'+
    '<div class="rate"><div class="field"><label for="xt-lim">月の拘束時間の上限（時間）</label><input type="number" id="xt-lim" data-xt-lim value="'+G.limH+'"></div></div>'+
    '<div class="kpis"><div class="kpi"><div class="l">月末に上限を超える見込み</div><div class="v '+(nb?'bad':'good')+'">'+nb+'<small>人</small></div></div><div class="kpi"><div class="l">余裕が少ない</div><div class="v '+(nw?'warn':'')+'">'+nw+'<small>人</small></div></div><div class="kpi"><div class="l">今月の稼働日（日曜を除く）</div><div class="v">'+md.total+'<small>日（残り'+md.rest+'日）</small></div></div></div>'+
    '<div style="overflow:auto"><table><thead><tr><th>ドライバー</th><th>車両</th><th class="r">今月ここまで</th><th class="r">今日の予定</th><th class="r">1日の平均</th><th class="r">月末の見込み</th><th class="r">上限まで残り</th><th class="r">残りの稼働日の1日あたり</th><th>判定</th></tr></thead><tbody>';
  rows.forEach(function(r){
    h+='<tr><td>'+esc(r.d.name)+'</td><td>'+(r.vn?esc(r.vn):'<span class="mut">—</span>')+'</td><td class="r">'+r.cum.toFixed(1)+'h</td><td class="r">'+(r.today?r.today.toFixed(1)+'h':'<span class="mut">—</span>')+'</td><td class="r">'+r.avg.toFixed(1)+'h</td><td class="r '+r.cl+'">'+r.proj.toFixed(0)+'h</td><td class="r">'+r.remain.toFixed(1)+'h</td><td class="r">'+(r.per==null?'—':r.per.toFixed(1)+'h'+(r.per<r.avg-.05?' <span class="small bad">（平均より'+(r.avg-r.per).toFixed(1)+'h少なく）</span>':''))+'</td><td class="'+r.cl+'">'+r.st+'</td></tr>'});
  h+='</tbody></table></div><p class="small mut">「今月ここまで」は、受発注タブの「ドライバー台帳」で直せます。年間の上限（3,300時間）や、休息期間・連続運転は、このデモでは月間の拘束時間だけを見ています。実際の運用は、社会保険労務士・運行管理者に確認してください。</p>';
  return h;
}

/* ===== 画面（急な変更／帰り荷／月間拘束） ===== */
function renderXtra(){
  var el=$('xtra');if(!el||!S||!plans[mode]||!ORD)return;
  ordEns();
  var tabs=[['chg','急な変更への対応'],['back','帰り荷の提案'],['hrs','月間の拘束時間']],h='<h2>運行の管理<small>急な変更・帰り荷・月間の拘束時間</small></h2><div class="tabs" style="margin:8px 0">'+tabs.map(function(t){return '<button class="tab" type="button" data-xt-view="'+t[0]+'" aria-pressed="'+(XT.view===t[0])+'">'+t[1]+'</button>'}).join('')+'</div>';
  h+=XT.view==='back'?backBox():XT.view==='hrs'?hrsBox():chgBox();
  var f=document.activeElement,keep=f&&f.id&&el.contains(f)?f.id:null;
  el.innerHTML=h;
  if(keep){var n=$(keep);if(n&&n.focus)n.focus()}
}
window.renderXtra=renderXtra;

/* ===== 2. 粗利（荷主別・車両別） ===== */
window.gpBox=function(){
  if(!S||!ORD)return '';ordEns();
  var g=afterData(),G=ORD.gp,byC={},byV=[],tot={rev:0,cost:0};
  g.forEach(function(d){
    var x=d.x,vcost=x.cost+G.hwy*x.dist+G.veh,wsum=0,rev=0;
    d.rows.forEach(function(r){r.wt=Math.max(1,r.s.w)*Math.max(5,(S.D[0][r.s.id]||5));wsum+=r.wt});
    d.rows.forEach(function(r){
      var st=repSt(repOf(r.s.id)),cnt=!(st===1||st===2)&&!(ONLYDONE&&st!==0),rv=cnt?fare(r.s).sum:0,cs=vcost*r.wt/wsum,c=custOf(r.s);
      var e=byC[c]=byC[c]||{cust:c,n:0,rev:0,cost:0};e.n++;e.rev+=rv;e.cost+=cs;rev+=rv});
    byV.push({v:d.v,x:x,rev:rev,cost:vcost});tot.rev+=rev;tot.cost+=vcost;
  });
  var cs=Object.keys(byC).map(function(k){return byC[k]}).sort(function(a,b){return (a.rev-a.cost)/(a.rev||1)-(b.rev-b.cost)/(b.rev||1)});
  var gp=tot.rev-tot.cost,gm=tot.rev?gp/tot.rev*100:0;
  var lowC=cs.filter(function(c){return !c.rev||(c.rev-c.cost)/c.rev*100<G.target}),lowV=byV.filter(function(e){return !e.rev||(e.rev-e.cost)/e.rev*100<G.target});
  var h='<p class="small mut noprint">請求できる運賃（税抜）から、車両の走行費・人件費・高速代と、車両の固定経費（償却・保険・税・車検・管理など）を引いた目安です。荷主ごとの原価は、荷量×デポからの距離で按分しています。不在・中止の分は、運賃に入らず、原価だけが残ります。</p>'+
    '<div class="rate noprint"><div class="field"><label for="gp-h">高速代の単価（円/km）</label><input type="number" id="gp-h" data-gp="hwy" value="'+G.hwy+'"></div><div class="field"><label for="gp-v">車両の固定経費（円/台・日）</label><input type="number" id="gp-v" data-gp="veh" value="'+G.veh+'"></div><div class="field"><label for="gp-t">目標の粗利率（%）</label><input type="number" id="gp-t" data-gp="target" value="'+G.target+'"></div></div>'+
    '<div class="note" style="margin:8px 0"><b>目標の粗利率 '+G.target+'% に対して</b>：全体は <b class="'+mclass(gm,G.target)+'">'+pct(gm)+'</b>（'+(gm>=G.target?'達成':'あと '+pct(G.target-gm)+' 足りません')+'）／届いていない荷主 <b class="'+(lowC.length?'bad':'good')+'">'+lowC.length+'社</b>／届いていない車両 <b class="'+(lowV.length?'bad':'good')+'">'+lowV.length+'台</b></div>'+
    '<div class="kpis"><div class="kpi"><div class="l">運賃の合計（税抜）</div><div class="v">'+yen(tot.rev)+'</div></div><div class="kpi"><div class="l">原価の合計</div><div class="v">'+yen(tot.cost)+'</div></div><div class="kpi"><div class="l">粗利</div><div class="v '+mclass(gm,G.target)+'">'+money(gp)+'</div><div class="d">粗利率 '+pct(gm)+'</div></div></div>'+
    '<h3>荷主別</h3><div style="overflow:auto"><table><thead><tr><th>荷主</th><th class="r">件数</th><th class="r">運賃</th><th class="r">原価（按分）</th><th class="r">粗利</th><th class="r">粗利率</th><th>見直しの目安</th></tr></thead><tbody>';
  cs.forEach(function(c){var m=c.rev?(c.rev-c.cost)/c.rev*100:-100,cl=mclass(m,G.target),need=c.cost/(1-G.target/100),up=c.rev?(need/c.rev-1)*100:null;
    h+='<tr><td>'+esc(c.cust)+'</td><td class="r">'+c.n+'</td><td class="r">'+yen(c.rev)+'</td><td class="r">'+yen(c.cost)+'</td><td class="r '+cl+'">'+money(c.rev-c.cost)+'</td><td class="r '+cl+'">'+pct(m)+'</td><td>'+(cl==='good'?'<span class="mut">目標を達成</span>':'目標'+G.target+'%にするには、運賃を'+(up==null?'見直し':'約 <b>+'+pct(up)+'</b>（+'+yen(need-c.rev)+'）')+'</td>')+'</tr>'});
  h+='</tbody></table></div><h3 style="margin-top:12px">車両別</h3><div style="overflow:auto"><table><thead><tr><th>車両</th><th>ドライバー</th><th class="r">走行</th><th class="r">運賃</th><th class="r">原価</th><th class="r">粗利</th><th class="r">粗利率</th><th>目標との差</th></tr></thead><tbody>';
  byV.forEach(function(e){var m=e.rev?(e.rev-e.cost)/e.rev*100:-100,cl=mclass(m,G.target);
    h+='<tr><td>'+esc(e.v.name)+'</td><td>'+esc(e.v.driver)+'</td><td class="r">'+Math.round(e.x.dist)+'km</td><td class="r">'+yen(e.rev)+'</td><td class="r">'+yen(e.cost)+'</td><td class="r '+cl+'">'+money(e.rev-e.cost)+'</td><td class="r '+cl+'">'+pct(m)+'</td><td class="'+cl+'">'+(m>=G.target?'達成':'あと '+pct(G.target-m)+'')+'</td></tr>'});
  h+='</tbody></table></div><p class="small mut">運賃は「日報・請求」の仮の料金表、原価の単価は配車タブの「計算の条件」と上の欄の仮の値です。お客様の実際の運賃表・燃料・高速・人件費に置き換えると、荷主ごとの採算の目安として使えます。</p>';
  return h;
};

/* ===== 6. 電話メモの自動入力 ===== */
var WK='月火水木金土日';
function isoOf(y,m,d){return y+'-'+(m<10?'0':'')+m+'-'+(d<10?'0':'')+d}
function parseDate(t){
  var m,now=new Date(),td=isoDay(now);
  if(/明後日|あさって/.test(t))return addDays(2);
  if(/明日|あした/.test(t))return addDays(1);
  if(/今日|本日/.test(t))return addDays(0);
  if((m=t.match(/(\d{1,2})\s*[\/月]\s*(\d{1,2})\s*日?/))){var iso=isoOf(now.getFullYear(),+m[1],+m[2]);return iso<td?isoOf(now.getFullYear()+1,+m[1],+m[2]):iso}
  if((m=t.match(/(来週|再来週|今週)?の?([月火水木金土日])曜/))){
    var idx=WK.indexOf(m[2]),mon=-((now.getDay()+6)%7);
    if(m[1]==='来週')return addDays(mon+7+idx);if(m[1]==='再来週')return addDays(mon+14+idx);if(m[1]==='今週')return addDays(mon+idx);
    var js=(idx+1)%7,diff=(js-now.getDay()+7)%7;return addDays(diff||7)}
  if((m=t.match(/(\d{1,2})日/))){var d=+m[1],y=now.getFullYear(),mo=now.getMonth()+1;if(d<now.getDate()){mo++;if(mo>12){mo=1;y++}}return isoOf(y,mo,d)}
  return '';
}
function parseKg(t){
  var m=t.match(/(\d+(?:\.\d+)?)\s*(?:t|ｔ|トン|㌧)(?![a-z])/i);if(m)return Math.round(parseFloat(m[1])*1000);
  m=t.match(/(\d[\d,]*(?:\.\d+)?)\s*(?:kg|ｋｇ|㎏|キロ)/i);if(m)return Math.round(parseFloat(m[1].replace(/,/g,'')));
  return 0;
}
function parsePlace(t){var best=null,at=1e9;PLACES_TAKA.forEach(function(p){var k=t.indexOf(p[0]);if(k>=0&&k<at){at=k;best=p[0]}});return best||''}
var CG=[['鋼材','鋼材|鉄筋|H鋼|鉄骨|パイプ|鋼板'],['合板・建材','合板|建材|木材|ベニヤ|サッシ'],['機械・設備','機械|設備|機器|重機|プレス'],['コンクリート製品','コンクリート|ブロック|側溝|ヒューム管|U字溝|二次製品'],['足場材（ユニック）','足場|ユニック|クレーン']];
function parseCargo(t){for(var i=0;i<CG.length;i++)if(new RegExp(CG[i][1]).test(t))return CG[i][0];return ''}
function coreName(n){return String(n).replace(/[（(].*?[）)]/g,'').replace(/株式会社|有限会社/g,'').replace(/\s/g,'')}
function findCust(name){
  var n=coreName(name);if(n.length<2)return 0;var hit=0;
  PLN.C.forEach(function(c){var k=coreName(c.n);if(k.length>=2&&(n.indexOf(k)>=0||k.indexOf(n)>=0))hit=c.id});return hit;
}
function parseCust(t){
  var hit=0;PLN.C.forEach(function(c){var k=coreName(c.n);if(k.length>=2&&t.replace(/\s/g,'').indexOf(k)>=0)hit=c.id});
  if(hit)return {id:hit,name:''};
  var m=t.match(/([一-龥ァ-ヶーA-Za-z0-9]{2,10}(?:（株）|\(株\)|（有）|\(有\)|株式会社|有限会社|商事|工業|鉄工|建設|物産|建材|機材|商店|工務店))/);
  return m?{id:0,name:m[1]}:{id:0,name:''};
}
function parseSlot(t){return /午前/.test(t)?'午前':/午後/.test(t)?'午後':'終日'}
function ruleParse(t){var c=parseCust(t);return {date:parseDate(t),cust:c.id,cname:c.name,place:parsePlace(t),cargo:parseCargo(t),kg:parseKg(t),slot:parseSlot(t)}}
function applyMemo(r,src){
  var miss=[],q=PLN_IN;
  if(r.date)q.date=r.date;else miss.push('日付');
  if(r.cust){q.cust=String(r.cust);q.cname=''}else if(r.cname){q.cust='new';q.cname=r.cname}else{q.cust='';q.cname='';miss.push('荷主')}
  if(r.place)q.place=r.place;else miss.push('行き先');
  if(r.cargo)q.cargo=r.cargo;else miss.push('荷物');
  if(r.kg>0)q.kg=String(r.kg);else miss.push('重量');
  q.slot=r.slot||'終日';q.veh=0;
  var got=[];if(r.date)got.push(mdw(r.date));if(r.cust)got.push(pCust(r.cust).n);else if(r.cname)got.push(r.cname+'（新しい荷主）');if(r.place)got.push('多可→'+r.place);if(r.cargo)got.push(r.cargo);if(r.kg>0)got.push(r.kg+'kg');got.push(q.slot);
  XM.note=src+'で読み取りました：'+got.join('／')+(miss.length?'。読み取れなかった項目：'+miss.join('、')+'（下の入力欄で選んでください）':'。')+'　内容を確認して、「仮押さえで入れる」か「確定で入れる」を押してください。';
}
async function doMemo(){
  var t=($('xm-t')||{}).value||XM.text;XM.text=t;if(!String(t).trim()){XM.note='電話のメモを入力してください。';renderPlan();return}
  var r=ruleParse(t),src='ルール（キーワードの照合）';
  if(typeof hsGemHasKey==='function'&&hsGemHasKey()){
    XM.busy=true;XM.note='Geminiで読み取っています…';renderPlan();
    try{
      var tdy=new Date(),pr='今日は '+isoDay(tdy)+'（'+DOWN[tdy.getDay()]+'曜日）です。次の電話メモから、運送の依頼内容を読み取り、JSONオブジェクトだけを返してください。\n{"date":"YYYY-MM-DD または null","customer":"荷主の名前 または null","destination":"行き先の地名（都市名）または null","cargo":"荷物 または null","weight_kg":数値 または null,"slot":"午前|午後|終日 または null"}\n書かれていないことは null にして、推測で補わないでください。トンはkgに換算してください。\nメモ：'+t;
      var o=JSON.parse(String(await hsGemText(pr)).trim().replace(/^```(?:json)?/i,'').replace(/```$/,'').trim());
      if(o.date&&/^\d{4}-\d{2}-\d{2}$/.test(o.date))r.date=o.date;
      if(o.customer){var id=findCust(o.customer);if(id){r.cust=id;r.cname=''}else if(!r.cust){r.cname=String(o.customer).slice(0,30)}}
      if(o.destination){var pl=parsePlace(String(o.destination));if(pl)r.place=pl}
      if(o.cargo){var cg=parseCargo(String(o.cargo));r.cargo=cg||String(o.cargo).slice(0,30)}
      if(+o.weight_kg>0)r.kg=Math.round(+o.weight_kg);
      if(o.slot==='午前'||o.slot==='午後'||o.slot==='終日')r.slot=o.slot;
      src='Gemini';
    }catch(e){src='ルール（Geminiは使えませんでした：'+(e&&e.message?String(e.message).slice(0,60):'エラー')+'）'}
    XM.busy=false;
  }
  applyMemo(r,src);renderPlan();
}
window.plnMemoBox=function(){
  var ai=typeof hsGemHasKey==='function'&&hsGemHasKey();
  return '<div class="memo" style="margin:8px 0"><label for="xm-t" class="small"><b>電話メモを貼って自動入力</b>　<span class="mut">例：「サンプル鉄工の山田さん。来週火曜に広島へ、鋼材を2.4トン、午前中で」</span></label>'+
    '<textarea id="xm-t" rows="3" style="width:100%" placeholder="電話で聞いた内容を、そのまま書くか、貼ってください">'+esc(XM.text)+'</textarea>'+
    '<div style="margin:4px 0"><button type="button" data-xm-go'+(XM.busy?' disabled':'')+'>メモから入力する</button> <span class="small mut">'+(ai?'「データ・条件」タブにGeminiのキーが入っているため、Geminiで読み取ります（メモの文面はGoogleに送られます）。':'キーワードで読み取ります。Geminiのキーを入れると、言い回しが違っても読み取れます。')+'</span></div>'+
    (XM.note?'<div class="small '+(/読み取れなかった|入力してください/.test(XM.note)?'warn':'good')+'">'+esc(XM.note)+'</div>':'')+'</div>';
};

/* ===== 操作 ===== */
document.addEventListener('click',function(e){
  var t=e.target.closest&&e.target.closest('[data-xt-view],[data-xt-go],[data-xt-back],[data-bk-take],[data-bk-free],[data-xm-go]');if(!t)return;
  if(t.hasAttribute('data-xm-go')){if(!$('plan').contains(t))return;doMemo();return}
  if(!$('xtra').contains(t))return;
  if(t.hasAttribute('data-xt-view')){XT.view=t.getAttribute('data-xt-view');renderXtra()}
  else if(t.hasAttribute('data-xt-go'))doOut();
  else if(t.hasAttribute('data-xt-back'))doBack(+t.getAttribute('data-xt-back'));
  else if(t.hasAttribute('data-bk-take')||t.hasAttribute('data-bk-free')){
    var id=+(t.getAttribute('data-bk-take')||t.getAttribute('data-bk-free')),b=ORD.BK.filter(function(z){return z.id===id})[0];if(!b)return;
    b.take=t.hasAttribute('data-bk-take')?+t.getAttribute('data-v'):null;ordSave();renderXtra();
  }
});
document.addEventListener('change',function(e){
  var t=e.target;if(!t.closest)return;
  if(t.hasAttribute('data-xt')&&$('xtra').contains(t)){XT[t.getAttribute('data-xt')]=t.value;return}
  if(t.hasAttribute('data-xt-lim')&&$('xtra').contains(t)){ordEns();ORD.gp.limH=Math.max(1,parseFloat(t.value)||293);ordSave();renderXtra();return}
  if(t.hasAttribute('data-gp')&&$('after').contains(t)){ordEns();var v=parseFloat(t.value);ORD.gp[t.getAttribute('data-gp')]=isFinite(v)&&v>=0?v:ORD.gp[t.getAttribute('data-gp')];ordSave();renderAfter();renderXtra()}
});
document.addEventListener('input',function(e){var t=e.target;if(t&&t.id==='xm-t')XM.text=t.value});

if(typeof S!=='undefined'&&S&&typeof lastCur!=='undefined'&&lastCur)renderXtra();
if(typeof renderPlan==='function'&&typeof PLN!=='undefined'&&PLN)renderPlan();
})();
