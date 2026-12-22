import { cases } from "./cases.js";

export const routeNames = ["replay", "events", "library"];
const initialSteps = [9, 7, 8];

export function caseStart(active) {
  return { route: "replay", active, index: initialSteps[active] - 1 };
}

// Public URLs use the same one-based step as the player and CLI.
export function parsePosition(hash) {
  const [name, id, step, extra] = hash.slice(1).split("/");
  if (!routeNames.includes(name)) return caseStart(0);
  const active = cases.findIndex(scenario => scenario.id === id);
  const position = { ...caseStart(Math.max(0, active)), route: name };
  if (active !== -1 && extra === undefined && /^[1-9]\d*$/.test(step) &&
      Number(step) <= cases[active].events.length) {
    position.index = Number(step) - 1;
  }
  return position;
}

export function fragment({ route, active, index }) {
  return `#${route}/${cases[active].id}/${index + 1}`;
}

export function shareLink(position) {
  // Never include query parameters or a portable viewer's local file path.
  return "https://jonathan0626.github.io/trace-atlas/" + fragment(position);
}

export function createNavigation(history, location) {
  // Only an opaque entry ID goes into browser history. A reload clears filters.
  const filters = new Map();
  let serial = 0;
  const nextId = () => `${performance.timeOrigin}-${++serial}`;
  let entry;

  function sync(position) {
    const hash = fragment(position);
    if (hash !== location.hash || entry !== history.state?.atlasEntry) {
      history.replaceState({ atlasEntry: entry }, "", hash);
    }
  }

  function remember(query, source) {
    if (query || source !== "all") filters.set(entry, { query, source });
    else filters.delete(entry);
  }

  return {
    sync, remember,
    restore() {
      entry = history.state?.atlasEntry ?? nextId();
      const position = parsePosition(location.hash);
      sync(position);
      return { ...position, query: "", source: "all", ...filters.get(entry) };
    },
    visit(position, carryFilters = true) {
      const previous = filters.get(entry);
      entry = nextId();
      history.pushState({ atlasEntry: entry }, "", fragment(position));
      if (carryFilters && previous) filters.set(entry, previous);
    },
  };
}
