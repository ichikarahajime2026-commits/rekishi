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
var PREFS = Object.keys(PREF_CODE);

var meta = null, spots = [];       // spots: [id,name,era,pref,city,lat,lng]
var eraOn = {};                    // era -> bool (default: all on except 時代不明)
ERAS.forEach(function(e){ eraOn[e] = (e !== "時代不明"); });
var selPrefs = new Set();
var selCity = "";
var keyword = "";
var detailsCache = {};             // prefCode -> {id: [addr,desc,status,url,aff?]}
var listShown = 0, currentFiltered = [];

var map = L.map("map").setView([36.2, 138.25], 5);
var lightTiles = L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png",
  {maxZoom:19, attribution:'&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'});
var darkTiles = L.tileLayer("https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png",
  {maxZoom:19, attribution:'&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors &copy; <a href="https://carto.com/">CARTO</a>'});
lightTiles.addTo(map);

var cluster = L.markerClusterGroup({
  chunkedLoading:true, maxClusterRadius:60,
  iconCreateFunction:function(c){
    var n = c.getChildCount();
    var cls = n < 10 ? "small" : (n < 100 ? "medium" : "large");
    return L.divIcon({html:"<div><span>"+n+"</span></div>", className:"marker-cluster marker-cluster-"+cls, iconSize:L.point(40,40)});
  }
});
map.addLayer(cluster);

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
  buildEraButtons(); buildPrefPanel();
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
function buildPrefPanel(){
  var panel = document.getElementById("prefPanel");
  PREFS.forEach(function(p){
    var lab = document.createElement("label");
    var cb = document.createElement("input");
    cb.type = "checkbox"; cb.value = p;
    cb.addEventListener("change", function(){
      if(cb.checked){ selPrefs.add(p); } else { selPrefs.delete(p); }
      updatePrefCount(); refreshCityOptions(); applyFilters();
    });
    lab.appendChild(cb);
    lab.appendChild(document.createTextNode(" " + p + " (" + fmt(meta.prefs[p]||0) + ")"));
    panel.appendChild(lab);
  });
  document.getElementById("prefBtn").addEventListener("click", function(){
    panel.hidden = !panel.hidden;
  });
}
function updatePrefCount(){
  document.getElementById("prefCount").textContent = selPrefs.size ? "（" + selPrefs.size + "選択）" : "";
}
function refreshCityOptions(){
  var sel = document.getElementById("citySelect");
  var cities = new Set();
  if(selPrefs.size){
    spots.forEach(function(s){
      if(selPrefs.has(s[3]) && eraOn[s[2]]) cities.add(s[4]);
    });
  }
  var cur = sel.value;
  sel.innerHTML = '<option value="">市：すべて</option>';
  Array.from(cities).sort().forEach(function(c){
    var o = document.createElement("option"); o.value = c; o.textContent = c; sel.appendChild(o);
  });
  sel.disabled = !selPrefs.size;
  if(cur && cities.has(cur)){ sel.value = cur; selCity = cur; } else { selCity = ""; }
}
document.getElementById("citySelect").addEventListener("change", function(e){
  selCity = e.target.value; applyFilters();
});
document.getElementById("keyword").addEventListener("input", function(e){
  keyword = e.target.value.trim(); applyFilters();
});

/* ---------- filtering & markers ---------- */
function filteredSpots(){
  var kw = keyword.toLowerCase();
  return spots.filter(function(s){
    if(!eraOn[s[2]]) return false;
    if(selPrefs.size && !selPrefs.has(s[3])) return false;
    if(selCity && s[4] !== selCity) return false;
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
    m.on("click", function(){ openDetail(s); });
    markers.push(m);
  });
  cluster.addLayers(markers);
  var note = eraOn["時代不明"] ? "" : "（時代不明は非表示中）";
  document.getElementById("shownCount").textContent =
    "表示中 " + fmt(currentFiltered.length) + "件 / 全" + fmt(meta.total) + "件 " + note;
  if(!document.getElementById("listPanel").hidden){ renderList(true); }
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
  if(dark){ map.removeLayer(lightTiles); darkTiles.addTo(map); }
  else { map.removeLayer(darkTiles); lightTiles.addTo(map); }
});
})();
