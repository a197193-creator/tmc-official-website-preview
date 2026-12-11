import { sampleSections } from './sample-data.js';

const key = 'tmc-dummy-dashboard-v1';
export const maxFigure = 1000000000000;

export function original() {
  return { version: 1, published: structuredClone(sampleSections), draft: null, previous: [], history: [] };
}

export function readDemo() {
  try {
    const stored = JSON.parse(sessionStorage.getItem(key));
    if (Number.isSafeInteger(stored?.version) && stored.published?.length === sampleSections.length
      && Array.isArray(stored.previous) && Array.isArray(stored.history)) return stored;
  } catch {
    // Browsers can disable storage.
  }
  return original();
}

export function remember(state) {
  try {
    sessionStorage.setItem(key, JSON.stringify(state));
  } catch {
    // Changes can still be shown in the current page.
  }
}

export function record(state, change) {
  state.history.unshift({ at: new Date().toISOString(), change });
  state.history = state.history.slice(0, 20);
  remember(state);
}

export function publishDemo(state) {
  if (!state.draft) return { error: 'Save a draft before publishing.' };
  const incomplete = state.draft.find(section => !section.rows.length
    || section.rows.some(row => !row[0] || row.slice(1).some(number =>
      !Number.isFinite(number) || number < 0 || number > maxFigure)));
  if (incomplete) return { section: incomplete.title };
  state.previous.unshift({ version: state.version, sections: state.published });
  state.previous = state.previous.slice(0, 10);
  state.published = state.draft;
  state.draft = null;
  state.version++;
  record(state, 'Published demo version ' + state.version + '.');
  return {};
}
