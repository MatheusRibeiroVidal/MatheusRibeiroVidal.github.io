// Interactive CV page (/cv). The content comes from zola/data/cv.json, which the
// template embeds as #cv-data; d3 is loaded from the CDN by the template.
(function () {
const CV = JSON.parse(document.getElementById("cv-data").textContent);
const {levels: LEVELS, cefr: CEFR, experience: EXPERIENCE, education: EDUCATION, side: SIDE, evidence: EVIDENCE, tree: TREE} = CV;

// ================= skill graph =================
const skillsFlat = [];
function buildNode(cat){
  const kids = [];
  cat.branches.forEach(b => {
    const leaves = b.skills.map(({name:n, ev, d, rating:r}) => { const s = {name:n, ev, d, cat, branch:b.name, rating:r ?? null, kind:"skill"}; skillsFlat.push(s); return s; });
    if (b.name) kids.push({name:b.name, cat, kind:"sub", children:leaves}); else kids.push(...leaves);
  });
  if (cat.soon) kids.push({name:"projects coming soon", cat, kind:"soon"});
  return {name:cat.name, cat, kind:"top", children:kids};
}
const data = {name:"Matheus", kind:"root", children: TREE.map(buildNode)};
// colours live on .cv-page (see sass/parts/_cv.scss)
const cvPage = document.querySelector(".cv-page");
const css = v => getComputedStyle(cvPage).getPropertyValue(v).trim();

const R = 330;
const root = d3.hierarchy(data);
const cluster = d3.cluster().size([2*Math.PI, R]).separation((a,b) => (a.parent===b.parent?1:1.8));
cluster(root);
root.each(d => { if (d.data.kind==="top") d.y = R*0.3; if (d.data.kind==="sub") d.y = R*0.58; });
const proj = (x,y) => [y*Math.cos(x-Math.PI/2), y*Math.sin(x-Math.PI/2)];
const isLang = s => s.cat.id==="lang";
// What each CEFR level means (summarised from the Common European Framework's global scale).
const CEFR_DESC = CV.cefr_desc;
const desc = s => isLang(s) ? (s.rating ? CEFR_DESC[s.rating] : null) : s.d;
const steps = s => isLang(s) ? 6 : 5;
const lvl = s => s.rating ? (isLang(s) ? CEFR : LEVELS)[s.rating] : null;
const size = s => s.rating ? 3 + 8*s.rating/steps(s) : 4.5;

const svg = d3.select("#graph");
const gL = svg.append("g"), gN = svg.append("g");
const linkPath = d3.linkRadial().angle(d=>d.x).radius(d=>d.y);
const links = gL.selectAll("path").data(root.links()).join("path").attr("class","link").attr("d", linkPath);
const nodes = gN.selectAll("g").data(root.descendants()).join("g")
  .attr("class", d => "node " + (d.data.kind==="root"?"root":d.data.kind));
nodes.append("circle");
nodes.filter(d=>d.data.kind==="root").append("text").attr("text-anchor","middle").attr("dy","0.35em").text("Matheus");
nodes.filter(d=>d.data.kind==="top" || d.data.kind==="sub").append("text").attr("class","halo").text(d=>d.data.name);
// graph labels drop the spelled-out part, e.g. "LES (Large-eddy simulation)" shows as "LES"
nodes.filter(d=>d.data.kind==="skill" || d.data.kind==="soon").append("text").attr("dy","0.32em")
  .text(d=>d.data.name.replace(/ \(.*\)$/, ""));

// Put one node (dot and label) at angle x, radius y.
function placeNode(el, d, x, y){
  el.setAttribute("transform", `translate(${proj(x,y)})`);
  const k = d.data.kind, t = el.querySelector("text");
  if (k==="skill" || k==="soon"){
    const right = x < Math.PI, off = k==="soon" ? 10 : size(d.data)+6;
    t.setAttribute("transform", `rotate(${x*180/Math.PI - 90})${right ? "" : " rotate(180)"}`);
    t.setAttribute("text-anchor", right ? "start" : "end");
    t.setAttribute("x", (right ? 1 : -1) * off);
  } else if (k==="top" || k==="sub"){
    // category and branch labels sit just outside their dot, pointing away from the centre
    const off = k==="top" ? 16 : 11, ux = Math.sin(x), uy = -Math.cos(x);
    t.setAttribute("x", ux*off); t.setAttribute("y", uy*off);
    t.setAttribute("dy", uy > 0.5 ? "0.9em" : uy < -0.5 ? "0" : "0.35em");
    t.setAttribute("text-anchor", ux > 0.35 ? "start" : ux < -0.35 ? "end" : "middle");
  }
}
function redraw(){
  nodes.select("circle")
    .attr("r", d => ({root:36, top:10, sub:6, soon:4})[d.data.kind] ?? size(d.data))
    .attr("fill", d => d.data.cat ? css(d.data.cat.c) : null);
  nodes.each(function(d){ placeNode(this, d, d.x, d.y); });
  d3.selectAll("[data-c]").each(function(){ this.style.background = css(this.dataset.c); });
  drawRanked();
}

const tip = document.getElementById("tip"), stage = document.getElementById("stage");
nodes.filter(d=>d.data.kind==="skill")
  .on("mousemove", (e,d) => {
    const s = d.data;
    tip.textContent = `${s.name} · ${lvl(s)}` + (s.ev.length ? ` · ${s.ev.length} project${s.ev.length>1?"s":""}` : "");
    const r = stage.getBoundingClientRect();
    tip.style.left = (e.clientX - r.left + 12) + "px"; tip.style.top = (e.clientY - r.top + 12) + "px"; tip.style.opacity = 1;
  })
  .on("mouseleave", () => tip.style.opacity = 0)
  .on("click", (e,d) => selectSkill(d.data));

const panel = document.getElementById("panel");
let current = null;
function clearHot(){ nodes.classed("hot",false).classed("dim",false); links.classed("hot",false).classed("dim",false); d3.selectAll(".row").classed("hot",false); }
function idle(){
  clearHot(); current = null;
  panel.innerHTML = `<h2>Pick a skill</h2><p class="hint">Click any dot in the graph or a row in the ranked view to see where I used it.</p>`;
}
function pips(s){
  return `<span class="pips" style="--pip:${css(s.cat.c)}">${d3.range(1, steps(s)+1).map(i=>`<b class="${s.rating>=i?"on":""}"></b>`).join("")}</span>`;
}
// Side-panel lists: on wide screens the panel may not be taller than the graph,
// so long lists are split into pages that fit.
function renderPaged(head, items, bind){
  const limit = matchMedia("(min-width:861px)").matches ? document.getElementById("stage").offsetHeight : Infinity;
  let size = items.length, page = 0;
  const draw = () => {
    const pages = Math.max(1, Math.ceil(items.length/size));
    page = Math.min(page, pages-1);
    panel.innerHTML = head + (items.length ? `<ul>${items.slice(page*size, (page+1)*size).join("")}</ul>` : "")
      + (pages > 1 ? `<div class="pager"><button data-d="-1" ${page===0?"disabled":""}>‹ Prev</button><span>${page+1} / ${pages}</span><button data-d="1" ${page===pages-1?"disabled":""}>Next ›</button></div>` : "");
    panel.querySelectorAll(".pager button").forEach(b => b.onclick = () => { page += +b.dataset.d; draw(); });
    bind();
  };
  draw();
  while (panel.offsetHeight > limit && size > 1){ size--; page = 0; draw(); }
}
function selectSkill(s){
  clearHot(); current = s;
  const path = new Set(root.leaves().find(n=>n.data===s).ancestors().map(n=>n.data));
  nodes.classed("hot", n => n.data===s).classed("dim", n => !path.has(n.data));
  links.classed("hot", l => path.has(l.target.data)).classed("dim", l => !path.has(l.target.data));
  d3.selectAll(".row").classed("hot", r => r===s);
  const crumbs = [s.cat.name, s.branch].filter(Boolean).join(" › ");
  renderPaged(`<div class="cat" style="color:${css(s.cat.c)}">${crumbs}</div><h2>${s.name}</h2>`
    + `<div class="level">${pips(s)} ${lvl(s)}</div>`
    + (desc(s) ? `<p>${desc(s)}</p>` : ""),
    s.ev.map(evItem), () => {
      panel.querySelectorAll("button.ev").forEach(b => b.onclick = () => selectEvidence(b.dataset.k));
      panel.querySelectorAll("a.jump").forEach(a => a.onclick = ev => { ev.preventDefault(); flashEntry(a.dataset.to); });
    });
}
function evItem(k){
  const e = EVIDENCE[k];
  return `<li><span class="yr">${[e.yr, e.sub].filter(Boolean).join(" · ")}</span><button class="ev" data-k="${k}">${e.t}</button><br>`
    + (e.cv ? `<a href="#${e.cv}" class="jump" data-to="${e.cv}">In my CV ↑</a>` : "")
    + (e.url ? `<a href="${e.url}" target="_blank" rel="noopener">Project page →</a>` : "") + `</li>`;
}
function selectEvidence(k){
  clearHot(); current = null;
  const e = EVIDENCE[k];
  const keys = [k, ...(e.parts || [])];   // a degree also covers the projects done during it
  const used = n => n.data.kind==="skill" && n.data.ev.some(x => keys.includes(x));
  const keep = new Set(); root.leaves().filter(used).forEach(n => n.ancestors().forEach(a => keep.add(a)));
  nodes.classed("hot", used).classed("dim", n => !keep.has(n));
  links.classed("hot", l => keep.has(l.target)).classed("dim", l => !keep.has(l.target));
  d3.selectAll(".row").classed("hot", r => r.ev.some(x => keys.includes(x)));
  const skills = root.leaves().filter(used).map(n => n.data.name);
  panel.innerHTML = `<div class="cat" style="color:var(--text-1)">${[e.yr, e.sub].filter(Boolean).join(" · ")}</div><h2>${e.t}</h2>`
    + (e.d ? `<p>${e.d}</p>` : "")
    + `<p class="hint">${skills.length} skills: ${skills.join(", ")}</p>`
    + (e.cv ? `<a href="#${e.cv}" class="jump" data-to="${e.cv}">In my CV ↑</a>` : "")
    + (e.url ? `<a href="${e.url}" target="_blank" rel="noopener">Project page →</a>` : "");
  panel.querySelectorAll("a.jump").forEach(a => a.onclick = ev => { ev.preventDefault(); flashEntry(a.dataset.to); });
}
svg.on("click", e => { if (e.target.tagName === "svg") idle(); });
// clicking a category or branch dot highlights everything under it
nodes.filter(d=>d.data.kind==="top" || d.data.kind==="sub").style("cursor","pointer")
  .on("click", (e,d) => selectGroupNode(d));
function selectGroupNode(d){
  clearHot(); current = null;
  const keep = new Set([...d.descendants(), ...d.ancestors()]);
  nodes.classed("hot", n => n===d || (n.data.kind==="skill" && keep.has(n))).classed("dim", n => !keep.has(n));
  links.classed("hot", l => keep.has(l.target)).classed("dim", l => !keep.has(l.target));
  const skills = d.leaves().filter(n => n.data.kind==="skill").map(n => n.data)
    .sort((a,b) => b.rating-a.rating || a.name.localeCompare(b.name));
  d3.selectAll(".row").classed("hot", r => skills.includes(r));
  const crumbs = d.data.kind==="sub" ? d.data.cat.name : "Category";
  renderPaged(`<div class="cat" style="color:${css(d.data.cat.c)}">${crumbs}</div><h2>${d.data.name}</h2><p class="hint">${skills.length} skills</p>`,
    skills.map((s,i) => `<li><button class="ev" data-i="${i}">${s.name}</button><span class="yr">${lvl(s)}</span></li>`),
    () => panel.querySelectorAll("button.ev").forEach(b => b.onclick = () => selectSkill(skills[+b.dataset.i])));
}
// clicking the centre bubble clears any selection and shows the whole tree again
nodes.filter(d=>d.data.kind==="root").style("cursor","pointer").on("click", () => idle());

function drawRanked(){
  const box = d3.select("#ranked").html("");
  ["mech","code","game","lang"].map(id => TREE.find(c => c.id===id)).filter(c => !c.soon).forEach(c => {
    const list = skillsFlat.filter(s => s.cat===c)
      .sort((a,b) => (b.rating||0)-(a.rating||0) || b.ev.length-a.ev.length || a.name.localeCompare(b.name));
    box.append("h3").text(c.name);
    box.selectAll(null).data(list).join("div").attr("class","row")
      .html(s => `<span class="lbl">${s.name}</span><span>${isLang(s) ? `<span class="slots">${CEFR.slice(1).map((x,i)=>`<b title="${x}" style="${s.rating>i?`background:${css(c.c)}`:""}"></b>`).join("")}</span>` : `<span class="bar" style="width:${20*s.rating}%;background:${css(c.c)}"></span>`}</span><span class="n">${lvl(s)}</span>`)
      .on("click", (e,s) => selectSkill(s))
      .classed("hot", s => s===current);
  });
}
const vG = document.getElementById("vGraph"), vR = document.getElementById("vRank");
vG.onclick = () => { vG.setAttribute("aria-pressed","true"); vR.setAttribute("aria-pressed","false"); svg.style("display",null); d3.select("#ranked").style("display","none"); };
vR.onclick = () => { vR.setAttribute("aria-pressed","true"); vG.setAttribute("aria-pressed","false"); svg.style("display","none"); d3.select("#ranked").style("display","block"); };

// ================= timeline =================
const MAX_TAGS = 7;
function skillsFor(ev){
  // languages link to projects in the graph, but would repeat on every entry as tags
  return skillsFlat.filter(s => !isLang(s) && s.ev.some(k => ev.includes(k)))
    .sort((a,b) => b.rating-a.rating || a.name.localeCompare(b.name));
}
function renderEntries(list, el, prefix){
  const box = d3.select(el);
  list.forEach(x => {
    const tags = skillsFor(x.ev);
    const div = box.append("article").attr("class","entry" + (x.now?" now":"")).attr("id", `${prefix}-${x.id}`);
    div.html(`
      <div class="entry-top">
        <div><h3>${x.title}${x.badge?`<span class="badge">${x.badge}</span>`:""}</h3><div class="org">${x.org}</div></div>
        <div><div class="when">${x.when}</div><div class="where">${x.where}</div></div>
      </div>
      <ul>${x.bullets.map(b=>`<li>${b}</li>`).join("")}</ul>
      ${x.more ? `<details><summary>More detail</summary><ul>${x.more.map(b=>`<li>${b}</li>`).join("")}</ul></details>` : ""}
      ${x.url || x.projects ? `<div class="links">${x.url?`<a href="${x.url}" target="_blank" rel="noopener">${x.urlText||"Project page"} →</a>`:""}${(x.projects||[]).map(([k,t])=>`<a href="${EVIDENCE[k].url}" target="_blank" rel="noopener">${t} →</a>`).join("")}</div>` : ""}
      <div class="tags"><span class="lbl">Skills</span><span class="list" style="display:contents"></span></div>`);
    const tagBox = div.select(".tags .list");
    const draw = all => {
      tagBox.html("");
      tagBox.selectAll(null).data(all ? tags : tags.slice(0, MAX_TAGS)).join("button").attr("class","tag")
        .html(s => `<i data-c="${s.cat.c}"></i>${s.name}`)
        .on("click", (e,s) => { document.getElementById("skills").scrollIntoView(); selectSkill(s); });
      if (tags.length > MAX_TAGS) tagBox.append("button").attr("class","tag more")
        .text(all ? "show fewer" : `+${tags.length-MAX_TAGS} more`).on("click", () => draw(!all));
      redrawDots();
    };
    draw(false);
    // the whole entry can also light up its part of the graph
    div.select(".tags").append("button").attr("class","tag more").text("show in graph ↓")
      .on("click", () => { document.getElementById("skills").scrollIntoView(); x.ev.length===1 ? selectEvidence(x.ev[0]) : selectGroup(x); });
  });
}
function redrawDots(){ d3.selectAll(".tag i[data-c]").each(function(){ this.style.background = css(this.dataset.c); }); }
function selectGroup(x){
  clearHot(); current = null;
  const used = n => n.data.kind==="skill" && n.data.ev.some(k => x.ev.includes(k));
  const keep = new Set(); root.leaves().filter(used).forEach(n => n.ancestors().forEach(a => keep.add(a)));
  nodes.classed("hot", used).classed("dim", n => !keep.has(n));
  links.classed("hot", l => keep.has(l.target)).classed("dim", l => !keep.has(l.target));
  d3.selectAll(".row").classed("hot", r => r.ev.some(k => x.ev.includes(k)));
  panel.innerHTML = `<div class="cat" style="color:var(--text-1)">${x.when}</div><h2>${x.title}</h2><p class="hint">${x.org}</p><ul>${x.ev.map(evItem).join("")}</ul>`;
  panel.querySelectorAll("button.ev").forEach(b => b.onclick = () => selectEvidence(b.dataset.k));
  panel.querySelectorAll("a.jump").forEach(a => a.onclick = ev => { ev.preventDefault(); flashEntry(a.dataset.to); });
}
function flashEntry(id){
  const el = document.getElementById(id); if (!el) return;
  el.scrollIntoView({block:"center"});
  el.classList.remove("flash"); void el.offsetWidth; el.classList.add("flash");
  setTimeout(() => el.classList.remove("flash"), 1800);
}
renderEntries(EXPERIENCE, "#expList", "exp");
renderEntries(EDUCATION, "#eduList", "edu");
renderEntries(SIDE, "#sideList", "side");

// ================= section nav highlight =================
const tocLinks = [...document.querySelectorAll("#toc a")];
const io = new IntersectionObserver(es => es.forEach(e => {
  if (!e.isIntersecting) return;
  tocLinks.forEach(a => a.classList.toggle("on", a.getAttribute("href") === "#"+e.target.id));
  // on phones the nav scrolls sideways: keep the current section's link in view
  const on = tocLinks.find(a => a.classList.contains("on")), toc = document.getElementById("toc");
  if (on && toc.scrollWidth > toc.clientWidth) toc.scrollTo({left: on.offsetLeft - toc.offsetLeft - 16, behavior: "smooth"});
}), {rootMargin:"-40% 0px -55% 0px"});
document.querySelectorAll(".cv-page section").forEach(s => io.observe(s));

// ================= sticky offsets =================
// The site header's height changes with the screen width and the phone's text size,
// so measure it and let the section nav and side panel stick just below it.
const siteHeader = document.querySelector(".site-header");
if (siteHeader) new ResizeObserver(() => cvPage.style.setProperty("--site-nav-h", siteHeader.offsetHeight + "px")).observe(siteHeader);

// ================= theme =================
// The site's toggle swaps the light/dark class on <html>; the graph's colours are
// read from CSS variables, so repaint when that class changes.
new MutationObserver(() => { redraw(); redrawDots(); if (current) selectSkill(current); })
  .observe(document.documentElement, {attributes: true, attributeFilter: ["class"]});

redraw(); idle();
// On phones the radial labels are too small to read: start in the ranked view.
if (matchMedia("(max-width:640px)").matches) vR.onclick();
})();
