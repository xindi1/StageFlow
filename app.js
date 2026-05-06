const KEY = "stageflow_v1_mobile_data";

const defaultTemplates = [
  {
    id:"summer-camp-week",
    name:"Summer Camp Week",
    description:"Weekly recurring checklist for camp prep and execution.",
    cycle:"This Week",
    tasks:[
      ["Build bins for next week's camp","Team"],
      ["Confirm staff coverage","Morgan"],
      ["Send parent communication","Katz"],
      ["Check supplies and replacements","EG"],
      ["Review Wednesday prep list","Team"]
    ]
  },
  {
    id:"production-prep",
    name:"Production Prep",
    description:"Recurring production readiness checklist.",
    cycle:"This Month",
    tasks:[
      ["Confirm production schedule","Morgan"],
      ["Update rehearsal checklist","Team"],
      ["Review communication needs","Katz"],
      ["Confirm logistics and materials","EG"]
    ]
  },
  {
    id:"satellite-meeting",
    name:"Satellite Meeting",
    description:"Reminder-driven prep for satellite meetings and follow-ups.",
    cycle:"This Week",
    tasks:[
      ["Call satellite coordinators","Katz"],
      ["Confirm meeting agenda","Morgan"],
      ["Update shared calendar","Team"],
      ["Send follow-up notes","Katz"]
    ]
  }
];

const people = ["Katz","Morgan","EG","Team"];

let state = load();

function load(){
  try{
    const raw = localStorage.getItem(KEY);
    if(raw) return JSON.parse(raw);
  }catch(e){}
  return { tasks: [], templates: defaultTemplates };
}
function persist(){ localStorage.setItem(KEY, JSON.stringify(state)); }
function uid(){ return Date.now().toString(36) + Math.random().toString(36).slice(2,7); }
function todayISO(){ return new Date().toISOString().slice(0,10); }
function esc(s=""){ return String(s).replace(/[&<>"']/g, m => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[m])); }

document.addEventListener("DOMContentLoaded", () => {
  bindTabs();
  bindEvents();
  renderAll();
  registerSW();
  setupInstall();
});

function bindTabs(){
  document.querySelectorAll(".tab").forEach(btn => {
    btn.addEventListener("click", () => {
      document.querySelectorAll(".tab").forEach(b=>b.classList.remove("active"));
      document.querySelectorAll(".panel").forEach(p=>p.classList.remove("active"));
      btn.classList.add("active");
      document.getElementById(btn.dataset.tab).classList.add("active");
    });
  });
  document.querySelectorAll(".view-btn").forEach(btn => {
    btn.addEventListener("click", () => {
      document.querySelectorAll(".view-btn").forEach(b=>b.classList.remove("active"));
      btn.classList.add("active");
      renderView(btn.dataset.view);
    });
  });
}

function bindEvents(){
  document.getElementById("addTaskBtn").addEventListener("click", addTask);
  document.getElementById("quickSeedBtn").addEventListener("click", () => applyTemplate("summer-camp-week"));
  document.getElementById("filterOwner").addEventListener("change", renderTasks);
  document.getElementById("exportBtn").addEventListener("click", exportData);
  document.getElementById("importFile").addEventListener("change", importData);
  document.getElementById("resetBtn").addEventListener("click", () => {
    if(confirm("Reset demo data?")){
      localStorage.removeItem(KEY);
      state = {tasks:[], templates: defaultTemplates};
      renderAll();
    }
  });
}

function addTask(){
  const title = document.getElementById("taskTitle").value.trim();
  if(!title) return;
  const owner = document.getElementById("taskOwner").value;
  const cycle = document.getElementById("taskCycle").value;
  const due = document.getElementById("taskDue").value || todayISO();
  state.tasks.unshift({ id:uid(), title, owner, cycle, due, done:false, source:"Manual" });
  persist();
  document.getElementById("taskTitle").value = "";
  renderAll();
}

function applyTemplate(templateId){
  const tpl = state.templates.find(t => t.id === templateId);
  if(!tpl) return;
  const due = todayISO();
  const newTasks = tpl.tasks.map(([title, owner]) => ({
    id:uid(), title, owner, cycle:tpl.cycle, due, done:false, source:tpl.name
  }));
  state.tasks = [...newTasks, ...state.tasks];
  persist();
  renderAll();
  document.querySelector('[data-tab="today"]').click();
}

function toggleDone(id){
  const t = state.tasks.find(x => x.id === id);
  if(t) t.done = !t.done;
  persist(); renderAll();
}
function deleteTask(id){
  state.tasks = state.tasks.filter(x => x.id !== id);
  persist(); renderAll();
}
function duplicateTask(id){
  const t = state.tasks.find(x => x.id === id);
  if(!t) return;
  state.tasks.unshift({...t, id:uid(), done:false, title:t.title + " (copy)"});
  persist(); renderAll();
}

function renderAll(){
  renderTasks();
  renderTemplates();
  renderView(document.querySelector(".view-btn.active")?.dataset.view || "day");
  renderPeople();
}

function renderTasks(){
  const filter = document.getElementById("filterOwner").value || "All";
  const list = document.getElementById("taskList");
  const tasks = state.tasks.filter(t => filter === "All" || t.owner === filter);
  const open = state.tasks.filter(t => !t.done).length;
  document.getElementById("openCount").textContent = open;

  if(!tasks.length){
    list.innerHTML = `<div class="empty">No tasks yet. Add one or load a template.</div>`;
    return;
  }
  list.innerHTML = tasks.map(t => `
    <article class="task ${t.done ? "done" : ""}">
      <div class="task-top">
        <button class="check" onclick="toggleDone('${t.id}')" aria-label="Toggle complete">${t.done ? "✓" : ""}</button>
        <div>
          <div class="task-title">${esc(t.title)}</div>
          <div class="meta">
            <span class="pill">${esc(t.owner)}</span>
            <span class="pill">${esc(t.cycle)}</span>
            <span class="pill">Due ${esc(t.due)}</span>
            <span class="pill">${esc(t.source)}</span>
          </div>
        </div>
      </div>
      <div class="task-actions">
        <button class="edit" onclick="duplicateTask('${t.id}')">Duplicate</button>
        <button class="delete" onclick="deleteTask('${t.id}')">Delete</button>
      </div>
    </article>
  `).join("");
}

function renderTemplates(){
  const wrap = document.getElementById("templateList");
  wrap.innerHTML = state.templates.map(t => `
    <article class="template-card">
      <h3>${esc(t.name)}</h3>
      <p>${esc(t.description)}</p>
      <p class="muted">${t.tasks.length} tasks · ${esc(t.cycle)}</p>
      <button class="primary" onclick="applyTemplate('${t.id}')">Use Template</button>
    </article>
  `).join("");
}

function renderView(view){
  const out = document.getElementById("viewOutput");
  const grouped = {};
  state.tasks.forEach(t => {
    let key = view === "day" ? t.due : view === "week" ? t.cycle : view === "month" ? t.owner : t.source;
    grouped[key] = grouped[key] || [];
    grouped[key].push(t);
  });
  const keys = Object.keys(grouped);
  if(!keys.length){
    out.innerHTML = `<h2>${view[0].toUpperCase()+view.slice(1)} View</h2><div class="empty">No tasks to display.</div>`;
    return;
  }
  out.innerHTML = `<h2>${view[0].toUpperCase()+view.slice(1)} View</h2>` + keys.map(k => {
    const complete = grouped[k].filter(t=>t.done).length;
    return `<div class="person">
      <h3>${esc(k)}</h3>
      <p class="muted">${complete}/${grouped[k].length} complete</p>
      <div class="progress"><span style="width:${Math.round((complete/grouped[k].length)*100)}%"></span></div>
    </div>`;
  }).join("");
}

function renderPeople(){
  const wrap = document.getElementById("peopleList");
  wrap.innerHTML = people.map(p => {
    const tasks = state.tasks.filter(t => t.owner === p);
    const done = tasks.filter(t => t.done).length;
    const pct = tasks.length ? Math.round(done/tasks.length*100) : 0;
    return `<article class="person">
      <h3>${esc(p)}</h3>
      <p class="muted">${done}/${tasks.length} complete</p>
      <div class="progress"><span style="width:${pct}%"></span></div>
    </article>`;
  }).join("");
}

function exportData(){
  const blob = new Blob([JSON.stringify({app:"StageFlow v1", exportedAt:new Date().toISOString(), state}, null, 2)], {type:"application/json"});
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `stageflow-export-${todayISO()}.json`;
  a.click();
  URL.revokeObjectURL(a.href);
}
function importData(e){
  const file = e.target.files?.[0];
  if(!file) return;
  const reader = new FileReader();
  reader.onload = () => {
    try{
      const parsed = JSON.parse(reader.result);
      state = parsed.state || parsed;
      if(!state.templates) state.templates = defaultTemplates;
      if(!Array.isArray(state.tasks)) state.tasks = [];
      persist(); renderAll();
    } catch(err){
      alert("Invalid StageFlow JSON.");
    }
    e.target.value = "";
  };
  reader.readAsText(file);
}

function registerSW(){
  if("serviceWorker" in navigator){
    window.addEventListener("load", () => navigator.serviceWorker.register("./service-worker.js").catch(()=>{}));
  }
}
function setupInstall(){
  let deferred;
  const btn = document.getElementById("installBtn");
  window.addEventListener("beforeinstallprompt", e => {
    e.preventDefault();
    deferred = e;
    btn.classList.remove("hidden");
  });
  btn.addEventListener("click", async () => {
    if(!deferred) return;
    deferred.prompt();
    await deferred.userChoice;
    deferred = null;
    btn.classList.add("hidden");
  });
}
