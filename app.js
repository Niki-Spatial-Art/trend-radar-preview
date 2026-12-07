"use strict";
const data = window.RADAR_DATA;
const intro = document.querySelector("#intro");
const content = document.querySelector("#content");
const statusLine = document.querySelector("#status");
const refresh = document.querySelector("#refresh");
const apiAvailable = location.protocol !== "file:";
const published = document.querySelector('meta[name="radar-mode"]')?.content === "published";
const feedEndpoint = published ? "./feed.json" : "/api/feed";
refresh.hidden = published;
const headings = {
  trends: ["全球趋势", "跟踪媒体选品、消费趋势与各地新品。", "趋势"],
  interiors: ["家居风格", "看各地住宅、室内设计、软装和空间布置。", "家居"],
  lifestyle: ["生活方式", "观察人们怎么用、怎么买，以及新习惯如何形成。", "生活方式"],
  market: ["市场反馈", "查看交易指标、统计周期和选品验证入口。", "市场"],
  sources: ["订阅源与选型", "查看自动采集的来源、运行状态和 GitHub 项目。", ""]
};
const regions = ["全部市场","中国","韩国","日本","北美","欧洲","东南亚","拉美","大洋洲","全球"];
let state = { articles: [], feeds: [], updated: null, running: false };
let tab = "";
let pollTimer;
const dailyTargets = {"趋势":9,"家居":6,"生活方式":6,"市场":6};
const beijingDate = (date = new Date()) => new Intl.DateTimeFormat("sv-SE", {timeZone:"Asia/Shanghai"}).format(date);
const text = (value) => String(value ?? "").replace(/[&<>"']/g, char => ({
  "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"
})[char]);
function url(value) {
  try { const parsed = new URL(value); return /^https?:$/.test(parsed.protocol) ? text(parsed.href) : "#"; }
  catch { return "#"; }
}
function link(u, label, css = "") {
  return '<a class="' + css + '" href="' + url(u) + '" target="_blank" rel="noopener noreferrer">' + text(label) + '</a>';
}
function hasChineseTitle(story) {
  return story.translation !== "pending";
}
function chineseSummary(story) {
  if (!story.originalSummary || story.lang === "zh") return story.summary;
  const translated = story.summary && story.summary !== story.originalSummary && /[\u3400-\u9fff]/.test(story.summary);
  return translated ? story.summary : "中文摘要待更新";
}
function originalButton(id) {
  return '<button class="original" type="button" data-id="' + text(id) + '">对照原文</button>';
}
function card(story, repeatedImages) {
  const isLive = Boolean(story.originalTitle);
  let picture = "";
  if (isLive && story.image?.startsWith("https://") && !repeatedImages.has(story.image)) {
    picture = '<div class="card-photo"><img src="' + url(story.image) + '" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer"></div>';
  } else if (!isLive && story.image) {
    picture = '<div class="card-photo"><img src="' + text(story.image) + '" alt="" loading="lazy"><span class="card-photo-label">示意图</span></div>';
  }
  const summary = chineseSummary(story);
  return '<article class="card" data-story="' + text(story.id) + '">' + picture +
    '<div class="card-body"><div class="meta"><span class="tag">' + text(story.category) + '</span><span>' + text(story.region) + '</span><span>' + text(story.date || "来源未标日期") + '</span></div>' +
    '<h3>' + link(story.url, story.title) + '</h3>' +
    (summary ? '<p>' + text(summary) + '</p>' : '') +
    '<div class="card-foot"><span class="meta">' + text(story.source) + ' · ' + text(story.type) + '</span>' +
    (isLive && story.lang !== "zh" ? originalButton(story.id) : link(story.url, "阅读原文 ↗", "text-link")) +
    '</div></div></article>';
}
function marketTable(rows) {
  if (!rows.length) return '<div class="empty">当前市场没有匹配的交易案例。</div>';
  return '<div class="table-wrap" tabindex="0" aria-label="市场反馈表"><table><thead><tr><th scope="col">商品、品类或报道</th><th scope="col">市场</th><th scope="col">可见数据</th><th scope="col">数据口径</th><th scope="col">继续核查</th></tr></thead><tbody>' +
    rows.map(row => '<tr><td><strong>' + text(row.title) + '</strong><small>' + text(row.category) + '</small></td><td>' + text(row.region) + '</td>' +
      '<td><span class="metric">' + text(row.metric) + '</span><small>' + text(row.period) + '</small></td><td><span class="tag market">' + text(row.type) + '</span><small>' + text(row.detail) + '</small></td><td>' + text(row.action) + '<br>' + link(row.url, row.source + " ↗", "text-link") +
      (row.originalId ? '<br>' + originalButton(row.originalId) : '') + '</td></tr>').join("") +
    '</tbody></table></div>';
}
const salesKey = "trend-radar.sales.v1";
function salesRecords() {
  try { return JSON.parse(localStorage.getItem(salesKey) || "[]"); }
  catch { return []; }
}
function renderSales() {
  const target = document.querySelector("#sales-log");
  if (!target) return;
  const records = salesRecords();
  if (!records.length) {
    target.innerHTML = '<div class="empty">从一件有潮流线索的商品开始，记录它的销量和观察周期。</div>';
    return;
  }
  target.innerHTML = '<div class="table-wrap" tabindex="0" aria-label="同款销量记录"><table><thead><tr><th scope="col">商品与市场</th><th scope="col">展示累计已售</th><th scope="col">区间变化</th><th scope="col">核查</th></tr></thead><tbody>' +
    records.map(row => {
      const difference = row.endCount - row.startCount;
      const format = (number) => number.toLocaleString("zh-CN");
      return '<tr><td><strong>' + text(row.name) + '</strong><small>' + text(row.region) + '</small></td>' +
        '<td>' + text(row.startDate) + ' · ' + format(row.startCount) + '<br>' + text(row.endDate) + ' · ' + format(row.endCount) + '</td>' +
        '<td>' + (difference < 0 ? '展示累计数下降 · 核对口径' : '<strong class="metric">+' + format(difference) + '</strong> 件') + '</td>' +
        '<td>' + link(row.product, "商品页 ↗", "text-link") + (row.trend ? '　' + link(row.trend, "潮流出处 ↗", "text-link") : '') +
        '<br><button type="button" class="quiet" data-remove-sale="' + text(row.id) + '">删除记录</button></td></tr>';
    }).join("") + '</tbody></table></div>';
}
function showSalesForm() {
  const dialog = document.createElement("dialog");
  dialog.className = "article-dialog sales-dialog";
  dialog.innerHTML = '<form class="sales-form"><h2>记录同款销量</h2>' +
    '<p>使用同一商品链接、同一累计已售口径。</p><div class="sales-grid">' +
    '<label>商品名<input name="name" required maxlength="120"></label>' +
    '<label>市场<select name="region">' + regions.slice(1).map(name => '<option>' + text(name) + '</option>').join("") + '</select></label>' +
    '<label class="wide">商品页链接<input name="product" type="url" required></label>' +
    '<label class="wide">潮流出处链接（可选）<input name="trend" type="url"></label>' +
    '<label>首次观察日期<input name="startDate" type="date" required></label>' +
    '<label>首次累计已售<input name="startCount" type="number" min="0" max="999999999999" step="1" required></label>' +
    '<label>再次观察日期<input name="endDate" type="date" required></label>' +
    '<label>再次累计已售<input name="endCount" type="number" min="0" max="999999999999" step="1" required></label>' +
    '</div><p class="sales-error" role="alert"></p><div class="form-actions"><button type="button">取消</button><button type="submit">保存记录</button></div></form>';
  const form = dialog.querySelector("form");
  form.querySelector('button[type="button"]').addEventListener("click", () => dialog.close());
  form.addEventListener("submit", event => {
    event.preventDefault();
    const record = Object.fromEntries(new FormData(form));
    const error = form.querySelector(".sales-error");
    record.name = record.name.trim();
    if (!record.name || url(record.product) === "#" || (record.trend && url(record.trend) === "#")) {
      error.textContent = "请填入商品名和以 http 或 https 开头的链接。";
      return;
    }
    if (record.startDate >= record.endDate) {
      error.textContent = "再次观察日期应晚于首次观察日期。";
      return;
    }
    record.startCount = Number(record.startCount);
    record.endCount = Number(record.endCount);
    record.id = crypto.randomUUID();
    try {
      localStorage.setItem(salesKey, JSON.stringify([record, ...salesRecords()]));
    } catch {
      error.textContent = "当前浏览器存储不可用。请检查浏览器设置。";
      return;
    }
    dialog.close();
    renderSales();
  });
  dialog.addEventListener("close", () => dialog.remove(), {once:true});
  document.body.append(dialog);
  dialog.showModal();
}
function section(title, sub, inner, more = "") {
  return '<section class="section"><div class="section-head"><div><h2>' + text(title) + '</h2><p>' + text(sub) + '</p></div>' + more + '</div>' + inner + '</section>';
}
function cards(items) {
  if (!items.length) return '<div class="empty">没有找到匹配的情报。</div>';
  const images = new Set();
  const repeatedImages = new Set();
  for (const item of items) {
    if (!item.originalTitle || !item.image) continue;
    if (images.has(item.image)) repeatedImages.add(item.image);
    images.add(item.image);
  }
  return '<div class="cards">' + items.map(item => card(item, repeatedImages)).join("") + '</div>';
}
function links(items) {
  return '<div class="cards">' + items.map(([name, desc, href, badge]) =>
    '<article class="card"><div class="card-body"><h3>' + link(href, name + " ↗") + '</h3><p>' + text(desc) +
    '</p>' + (badge ? '<span class="tag">' + text(badge) + '</span>' : '') + '</div></article>').join("") + '</div>';
}
function combined(category) {
  const seen = new Set();
  return [...state.articles, ...data.stories].filter(item => {
    if (category && item.category !== category) return false;
    if (!hasChineseTitle(item)) return false;
    const key = item.url + "|" + item.title;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}
function diverse(items) {
  const first = [];
  const rest = [];
  const perSource = new Map();
  const perRegion = new Map();
  for (const item of items) {
    const source = item.sourceId || item.source;
    const sourceCount = perSource.get(source) || 0;
    const regionCount = perRegion.get(item.region) || 0;
    if (sourceCount >= 2 || regionCount >= 3) {
      rest.push(item);
      continue;
    }
    first.push(item);
    perSource.set(source, sourceCount + 1);
    perRegion.set(item.region, regionCount + 1);
  }
  return [...first, ...rest];
}
function dailySections(items, category, filtered) {
  if (filtered) return cards(items);
  const today = beijingDate();
  const fresh = diverse(items.filter(item => item.originalTitle && item.date === today));
  const previous = items.filter(item => !fresh.includes(item));
  const target = dailyTargets[category];
  const recentLimit = beijingDate(new Date(Date.now() - 3 * 86400000));
  const supplement = diverse(previous.filter(item => item.originalTitle && item.date >= recentLimit && item.date < today))
    .slice(0, Math.max(target - fresh.length, 0));
  const archive = previous.filter(item => !supplement.includes(item));
  const datesLabel = fresh.length + " 条 · 北京时间 · 每日目标 " + target + " 条";
  return section("今日发布", datesLabel, fresh.length ? cards(fresh) : '<div class="empty">今天的来源文章正在汇集。</div>') +
    (supplement.length ? section("近三日补充", "这些报道按原发布日期展示。", cards(supplement)) : "") +
    (archive.length ? '<details class="archive"><summary>较早内容 · ' + archive.length + ' 条</summary>' +
      '<div class="archive-content"></div></details>' : "");
}
function evidenceRows() {
  return [...data.evidence].sort((a,b) => (b.date || "").localeCompare(a.date || ""));
}
function marketBrief(items) {
  const today = beijingDate();
  const front = items.filter(item => item.date === today);
  const older = items.filter(item => item.date !== today);
  return [...diverse(front), ...diverse(older)].slice(0, dailyTargets["市场"]).map(item => ({
    title:item.title, category:item.date === today ? "今日发布" : "近期报道", region:item.region,
    metric:"市场报道", period:item.date || "来源未标日期", type:"来源报道",
    detail:chineseSummary(item), action:"查看报道", source:item.source, url:item.url,
    originalId:item.originalTitle && item.lang !== "zh" ? item.id : null
  }));
}
function homeStories() {
  const today = beijingDate();
  return ["趋势","家居","生活方式"].map(category => {
    const items = combined(category);
    return items.find(item => item.date === today) || items[0];
  }).filter(Boolean);
}
function hero() {
  const cover = state.cover;
  const article = cover && state.articles.find(item => item.id === cover.id);
  const coverTitle = article && hasChineseTitle(article) ? article.title :
    cover?.translation && cover.translation !== "pending" ? cover.title : "家居风格";
  const fallback = text(data.featured.image);
  const figure = cover?.image?.startsWith("https://") ?
    '<img src="' + url(cover.image) + '" data-fallback="' + fallback + '" alt="" fetchpriority="high" referrerpolicy="no-referrer">' +
    link(cover.url, "封面 · " + coverTitle + " · " + cover.source + " ↗", "hero-caption") :
    '<img src="' + fallback + '" alt="客厅场景示意"><span class="hero-caption">家居风格 · 场景示意</span>';
  return '<div class="hero"><div class="hero-copy"><p class="kicker">全球消费情报</p>' +
    '<h1><em>灵感奇妙屋</em></h1><p>看全球流行，找装修灵感，查商品销量。</p>' +
    '<a class="hero-link" href="#market">查看市场反馈 <span aria-hidden="true">↗</span></a></div>' +
    '<div class="hero-image">' + figure + '</div></div>' +
    '<div class="strip"><div><strong>发现趋势</strong><span>全球新品与地区潮流</span></div>' +
    '<div><strong>搜集案例</strong><span>家居风格与生活方式</span></div>' +
    '<div><strong>检查需求</strong><span>成交、估算和平台排名</span></div></div>';
}
function filterLoop() {
  const query = document.querySelector("#search");
  const region = document.querySelector("#region");
  const result = document.querySelector("#results");
  if (!query || !region || !result) return;
  const keyword = query.value.trim().toLocaleLowerCase();
  const match = (row) => (region.value === "全部市场" || row.region === region.value) &&
    (!keyword || [row.title,row.summary,row.originalTitle,row.source,row.category,row.detail].some(value => String(value || "").toLocaleLowerCase().includes(keyword)));
  const list = combined(headings[tab][2]).filter(match);
  const filtered = Boolean(keyword || region.value !== "全部市场");
  const ebay = new URL("https://www.ebay.com/sch/i.html");
  if (keyword) ebay.search = new URLSearchParams({_nkw:query.value.trim(),LH_Sold:"1",LH_Complete:"1"});
  result.innerHTML = tab === "market" ?
    dailySections(list, "市场", filtered) +
    section("核实的市场数据","购买记录、订单、众筹和估算均附统计周期与来源。",marketTable(evidenceRows().filter(match))) +
    section("继续查销量","选择和拟销售市场一致的平台。",links(data.tools), keyword ? link(ebay.href, "查 eBay 已售商品 ↗", "text-link") : "") :
    dailySections(list, headings[tab][2], filtered);
  const archiveNode = result.querySelector(".archive");
  if (archiveNode) archiveNode.addEventListener("toggle", () => {
    const recent = new Set([...result.querySelectorAll(".section .card[data-story]")].map(el => el.dataset.story));
    if (archiveNode.open) archiveNode.querySelector(".archive-content").innerHTML = cards(list.filter(item => !recent.has(item.id)));
  }, {once:true});
}
function sourceContent() {
  const results = new Map(state.feeds.map(item => [item.id, item]));
  const rows = data.sources.map(source => {
    const check = results.get(source.id);
    const cached = state.articles.filter(article => article.sourceId === source.id).length;
    const fallback = cached ? "本次连接失败 · 保留 " + cached + " 条" : "本次采集失败";
    const status = check ? (check.ok ? check.count + " 条采集" : fallback) : "待采集";
    return '<tr><td>' + link(source.url, source.name + " ↗", "text-link") + '</td><td>' + text(source.region) +
      '</td><td>' + text(source.category) + '</td><td>' + text(status) + '</td></tr>';
  }).join("");
  return section("自动采集","按来源频道整理，原文链接随卡片保留。",'<div class="table-wrap"><table><thead><tr><th scope="col">来源</th><th scope="col">市场</th><th scope="col">频道</th><th scope="col">最近状态</th></tr></thead><tbody>' + rows + '</tbody></table></div>') +
    section("GitHub 选型","本版直接读取公开 RSS，下面这些项目可用于扩展来源和翻译。",links(data.github));
}
function render(preserve = false) {
  const requested = location.hash.slice(1) || "home";
  const next = Object.hasOwn(headings, requested) || requested === "home" ? requested : "home";
  const saved = preserve && next === tab ? [document.querySelector("#search")?.value,document.querySelector("#region")?.value] : [];
  tab = next;
  for (const el of document.querySelectorAll("[data-tab]")) {
    if (el.dataset.tab === tab) el.setAttribute("aria-current", "page"); else el.removeAttribute("aria-current");
  }
  if (tab === "home") {
    intro.innerHTML = hero();
    content.innerHTML = section(state.articles.length ? "最新情报" : "可查案例", state.articles.length ? "汇总各栏目近期发布的报道。" : "收录可回查原文的选品、风格与生活方式案例。", cards(homeStories()), '<a class="text-link" href="#trends">查看全球趋势 ↗</a>') +
      section("市场反馈",state.articles.length ? "随采集更新的零售和消费报道。" : "查看有公开出处的商品与品类数据。",marketTable(state.articles.length ? marketBrief(combined("市场")) : evidenceRows().slice(0,6)),'<a class="text-link" href="#market">全部反馈 ↗</a>');
  } else {
    const [title,note] = headings[tab];
    intro.innerHTML = '<div class="page-title"><h1>' + text(title) + '</h1><p>' + text(note) + '</p></div>';
    if (tab === "sources") {
      content.innerHTML = sourceContent();
    } else {
      content.innerHTML = '<section class="section"><div id="filter-area"></div><div id="results" aria-live="polite"></div></section>';
      content.querySelector("#filter-area").append(document.querySelector("#filters-template").content.cloneNode(true));
      const region = document.querySelector("#region");
      for (const name of regions) region.add(new Option(name,name));
      const query = document.querySelector("#search");
      query.value = saved[0] || "";
      region.value = saved[1] || regions[0];
      query.addEventListener("input", filterLoop);
      region.addEventListener("change", filterLoop);
      content.querySelector("form").addEventListener("submit", event => { event.preventDefault(); filterLoop(); });
      filterLoop();
      if (tab === "market") {
        content.insertAdjacentHTML("beforeend", section("同款销量记录", "填写同一平台同一链接的两次累计已售，计算这段时间展示量的变化。记录保存在当前浏览器。", '<div id="sales-log"></div>', '<button class="refresh" id="add-sales" type="button">＋ 记录销量</button>'));
        document.querySelector("#add-sales").addEventListener("click", showSalesForm);
        renderSales();
      }
    }
  }
}
function renderStatus() {
  if (!apiAvailable) statusLine.textContent = "启动本地服务后可更新";
  else if (state.running) statusLine.textContent = "正在采集和翻译 · " + state.articles.length + " 条可读";
  else if (state.updated) {
    const when = new Date(state.updated).toLocaleString("zh-CN", { timeZone: "Asia/Shanghai", hour12: false, month:"2-digit",day:"2-digit",hour:"2-digit",minute:"2-digit" });
    const ok = state.feeds.filter(feed => feed.ok).length;
    const chinese = state.articles.filter(hasChineseTitle).length;
    const late = published && Date.now() - Date.parse(state.updated) > 9 * 3600000;
    statusLine.textContent = (late ? "最近成功更新：" : "") + "北京时间 " + when + " · " + ok + "/" + state.feeds.length + " 个来源 · " + chinese + " 条中文情报" + (chinese < state.articles.length ? " · " + (state.articles.length - chinese) + " 条待译" : "") + (late ? " · 更新延迟" : "");
  } else statusLine.textContent = "准备采集 · 可先浏览案例";
  refresh.disabled = state.running || !apiAvailable || published;
}
async function readStatus() {
  clearTimeout(pollTimer);
  if (!apiAvailable) { renderStatus(); return; }
  try {
    const response = await fetch(feedEndpoint, {cache:"no-store"});
    if (!response.ok) throw new Error("read");
    const next = await response.json();
    const changed = next.updated !== state.updated || next.articles.length !== state.articles.length;
    state = next;
    renderStatus();
    if (changed) render(true);
    pollTimer = setTimeout(readStatus, published ? 300000 : state.running ? 2200 : 45000);
  } catch {
    refresh.disabled = published;
    statusLine.textContent = "更新暂不可用 · 可浏览已收录案例";
    pollTimer = setTimeout(readStatus, 20000);
  }
}
refresh.addEventListener("click", async () => {
  if (state.running || published) return;
  state.running = true;
  renderStatus();
  try { await fetch("/api/refresh", {method:"POST"}); } finally { await readStatus(); }
});
document.addEventListener("click", event => {
  const removeSale = event.target.closest("[data-remove-sale]");
  if (removeSale) {
    localStorage.setItem(salesKey, JSON.stringify(salesRecords().filter(record => record.id !== removeSale.dataset.removeSale)));
    renderSales();
    return;
  }
  const button = event.target.closest(".original");
  if (!button) return;
  const item = state.articles.find(row => row.id === button.dataset.id);
  if (!item) return;
  const dialog = document.createElement("dialog");
  dialog.className = "article-dialog";
  dialog.innerHTML = '<form method="dialog"><button autofocus type="submit" aria-label="关闭">×</button></form>' +
    '<p class="meta">' + text(item.source) + ' · ' + text(item.date) + '</p><h2>' + text(item.title) + '</h2>' +
    '<p>' + text(chineseSummary(item)) + '</p><hr><h3>' + text(item.originalTitle) + '</h3><p>' + text(item.originalSummary) + '</p>' +
    link(item.url, "打开来源原文 ↗", "text-link");
  dialog.addEventListener("close", () => dialog.remove(), {once:true});
  document.body.append(dialog);
  dialog.showModal();
});
window.addEventListener("hashchange", () => { render(); window.scrollTo({top:0,behavior:"instant"}); });
document.addEventListener("load", event => {
  const picture = event.target;
  if (picture instanceof HTMLImageElement && picture.naturalWidth < picture.naturalHeight * 1.15) {
    picture.closest(".card-photo")?.classList.add("show-full-photo");
  }
}, true);
document.addEventListener("error", event => {
  const picture = event.target;
  if (!(picture instanceof HTMLImageElement)) return;
  if (picture.dataset.fallback) {
    picture.src = picture.dataset.fallback;
    delete picture.dataset.fallback;
    const caption = picture.parentElement.querySelector(".hero-caption");
    caption?.removeAttribute("href");
    if (caption) caption.textContent = "家居风格 · 场景示意";
  } else picture.closest(".card-photo")?.remove();
}, true);
render();
renderStatus();
readStatus();
