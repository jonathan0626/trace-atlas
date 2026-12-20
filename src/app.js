import { cases } from "./cases.js";
import { analyze } from "./analysis.js";
import { makeReport } from "./report.js";
import { icon } from "./icons.js";
import * as view from "./views.js";

const $ = id => document.getElementById(id);
const action = name => document.querySelector(`[data-action="${name}"]`);
const routeNames = ["replay", "events", "library"];
const speeds = [1, 2, 4, 0.5];
const initialSteps = [9, 7, 8];
let active = 0;
let scenario = cases[active];
let index = initialSteps[active] - 1;
let result;
let route;
let timer;
let speed = 1;
let noticeTimer;

function drawTable() {
  const matches = view.filterEvents(scenario, index, $("query").value, $("source").value);
  $("total").textContent = matches.length;
  $("rows").innerHTML = view.eventLog(scenario, matches, result, route === "replay");
}

function drawPlay() {
  const text = timer ? "Pause" : index === scenario.events.length - 1 ? "Replay" : "Play";
  $("play").innerHTML = icon(timer ? "Pause" : "Play", 16);
  $("play").setAttribute("aria-label", text);
  $("play").title = text;
}

function drawReplay() {
  const event = scenario.events[index];
  const total = scenario.events.length;
  result = analyze(scenario, index);
  $("plot").innerHTML = view.timeline(scenario, index, result);
  $("assessment").innerHTML = view.assessment(scenario, result);
  $("counter").innerHTML = `<strong>${view.count(index + 1)}</strong> / ${view.count(total)}`;
  $("step").max = total;
  $("step").value = index + 1;
  $("step").setAttribute("aria-valuetext", `Event ${index + 1} of ${total}. ${event.title}`);
  $("step").style.setProperty("--progress", (100 * index / (total - 1)) + "%");
  action("prev").disabled = action("first").disabled = index === 0;
  action("next").disabled = index === total - 1;
  drawPlay();
  drawTable();
}

function pause() {
  clearInterval(timer);
  timer = null;
  drawPlay();
}

function seek(next) {
  pause();
  index = Math.min(scenario.events.length - 1, Math.max(0, next));
  drawReplay();
}

function play() {
  if (timer) return pause();
  if (index === scenario.events.length - 1) seek(0);
  timer = setInterval(() => {
    index += 1;
    if (index === scenario.events.length - 1) pause();
    drawReplay();
  }, 1850 / speed);
  drawPlay();
}

function resetFilters() {
  $("query").value = "";
  $("source").value = "all";
}

function drawPage() {
  pause();
  const hash = location.hash.slice(1);
  route = routeNames.includes(hash) ? hash : "replay";
  $("library").hidden = route !== "library";
  $("case").hidden = route === "library";
  $("replay").hidden = route !== "replay";
  action("export").hidden = route === "library";
  for (const name of routeNames) {
    const link = $("nav-" + name);
    if (name === route) {
      link.setAttribute("aria-current", "page");
      document.title = "Trace Atlas · " + link.textContent.trim();
    } else link.removeAttribute("aria-current");
  }
  $("cases").innerHTML = view.library(cases, active);
  $("code").textContent = scenario.id;
  $("title").textContent = scenario.title;
  $("date").dateTime = scenario.start;
  $("date").textContent = new Date(scenario.start).toLocaleDateString("en-GB", {
    day: "numeric", month: "short", year: "numeric", timeZone: "UTC",
  });
  $("facts").innerHTML = view.facts(scenario);
  $("log-heading").textContent = route === "replay" ? "Recent events" : "Event log";
  if (route === "events") {
    $("facts").innerHTML = `<span>${icon("Clock3", 15)}Through ${view.clock(scenario, scenario.events[index].minute)} UTC</span>
      <span>${index + 1} of ${scenario.events.length} events</span>
      <a href="#replay">Return to replay</a>`;
  }
  drawReplay();
  if (hash === "main") $("main").focus();
  window.scrollTo(0, 0);
}

function openDialog(title, content) {
  pause();
  $("dialog-title").textContent = title;
  $("dialog-body").innerHTML = content;
  $("dialog").showModal();
  $("dialog").scrollTop = 0;
}

function backToReplay() {
  $("dialog").close();
  if (location.hash !== "#replay") history.pushState(null, "", "#replay");
  drawPage();
}

function download(format) {
  const text = makeReport(scenario, index, format);
  const type = format === "html" ? "text/html" : "application/json";
  const url = URL.createObjectURL(new Blob([text], {type: type + ";charset=utf-8"}));
  const link = document.createElement("a");
  link.href = url;
  link.download = `trace-atlas-${scenario.id}-step-${view.count(index + 1)}.${format}`;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 15000);
  $("dialog").close();
  $("message").textContent = format.toUpperCase() + " download started";
  $("message").hidden = false;
  clearTimeout(noticeTimer);
  noticeTimer = setTimeout(() => { $("message").hidden = true; }, 2500);
}

const actions = {
  play,
  first: () => seek(0),
  prev: () => seek(index - 1),
  next: () => seek(index + 1),
  speed() {
    speed = speeds[(speeds.indexOf(speed) + 1) % speeds.length];
    action("speed").textContent = speed + "×";
    if (timer) { pause(); play(); }
  },
  close: () => $("dialog").close(),
  guide: () => openDialog("How it works", view.guide),
  cases: () => openDialog("Switch case", view.library(cases, active)),
  export: () => openDialog("Export report", view.exportOptions(scenario, index)),
  reset() { resetFilters(); drawTable(); $("query").focus(); },
};

document.addEventListener("click", event => {
  if (event.target.closest('a[href="#replay"]') && location.hash === "#replay") {
    event.preventDefault();
    window.scrollTo(0, 0);
    return;
  }
  const target = event.target.closest("[data-action],[data-detail],[data-case],[data-seek],[data-jump],[data-export]");
  if (!target) return;
  const data = target.dataset;
  if (data.action) return actions[data.action]();
  if (data.case !== undefined) {
    active = Number(data.case);
    scenario = cases[active];
    index = initialSteps[active] - 1;
    resetFilters();
    backToReplay();
  }
  if (data.detail) {
    const row = scenario.events.find(e => e.id === data.detail);
    openDialog("Event details", view.details(scenario, row, result));
  }
  if (data.seek !== undefined) {
    seek(Number(data.seek));
    if (event.detail === 0) $("plot").querySelector('[aria-current="true"]').focus();
  }
  if (data.jump) {
    index = scenario.events.findIndex(e => e.id === data.jump);
    resetFilters();
    backToReplay();
  }
  if (data.export) download(data.export);
});
$("dialog").addEventListener("click", event => {
  if (event.target !== $("dialog")) return;
  const rect = $("dialog").getBoundingClientRect();
  if (event.clientX < rect.left || event.clientX > rect.right ||
      event.clientY < rect.top || event.clientY > rect.bottom) $("dialog").close();
});
document.addEventListener("keydown", event => {
  if ($("dialog").open || route !== "replay" || event.ctrlKey || event.altKey ||
      event.metaKey || event.target.closest("input,select,button,a")) return;
  const key = {" ": "play", ArrowRight: "next", ArrowLeft: "prev"}[event.key];
  if (key) {
    event.preventDefault();
    actions[key]();
  }
});
$("step").addEventListener("input", event => seek(Number(event.target.value) - 1));
const narrow = window.matchMedia("(max-width: 380px)");
function setPlaceholder() { $("query").placeholder = narrow.matches ? "Search" : "Search events"; }
narrow.addEventListener("change", setPlaceholder);
setPlaceholder();
$("query").addEventListener("input", drawTable);
$("source").addEventListener("change", drawTable);
window.addEventListener("hashchange", () => { $("dialog").close(); drawPage(); });
document.addEventListener("visibilitychange", () => { if (document.hidden) pause(); });
document.querySelectorAll("[data-icon]").forEach(el => { el.outerHTML = icon(el.dataset.icon); });
drawPage();
