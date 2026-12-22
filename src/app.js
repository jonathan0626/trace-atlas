import { cases } from "./cases.js";
import { analyze } from "./analysis.js";
import { makeReport } from "./report.js";
import { icon } from "./icons.js";
import { caseStart, createNavigation, fragment, parsePosition, routeNames, shareLink } from "./navigation.js";
import * as view from "./views.js";

const $ = id => document.getElementById(id);
const action = name => document.querySelector(`[data-action="${name}"]`);
const navigation = createNavigation(history, location);
const speeds = [1, 2, 4, 0.5];
let active;
let scenario;
let index;
let result;
let route;
let timer;
let speed = 1;
let noticeTimer;

function position(name = route) {
  return { route: name, active, index };
}

function drawTable() {
  const matches = view.filterEvents(scenario, index, $("query").value, $("source").value);
  $("total").textContent = matches.length;
  $("rows").innerHTML = view.eventLog(scenario, matches, result, route === "replay");
  const more = $("rows").querySelector(".more");
  if (more) more.setAttribute("href", fragment(position("events")));
}

function updateFilters() {
  navigation.remember($("query").value, $("source").value);
  drawTable();
}

function drawPlay() {
  const text = timer ? "Pause" : index === scenario.events.length - 1 ? "Replay" : "Play";
  $("play").innerHTML = icon(timer ? "Pause" : "Play", 16);
  $("play").setAttribute("aria-label", text);
  $("play").title = text;
}

function drawReplay() {
  navigation.sync(position());
  // Keep native links usable for copying and opening in another tab.
  for (const name of routeNames) $("nav-" + name).setAttribute("href", fragment(position(name)));
  document.querySelector(".brand").setAttribute("href", fragment(position("replay")));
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

function drawPage() {
  $("dialog").close();
  const state = navigation.restore();
  ({ route, active, index } = state);
  scenario = cases[active];
  $("query").value = state.query;
  $("source").value = state.source;
  pause();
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
      <a href="${fragment(position("replay"))}">Return to replay</a>`;
  }
  drawReplay();
  window.scrollTo(0, 0);
}

function openDialog(title, content) {
  pause();
  $("dialog-title").textContent = title;
  $("dialog-body").innerHTML = content;
  $("dialog").showModal();
  $("dialog").scrollTop = 0;
}

function visit(next, carryFilters = true) {
  navigation.visit(next, carryFilters);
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
  export() {
    openDialog("Export report", view.exportOptions(scenario, index));
    $("share-link").value = shareLink(position());
  },
  async copy() {
    const field = $("share-link");
    const status = $("share-status");
    try {
      await navigator.clipboard.writeText(field.value);
      status.textContent = "Link copied.";
    } catch {
      field.select();
      status.textContent = "Copy the selected link manually.";
    }
  },
  reset() {
    $("query").value = "";
    $("source").value = "all";
    updateFilters();
    $("query").focus();
  },
};

document.addEventListener("click", event => {
  const link = event.target.closest('a[href^="#"]');
  if (link && !event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey) {
    event.preventDefault();
    if (link.hash === "#main") return $("main").focus();
    if (link.hash === location.hash) return window.scrollTo(0, 0);
    return visit(parsePosition(link.hash));
  }
  const target = event.target.closest("[data-action],[data-detail],[data-case],[data-seek],[data-jump],[data-export]");
  if (!target) return;
  const data = target.dataset;
  if (data.action) return actions[data.action]();
  if (data.case !== undefined) return visit(caseStart(Number(data.case)), false);
  if (data.detail) {
    const row = scenario.events.find(e => e.id === data.detail);
    openDialog("Event details", view.details(scenario, row, result));
  }
  if (data.seek !== undefined) {
    seek(Number(data.seek));
    if (event.detail === 0) $("plot").querySelector('[aria-current="true"]').focus();
  }
  if (data.jump) {
    const next = scenario.events.findIndex(e => e.id === data.jump);
    visit({ route: "replay", active, index: next }, false);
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
$("query").addEventListener("input", updateFilters);
$("source").addEventListener("change", updateFilters);
window.addEventListener("popstate", drawPage);
window.addEventListener("hashchange", () => {
  if (location.hash !== fragment(position())) drawPage();
});
document.addEventListener("visibilitychange", () => { if (document.hidden) pause(); });
document.querySelectorAll("[data-icon]").forEach(el => { el.outerHTML = icon(el.dataset.icon); });
drawPage();
