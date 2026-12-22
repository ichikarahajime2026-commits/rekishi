/* 全国歴史マップ — GitHub Pages 静的版 */
(function(){
"use strict";

var ERAS = ["縄文","弥生","古墳","飛鳥","奈良","平安","鎌倉","室町","戦国","江戸","明治","大正","昭和","時代不明"];
var ERA_COLOR = {
  "縄文":"#795548","弥生":"#a67c52","古墳":"#c9a227","飛鳥":"#ab47bc","奈良":"#7e57c2",
  "平安":"#3f51b5","鎌倉":"#2e7d32","室町":"#00897b","戦国":"#c62828","江戸":"#d84315",
  "明治":"#ef6c00","大正":"#d81b60","昭和":"#546e7a","時代不明":"#9e9e9e"
};
var PREF_CODE = {"北海道":"01","青森県":"02","岩手県":"03","宮城県":"04","秋田県":"05","山形県":"06","福島県":"07","茨城県":"08","栃木県":"09","群馬県":"10","埼玉県":"11","千葉県":"12","東京都":"13","神奈川県":"14","新潟県":"15","富山県":"16","石川県":"17","福井県":"18","山梨県":"19","長野県":"20","岐阜県":"21","静岡県":"22","愛知県":"23","三重県":"24","滋賀県":"25","京都府":"26","大阪府":"27","兵庫県":"28","奈良県":"29","和歌山県":"30","鳥取県":"31","島根県":"32","岡山県":"33","広島県":"34","山口県":"35","徳島県":"36","香川県":"37","愛媛県":"38","高知県":"39","福岡県":"40","佐賀県":"41","長崎県":"42","熊本県":"43","大分県":"44","宮崎県":"45","鹿児島県":"46","沖縄県":"47"};
var meta = null, spots = [];       // spots: [id,name,era,pref,city,lat,lng]
var eraOn = {};                    // era -> bool (default: all on except 時代不明)
ERAS.forEach(function(e){ eraOn[e] = (e !== "時代不明"); });
var keyword = "";
var detailsCache = {};             // prefCode -> {id: [addr,desc,status,url,aff?]}
var listShown = 0, currentFiltered = [];
var CALLOUT_ZOOM = 15;             // このズーム以上で名前の吹き出しを出す
var CALLOUT_MAX = 60;              // 吹き出しの最大表示数（密集時は間引き）
var allMarkers = [];               // 表示中のマーカー（吹き出し用）
var calloutMarkers = [];           // 吹き出しを表示中のマーカー

var map = L.map("map").setView([36.2, 138.25], 5);
var lightTiles = L.tileLayer("https://cyberjapandata.gsi.go.jp/xyz/pale/{z}/{x}/{y}.png",
  {maxZoom:18, attribution:'&copy; <a href="https://maps.gsi.go.jp/">国土地理院</a>'});
/* 暗いモード用：標準地図タイル（色・地形の情報が多いので反転しても地形が見える） */
var darkTiles = L.tileLayer("https://cyberjapandata.gsi.go.jp/xyz/std/{z}/{x}/{y}.png",
  {maxZoom:18, attribution:'&copy; <a href="https://maps.gsi.go.jp/">国土地理院</a>'});
lightTiles.addTo(map);
function applyThemeTiles(){
  var dark = document.documentElement.getAttribute("data-theme") === "dark";
  if(dark){
    if(map.hasLayer(lightTiles)) map.removeLayer(lightTiles);
    if(!map.hasLayer(darkTiles)) map.addLayer(darkTiles);
  }else{
    if(map.hasLayer(darkTiles)) map.removeLayer(darkTiles);
    if(!map.hasLayer(lightTiles)) map.addLayer(lightTiles);
  }
}

/* スクロールで地図に戻った時にタイルが消える問題への対策 */
window.addEventListener("resize", function(){ map.invalidateSize(); });
if("IntersectionObserver" in window){
  new IntersectionObserver(function(es){
    es.forEach(function(e){ if(e.isIntersecting){ map.invalidateSize(); } });
  }).observe(document.getElementById("map"));
}

var cluster = L.markerClusterGroup({
  chunkedLoading:true, maxClusterRadius:60, disableClusteringAtZoom:CALLOUT_ZOOM,
  iconCreateFunction:function(c){
    var n = c.getChildCount();
    var cls = n < 10 ? "small" : (n < 100 ? "medium" : "large");
    return L.divIcon({html:"<div><span>"+n+"</span></div>", className:"marker-cluster marker-cluster-"+cls, iconSize:L.point(40,40)});
  }
});
map.addLayer(cluster);
map.on("moveend", updateCallouts);
map.on("zoomend", updateCallouts);

function esc(s){
  return String(s==null?"":s).replace(/[&<>"']/g, function(c){
    return {"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c];
  });
}
function fmt(n){ return n.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ","); }

/* ---------- data load ---------- */
Promise.all([
  fetch("data/meta.json").then(function(r){ return r.json(); }),
  fetch("data/index.json").then(function(r){ return r.json(); })
]).then(function(res){
  meta = res[0]; spots = res[1].spots;
  buildEraButtons(); buildLegend();
  document.getElementById("shownCount").textContent =
    "全" + fmt(meta.total) + "件（時代が分かるもの " + fmt(meta.known) + "件＋時代不明 " + fmt(meta.unknown) + "件）";
  applyFilters();
}).catch(function(err){
  document.getElementById("shownCount").textContent = "データの読み込みに失敗しました。時間をおいて再度お試しください。";
  console.error(err);
});

/* ---------- filters UI ---------- */
function buildEraButtons(){
  var row = document.getElementById("eraRow");
  ERAS.forEach(function(e){
    var b = document.createElement("button");
    b.type = "button"; b.className = "era-btn" + (eraOn[e] ? "" : " off");
    b.style.setProperty("--c", ERA_COLOR[e]);
    b.dataset.era = e;
    b.innerHTML = '<span class="dot"></span>' + esc(e) +
      ' <span class="cnt">' + fmt(meta.eras[e] || 0) + '</span>';
    b.addEventListener("click", function(){
      eraOn[e] = !eraOn[e];
      b.classList.toggle("off", !eraOn[e]);
      applyFilters();
    });
    row.appendChild(b);
  });
}
function buildLegend(){
  var el = document.getElementById("legend");
  var html = '<span class="legend-title">色の凡例</span>';
  ERAS.forEach(function(e){
    html += '<span class="legend-item"><span class="dot" style="background:' + ERA_COLOR[e] + '"></span>' + esc(e) + ' <span class="cnt">' + fmt(meta.eras[e] || 0) + '</span></span>';
  });
  el.innerHTML = html;
}
document.getElementById("keyword").addEventListener("input", function(e){
  keyword = e.target.value.trim(); applyFilters();
});

/* ---------- filtering & markers ---------- */
function filteredSpots(){
  var kw = keyword.toLowerCase();
  return spots.filter(function(s){
    if(!eraOn[s[2]]) return false;
    if(kw && (s[1]+" "+s[3]+" "+s[4]).toLowerCase().indexOf(kw) === -1) return false;
    return true;
  });
}
function applyFilters(){
  currentFiltered = filteredSpots();
  cluster.clearLayers();
  var markers = [];
  currentFiltered.forEach(function(s){
    var m = L.circleMarker([s[5], s[6]], {
      radius:6, color:"#fff", weight:1.5, fillColor:ERA_COLOR[s[2]], fillOpacity:.9
    });
    m._spotId = s[0];
    m._spot = s;
    m.on("click", function(){ openDetail(s); });
    markers.push(m);
  });
  cluster.addLayers(markers);
  allMarkers = markers;
  updateCallouts();
  var note = eraOn["時代不明"] ? "" : "（時代不明は非表示中）";
  document.getElementById("shownCount").textContent =
    "表示中 " + fmt(currentFiltered.length) + "件 / 全" + fmt(meta.total) + "件 " + note;
  if(!document.getElementById("listPanel").hidden){ renderList(true); }
}

/* ---------- ズーム時の名前表示 ---------- */
function clearCallouts(){
  calloutMarkers.forEach(function(mk){ try{ mk.unbindTooltip(); }catch(e){} });
  calloutMarkers = [];
}
function updateCallouts(){
  if(!map || !allMarkers.length) return;
  clearCallouts();
  if(map.getZoom() < CALLOUT_ZOOM) return;
  var bounds = map.getBounds();
  var inView = [];
  allMarkers.forEach(function(mk){
    if(bounds.contains(mk.getLatLng())) inView.push(mk);
  });
  if(!inView.length) return;
  var step = Math.max(1, Math.ceil(inView.length / CALLOUT_MAX));
  for(var i = 0; i < inView.length; i += step){
    var mk = inView[i];
    var s = mk._spot;
    if(!s) continue;
    calloutMarkers.push(mk);
    fillCallout(mk, s);
  }
}
function fillCallout(mk, s){
  var code = PREF_CODE[s[3]];
  getDetails(code).then(function(d){
    if(calloutMarkers.indexOf(mk) === -1) return;
    if(!map || map.getZoom() < CALLOUT_ZOOM) return;
    var det = d[s[0]] || ["", "", "", ""];
    var desc = det[1] || "";
    if(desc.length > 30) desc = desc.slice(0, 30) + "…";
    var html = '<b>' + esc(s[1]) + '</b><br><span class="co-era">' + esc(s[2]) + '</span>' +
      (desc ? '・<span class="co-desc">' + esc(desc) + '</span>' : '');
    mk.bindTooltip(html, {permanent:true, direction:'top', offset:[0,-10], className:'map-callout', interactive:false});
  }).catch(function(){});
}

/* ---------- detail ---------- */
function getDetails(prefCode){
  if(detailsCache[prefCode]) return Promise.resolve(detailsCache[prefCode]);
  return fetch("data/details/" + prefCode + ".json").then(function(r){ return r.json(); })
    .then(function(d){ detailsCache[prefCode] = d; return d; });
}
function openDetail(s){
  var code = PREF_CODE[s[3]];
  getDetails(code).then(function(d){
    var det = d[s[0]] || ["", "", "", ""];
    var addr = det[0], desc = det[1], status = det[2], url = det[3], aff = det[4];
    var html = '<h2>' + esc(s[1]) + '</h2>' +
      '<p class="d-meta"><span class="era-chip" style="background:' + ERA_COLOR[s[2]] + '">' + esc(s[2]) + '</span> ' +
      esc(s[3]) + ' ' + esc(s[4]) + '</p>' +
      (addr ? '<p class="d-label">住所</p><p>' + esc(addr) + '</p>' : '') +
      (desc ? '<p class="d-label">関連人物・出来事</p><p>' + esc(desc) + '</p>' : '') +
      (status ? '<p class="d-label">今の状態</p><p>' + esc(status) + (s[2]==="時代不明" ? '（座標は代表点です）' : '') + '</p>' : '') +
      (url ? '<p class="d-label">情報源</p><p><a href="' + esc(url) + '" target="_blank" rel="noopener">出典を見る</a></p>' : '');
    if(aff){
      html += '<div class="aff-card"><h3>【関連する本】</h3>' +
        '<p>『' + esc(aff[0]) + '』 <span class="aff-price">' + esc(aff[2]) + '円</span></p>' +
        '<a class="aff-btn" href="https://www.amazon.co.jp/dp/' + esc(aff[1]) + '?tag=gadgettarou-22" target="_blank" rel="noopener">Amazonで見る</a>' +
        '<p class="aff-note">価格・在庫は2026年12月22日に確認したものです。購入前にAmazonで当日確認してください。</p></div>';
    }
    document.getElementById("detailBody").innerHTML = html;
    document.getElementById("detailPanel").hidden = false;
  }).catch(function(err){
    document.getElementById("detailBody").innerHTML = "<p>詳細の読み込みに失敗しました。</p>";
    document.getElementById("detailPanel").hidden = false;
    console.error(err);
  });
}
document.getElementById("detailClose").addEventListener("click", function(){
  document.getElementById("detailPanel").hidden = true;
});

/* ---------- list ---------- */
document.getElementById("listBtn").addEventListener("click", function(){
  var p = document.getElementById("listPanel");
  p.hidden = !p.hidden;
  if(!p.hidden) renderList(true);
});
function renderList(reset){
  if(reset) listShown = 0;
  var ul = document.getElementById("listItems");
  if(reset) ul.innerHTML = "";
  var sorted = currentFiltered.slice().sort(function(a,b){
    if(a[3]!==b[3]) return PREF_CODE[a[3]] < PREF_CODE[b[3]] ? -1 : 1;
    return a[1] < b[1] ? -1 : 1;
  });
  var next = sorted.slice(listShown, listShown+50);
  next.forEach(function(s){
    var li = document.createElement("li");
    li.innerHTML = '<span class="era-chip" style="background:' + ERA_COLOR[s[2]] + '">' + esc(s[2]) + '</span>' +
      '<span class="list-name">' + esc(s[1]) + '</span>' +
      '<span class="list-meta">' + esc(s[3]) + ' ' + esc(s[4]) + '</span>';
    li.addEventListener("click", function(){
      map.setView([s[5], s[6]], 13);
      openDetail(s);
    });
    ul.appendChild(li);
  });
  listShown += next.length;
  document.getElementById("listCount").textContent = "（" + fmt(listShown) + " / " + fmt(sorted.length) + "件）";
  document.getElementById("moreBtn").style.display = listShown < sorted.length ? "" : "none";
}
document.getElementById("moreBtn").addEventListener("click", function(){ renderList(false); });

/* ---------- theme ---------- */
var themeBtn = document.getElementById("themeToggle");
themeBtn.addEventListener("click", function(){
  var dark = document.documentElement.getAttribute("data-theme") !== "dark";
  document.documentElement.setAttribute("data-theme", dark ? "dark" : "light");
  themeBtn.textContent = dark ? "☀️ 明るくする" : "🌙 暗くする";
  applyThemeTiles();
});
})();
