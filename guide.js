/* 使い方ガイド：はじめて使う人向けの説明。ヘッダーの「使い方」から開く。 */
(function(){
  var KEY='haisha-guide-seen-v1';
  var css=''+
  '#guide{position:fixed;inset:0;z-index:9997;background:rgba(15,23,42,.55);display:none;align-items:center;justify-content:center;padding:16px}'+
  '#guide.on{display:flex}'+
  '#guide .gbox{background:#fff;color:#1f2937;border-radius:12px;padding:18px 20px;width:100%;max-width:720px;max-height:88vh;overflow:auto;box-shadow:0 10px 40px rgba(0,0,0,.3);font-size:14px;line-height:1.7}'+
  '#guide h2{margin:0 0 4px;font-size:18px;color:#111}'+
  '#guide h3{margin:16px 0 4px;font-size:15px;color:#111;border-left:4px solid #2563eb;padding-left:8px}'+
  '#guide p{margin:4px 0}'+
  '#guide ol,#guide ul{margin:4px 0 4px 1.2em;padding:0}'+
  '#guide li{margin:2px 0}'+
  '#guide .gnote{background:#f3f4f6;border-radius:8px;padding:8px 10px;margin:8px 0;font-size:13px}'+
  '#guide .gx{position:sticky;top:0;float:right;font-size:14px;padding:6px 12px}'+
  '#guide details{border:1px solid #d1d5db;border-radius:8px;margin:6px 0;padding:6px 10px}'+
  '#guide summary{cursor:pointer;font-weight:700}'+
  '#guide-btn{font-size:12px;padding:3px 10px;min-height:0;border-radius:99px;border:1px solid #b8c6d4;background:transparent;color:#fff;cursor:pointer}'+
  '#guide-btn:hover{background:rgba(255,255,255,.12)}'+
  '#guide-tip{background:#eff6ff;border:1px solid #bfdbfe;color:#1e3a8a;border-radius:8px;padding:8px 12px;margin:0 0 10px;font-size:13px;display:flex;gap:10px;align-items:center;flex-wrap:wrap}'+
  '#guide-tip button{font-size:12px;padding:3px 10px;min-height:0}'+
  '@media print{#guide,#guide-btn,#guide-tip{display:none!important}}';

  var body=''+
  '<button type="button" class="gx" id="guide-close">閉じる</button>'+
  '<h2>使い方（はじめての方へ）</h2>'+
  '<p>配送の案件を入れると、車両・時間・積載・運転時間の決まりを守って、<b>配車案を自動で作る</b>アプリです。配車のあとの日報・請求書の下書き、見積づくりまで、ひと通りできます。</p>'+
  '<div class="gnote">画面の荷主・地名・金額は、デモ用の架空のものです。入力した内容は、ログインして使っている間はサーバーに保存されます（ログインなしの公開版は、このブラウザだけ）。</div>'+

  '<h3>まず、3分で試す</h3>'+
  '<ol>'+
  '<li>「<b>配車</b>」タブを開きます。最初から、自動で作った配車案が出ています。</li>'+
  '<li>地図の点や、「車両ごとの運行」の行を、クリックします。その車両の<b>運行指示書</b>（順番・到着時刻・荷量）が、下に出ます。</li>'+
  '<li>「<b>自動配車を実行</b>」を押すと、組み直します。「従来の手組み（想定）」に切り替えると、人が組んだ場合との違いを比べられます。</li>'+
  '<li>「<b>先の受注・変更</b>」タブで、電話を受けた想定の案件を1件入れてみます（下の説明を見てください）。</li>'+
  '</ol>'+

  '<h3>タブごとの使い方</h3>'+
  '<details open><summary>配車：自動で組んで、手で直す</summary><ul>'+
  '<li><b>見方</b>：左の地図は届け先と経路、右は車両ごとの運行（時間の帯・拘束・運転時間）。緑の「条件OK」は、決まりを守れている印です。</li>'+
  '<li><b>手で直す</b>：運行指示書の「↑↓」で順番を変えます。「指定車両」を変えるか、行をほかの車両へドラッグすると、担当が変わります。「固定」にしておくと、再計算しても担当が変わりません。</li>'+
  '<li><b>組めない荷物</b>：「未割当の配送先とその理由」に出ます。理由は数字つきです。日帰りだと運転が上限を超える荷物には、「<b>◯号車を泊まり運行にして組み直す</b>」のボタンが出ます。</li>'+
  '<li><b>車両の条件を変える</b>：「この車両の上限・下限を設定する」を開いて、走行距離・件数・泊まりなどを入れ、「この条件で再計算」を押します。<b>押さないと数字は変わりません</b>（赤い警告が出ます）。</li>'+
  '<li><b>ほかに</b>：下の「運行の管理」に、急な変更への対応（ドライバーが休み・車両が故障したとき）、帰り荷の提案、月間の拘束時間があります。Excel・CSVにも出力できます。</li>'+
  '</ul></details>'+

  '<details><summary>先の受注・変更：電話の受付、見積、先の日の配車</summary><ul>'+
  '<li><b>電話の受付</b>：荷主・日付・行き先・荷物・重量を入れると、その日の空きと使える車両が出ます。「仮押さえで入れる」か「確定で入れる」で、案件になります。電話メモを貼って自動入力もできます。</li>'+
  '<li><b>見積</b>：荷主・行き先・重量を入れて「この条件で見積を作る」を押すと、距離制運賃の概算と、メール・FAX用の案内文の下書きが出ます（高速料金・待機料は含みません）。</li>'+
  '<li><b>先の日をまとめて配車</b>：カレンダーの下のボタンで、今日以降の案件がある日を、日ごとに自動で組みます。前の日の帰着が遅い車両は、休息11時間を空けてから出発します。結果は「配車」タブの「日ごとの配車結果」に出ます。</li>'+
  '<li><b>日程や数量が変わったとき</b>：案件を直すと、「変更と連絡」に、影響と連絡先、電話メモ・FAXの文面が出ます。</li>'+
  '<li><b>日付が古いとき</b>：「サンプルに戻す」を押すと、今日の日付に合ったサンプルになります（いまの案件は消えます）。</li>'+
  '</ul></details>'+

  '<details><summary>運行管理：当日の進み具合</summary><ul>'+
  '<li>当日の運行の進み具合を、地図と一覧で見ます（疑似データ）。遅れが出た車両の、再配車の例も見られます。</li>'+
  '</ul></details>'+

  '<details><summary>日報・請求：配車のあとの仕事</summary><ul>'+
  '<li><b>日報</b>：ドライバー別の日報が自動で出ます。「実績」を「完了」「不在・持戻り」などに変えると、請求に反映されます。備考に、待ち時間などを書けます。</li>'+
  '<li><b>請求書の下書き</b>：荷主別に出ます。単価は、標準の単価と、荷主別・行き先別の運賃表で決まります。CSVとExcelに出力できます。</li>'+
  '<li><b>請求の確認</b>：請求の前に見直す点（不在の再配達料、待ち時間の備考、運賃の設定漏れなど）を拾います。</li>'+
  '<li><b>運行記録の点検</b>：運転・拘束時間、休息、ドライバーの書類の期限、車検・点検、日報の記入漏れを拾います。</li>'+
  '<li><b>粗利</b>：荷主別・車両別の粗利を見ます（仮の数字）。</li>'+
  '</ul></details>'+

  '<details><summary>受発注・協力会社、データ・条件</summary><ul>'+
  '<li><b>受発注・協力会社</b>：協力会社、車両、ドライバー、荷主別運賃の台帳です。車検切れの車両と、免許切れのドライバーは、配車から自動で外れます。</li>'+
  '<li><b>データ・条件</b>：件数・規模、平均時速、道路距離の求め方（直線距離×倍率か、実際の道路距離か）、積込・荷降ろしの時間、割増の単価などを変えられます。</li>'+
  '</ul></details>'+

  '<h3>ログインと承認（ログインして使う版）</h3>'+
  '<ul>'+
  '<li><b>ログイン</b>：利用者ごとのIDとパスワードです。5回続けて間違えると、15分間ログインできません。</li>'+
  '<li><b>権限</b>：管理者（すべて＋承認と利用者の管理）、配車担当（配車と受注の編集）、閲覧のみ（自分の車両の、承認済みの指示書を見て、「完了」「不在・持戻り」を報告する）。報告は日報に入ります。</li>'+
  '<li><b>取り込んだデータ</b>：ログインして使う版では、配車と一緒にサーバーに保存され、承認できます。</li>'+
  '<li><b>承認</b>：管理者が「この配車案を承認する」を押すまで、「案」です。承認の後に配車や受注が変わると、「案」に戻ります。</li>'+
  '<li><b>条件違反</b>：手で順番や担当を変えて違反になる時は、内容が出ます。確認してから保存します。</li>'+
  '<li><b>操作記録</b>：管理者は「利用者・記録」タブで、誰がいつ何を変えたかを見られます。</li>'+
  '</ul>'+

  '<h3>困ったとき</h3>'+
  '<ul>'+
  '<li><b>数字が変わらない</b>：条件を変えたあとは、「この条件で再計算」か「自動配車を実行」を押します。</li>'+
  '<li><b>荷物が未割当になる</b>：未割当の表の理由を見ます（運転時間の上限、時間指定、積載量、指定車両など）。泊まりで組めるときは、ボタンが出ます。</li>'+
  '<li><b>前の状態に戻したい</b>：ログインしているときは、右上の「履歴」から、保存した時点に戻せます。「バックアップ保存」「復元」も使えます。</li>'+
  '<li><b>「お試し用のデータ」とは</b>：ログイン画面で選ぶと、デモ用のデータとは別に保存されます。自由に試せます。</li>'+
  '</ul>'+
  '<p class="small" style="font-size:12px;color:#6b7280;margin-top:12px">このアプリは商談用のデモです。料金・荷主・地名は仮のもので、実際の請求や運行の判断は、お使いの仕組みと運行管理者の確認で行ってください。</p>';

  function ready(fn){if(document.readyState!=='loading')fn();else document.addEventListener('DOMContentLoaded',fn)}
  ready(function(){
    var st=document.createElement('style');st.textContent=css;document.head.appendChild(st);
    var ov=document.createElement('div');ov.id='guide';ov.setAttribute('role','dialog');ov.setAttribute('aria-modal','true');ov.setAttribute('aria-label','使い方');
    ov.innerHTML='<div class="gbox" tabindex="-1">'+body+'</div>';document.body.appendChild(ov);
    var box=ov.firstChild,last=null;
    function open(){last=document.activeElement;ov.classList.add('on');box.scrollTop=0;box.focus();try{localStorage.setItem(KEY,'1')}catch(e){}var t=document.getElementById('guide-tip');if(t)t.remove()}
    function close(){ov.classList.remove('on');if(last&&last.focus)last.focus()}
    ov.addEventListener('click',function(e){if(e.target===ov||e.target.id==='guide-close')close()});
    document.addEventListener('keydown',function(e){if(e.key==='Escape'&&ov.classList.contains('on'))close()});
    var bar=document.querySelector('.appbar-in');
    if(bar){var b=document.createElement('button');b.type='button';b.id='guide-btn';b.textContent='使い方';b.setAttribute('aria-haspopup','dialog');b.addEventListener('click',open);bar.appendChild(b)}
    var seen=false;try{seen=!!localStorage.getItem(KEY)}catch(e){}
    var wrap=document.querySelector('.wrap');
    if(!seen&&wrap){
      var tip=document.createElement('div');tip.id='guide-tip';tip.innerHTML='<span>はじめての方へ：画面の見方と操作の流れを、「使い方」にまとめました。</span><button type="button" id="guide-tip-open">使い方を見る</button><button type="button" id="guide-tip-x">あとで</button>';
      wrap.insertBefore(tip,wrap.firstChild);
      tip.querySelector('#guide-tip-open').addEventListener('click',open);
      tip.querySelector('#guide-tip-x').addEventListener('click',function(){tip.remove()});
    }
  });
})();
