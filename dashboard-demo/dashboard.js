import { readDemo, publishDemo } from './demo-state.js';
import { categories, clinicalProjects, clinicalSeries, clinicalYears, cutoff, dailyCount,
  demoYear, goal, monthTotals, months, number, recruitment, shortMonths, sum } from './dashboard-data.js';
import { plot } from './plot.js';

const titles = {
  research: 'Indeks Subprojek Penyelidikan TMC',
  recruitment: 'Statistik Rekrutmen TMC',
  ifobt: 'Indeks iFOBT TMC',
  retina: 'Dashboard Retina TMC',
  dexa: 'Dashboard DEXA TMC',
};
const root = document.getElementById('dashboard-content');
const query = new URLSearchParams(location.search);
const tab = Object.hasOwn(titles, query.get('tab')) ? query.get('tab') : 'recruitment';
const state = readDemo();
let draft = query.get('draft') === '1' && Boolean(state.draft);

function node(tag, text, kind) {
  const element = document.createElement(tag);
  if (text !== undefined) element.textContent = text;
  if (kind) element.className = kind;
  return element;
}

function panel(title, caption) {
  const section = node('section', undefined, 'panel');
  section.append(node('h2', title));
  if (caption) section.append(node('p', caption, 'muted'));
  root.append(section);
  return section;
}

function cards(entries) {
  const group = node('div', undefined, 'cards');
  for (const [label, value] of entries) {
    const card = node('div', undefined, 'card');
    card.append(node('p', label), node('strong', value));
    group.append(card);
  }
  root.append(group);
}

function select(label, options, selected = 0) {
  const field = node('label', label, 'filter');
  const control = node('select');
  control.setAttribute('aria-label', label);
  options.forEach((name, index) => {
    const option = node('option', name);
    option.value = String(index);
    control.append(option);
  });
  control.selectedIndex = selected;
  field.append(control);
  return { field, control };
}

function table(columns, rows) {
  const wrapper = node('div', undefined, 'table-wrap');
  const grid = node('table');
  const headings = grid.createTHead().insertRow();
  const numericColumns = columns.map((_, index) => rows.some(row => typeof row[index] === 'number'));
  columns.forEach((label, index) => {
    const cell = node('th', label, numericColumns[index] ? 'numeric' : undefined);
    cell.scope = 'col';
    headings.append(cell);
  });
  const body = grid.createTBody();
  for (const row of rows) {
    const line = body.insertRow();
    row.forEach((value, index) => {
      const cell = line.insertCell();
      cell.classList.toggle('numeric', numericColumns[index]);
      cell.textContent = typeof value === 'number' ? number.format(value) : (value ?? '–');
    });
  }
  wrapper.append(grid);
  return wrapper;
}

function disclosure(title, ...children) {
  const section = node('details');
  section.append(node('summary', title), ...children);
  return section;
}

function chartBox(section) {
  const chart = node('div', undefined, 'chart');
  section.append(chart);
  return chart;
}

function recruitmentView() {
  const totals = monthTotals();
  const actual = sum(totals);
  const percentage = (100 * actual / goal).toFixed(2) + '%';
  const gap = Math.max(0, goal - actual);
  cards([
    ['Jumlah terkumpul', number.format(actual)], ['Sasaran ' + demoYear, number.format(goal)],
    ['Pencapaian', percentage], ['Baki KPI', number.format(gap)],
  ]);

  const annual = panel('Kemajuan KPI tahunan', 'Semua kategori · Sasaran panduan diagih sama rata mengikut hari kalendar.');
  const timeline = chartBox(annual);
  const cumulative = [0];
  totals.forEach(value => cumulative.push(cumulative.at(-1) + value));
  const startOfYear = Date.UTC(demoYear, 0, 1);
  const fraction = date => (date - startOfYear) / (365 * 86400000);
  const calendar = [0, ...months.map((_, index) => fraction(Date.UTC(demoYear, index + 1, 1)))];
  const observed = [...calendar.slice(0, -1), fraction(Date.UTC(demoYear, 11, cutoff + 1))];
  const guide = calendar.map(value => Math.round(goal * value));
  const unfilteredSeries = [
    { label: 'Kumulatif sebenar', values: cumulative, positions: observed },
    { label: 'Sasaran panduan', values: guide, positions: calendar, guide: true },
  ];
  plot(timeline, { labels: ['', ...shortMonths], series: unfilteredSeries, max: goal });

  const pace = node('div', undefined, 'pace');
  const paceLabel = node('label', 'Baki hari operasi dijadualkan');
  paceLabel.htmlFor = 'remaining';
  const remaining = node('input');
  remaining.id = 'remaining';
  remaining.type = 'number';
  remaining.min = '1';
  remaining.max = String(31 - cutoff);
  remaining.placeholder = 'Hari';
  const paceResult = node('output');
  const recent = recruitment.filter(day => day.eligible && dailyCount(day) > 0).slice(-10);
  const average = (sum(recent.map(day => dailyCount(day))) / recent.length).toFixed(1);
  const updatePace = () => {
    const days = Number(remaining.value);
    paceResult.value = days >= 1 && days <= 31 - cutoff && Number.isInteger(days)
      ? 'Kadar diperlukan: ' + number.format(Math.ceil(gap / days)) + ' sehari. Purata 10 hari terkini: ' + average + ' sehari.'
      : 'Isi 1–' + (31 - cutoff) + ' hari untuk mengira kadar diperlukan. Purata 10 hari terkini: ' + average + ' sehari.';
  };
  pace.append(paceLabel, remaining, paceResult);
  remaining.addEventListener('input', updatePace);
  updatePace();
  annual.append(pace);
  annual.append(disclosure('Jadual KPI tahunan',
    table(['Bulan', 'Kumulatif sebenar', 'Sasaran panduan'], months.map((month, index) => [month, cumulative[index + 1], guide[index + 1]]))));

  const monthly = panel('Prestasi bulanan', 'Bandingkan jumlah rekrutmen mengikut bulan dan kategori.');
  const category = select('Kategori', categories);
  monthly.append(category.field);
  const monthlyChart = chartBox(monthly);
  const monthTable = disclosure('Jadual prestasi bulanan');
  monthly.append(monthTable);

  const daily = panel('Rekod harian', 'Pilih bulan untuk melihat kemasukan harian bagi setiap kategori demo.');
  const month = select('Bulan', months, 11);
  daily.append(month.field);
  const dailyContent = node('div');
  daily.append(dailyContent);

  const refreshDaily = () => {
    const monthIndex = month.control.selectedIndex;
    const selection = category.control.selectedIndex;
    const chosen = recruitment.filter(day => day.month === monthIndex);
    const columns = ['Tarikh', ...(selection ? [categories[selection]] : categories.slice(1)), 'Jumlah'];
    const rows = chosen.map(day => {
      const values = [...(selection ? [dailyCount(day, selection)] : day.counts), dailyCount(day)];
      return [day.day + ' ' + shortMonths[monthIndex], ...(day.eligible ? values : values.map(() => null))];
    });
    const shown = selection ? ' · ' + categories[selection] : '';
    dailyContent.replaceChildren(node('p', 'Jumlah ' + months[monthIndex] + shown + ' · ' + number.format(sum(chosen.map(day => dailyCount(day, selection))))),
      table(columns, rows.filter((_, index) => chosen[index].eligible).slice(-5)),
      disclosure('Lihat semua baris ' + months[monthIndex], table(columns, rows)));
  };
  const refreshMonthly = () => {
    const selection = category.control.selectedIndex;
    const values = monthTotals(selection);
    plot(monthlyChart, {
      labels: shortMonths, series: [{ label: categories[selection], values }], mode: 'bar',
      onPick(index) { month.control.selectedIndex = index; refreshDaily(); },
    });
    monthTable.replaceChildren(node('summary', 'Jadual prestasi bulanan'),
      table(['Bulan', 'Jumlah rekrutmen'], months.map((label, index) => [label, values[index]])));
    refreshDaily();
  };
  category.control.addEventListener('change', refreshMonthly);
  month.control.addEventListener('change', refreshDaily);
  refreshMonthly();
}

function researchView(rows) {
  const section = panel('Indeks projek dan katalog fail', 'Semak ringkasan projek, tahun, angka peserta dan dokumen contoh.');
  const projects = rows.map(([name, count, target], index) => ({ name: name || '–', count, target, year: 2024 + index % 3, id: 'DEMO-' + (index + 1) }));
  const documents = projects.flatMap(project => ['Ringkasan', 'Borang', 'Carta alir', 'Nota', 'Semakan', 'Jadual'].map((name, index) => ({
    project, name: name + ' ' + project.id, type: index % 2 ? 'Jadual' : 'Dokumen',
  })));
  const filters = node('div', undefined, 'filter-row');
  const searchLabel = node('label', 'Carian');
  const search = node('input');
  search.type = 'search';
  search.placeholder = 'Cari projek atau fail';
  searchLabel.append(search);
  const year = select('Tahun', clinicalYears);
  const scope = select('Skop', ['Semua projek', ...projects.map(project => project.name)]);
  filters.append(searchLabel, year.field, scope.field);
  const modes = node('div', undefined, 'pagination');
  const projectMode = node('button', 'Senarai projek', 'action');
  const fileMode = node('button', 'Katalog fail', 'action');
  modes.append(projectMode, fileMode);
  const results = node('div', undefined, 'project-list');
  const paging = node('div', undefined, 'pagination');
  section.append(filters, modes, results, paging);
  section.append(disclosure('Liputan dan cara penggunaan',
    node('p', 'Gunakan carian dan penapis tahun untuk mengecilkan senarai. Pilih projek untuk melihat ringkasannya atau buka katalog contoh.')));
  let files = false;
  let page = 0;

  function update() {
    const text = search.value.trim().toLowerCase();
    const match = project => (!year.control.selectedIndex || project.year === Number(clinicalYears[year.control.selectedIndex]))
      && (!scope.control.selectedIndex || project === projects[scope.control.selectedIndex - 1]);
    projectMode.setAttribute('aria-pressed', String(!files));
    fileMode.setAttribute('aria-pressed', String(files));
    const subset = files
      ? documents.filter(file => match(file.project) && (file.name + ' ' + file.project.name).toLowerCase().includes(text))
      : projects.filter(project => match(project) && (project.name + ' ' + project.id).toLowerCase().includes(text));
    const size = files ? 5 : 6;
    const shown = subset.slice(page * size, (page + 1) * size);
    const count = node('p', number.format(subset.length) + ' hasil', 'muted');
    results.replaceChildren(count);
    if (!shown.length) results.append(node('p', 'Tiada hasil untuk penapis ini.'));
    else if (files) results.append(table(['Fail contoh', 'Projek', 'Jenis', 'Tahun'], shown.map(file => [file.name, file.project.name, file.type, String(file.project.year)])));
    else shown.forEach(project => {
      const jump = node('button', 'Lihat katalog projek', 'action');
      jump.addEventListener('click', () => {
        files = true;
        page = 0;
        search.value = '';
        scope.control.selectedIndex = projects.indexOf(project) + 1;
        update();
        fileMode.focus();
      });
      results.append(disclosure(project.id + ' · ' + project.name,
        table(['Tahun', 'Peserta semasa', 'Sasaran peserta'], [[String(project.year), project.count, project.target]]), jump));
    });
    const prev = node('button', 'Sebelumnya', 'action');
    const next = node('button', 'Seterusnya', 'action');
    prev.disabled = page === 0;
    next.disabled = (page + 1) * size >= subset.length;
    prev.addEventListener('click', () => { page--; update(); paging.querySelector('button:not(:disabled)')?.focus(); });
    next.addEventListener('click', () => { page++; update(); paging.querySelector('button:not(:disabled)')?.focus(); });
    paging.replaceChildren(prev, node('span', 'Halaman ' + (page + 1)), next);
  }
  const reset = () => { page = 0; update(); };
  projectMode.addEventListener('click', () => { files = false; reset(); });
  fileMode.addEventListener('click', () => { files = true; reset(); });
  search.addEventListener('input', reset);
  year.control.addEventListener('change', reset);
  scope.control.addEventListener('change', reset);
  update();
}

function clinicalView(id, rows) {
  const screening = id === 'ifobt';
  const retina = id === 'retina';
  const view = panel(screening ? 'Trend keputusan saringan' : retina ? 'Trend ujian mengikut tarikh' : 'Statistik DEXA mengikut tahun');
  const project = select('Projek', clinicalProjects);
  const year = select('Tahun', clinicalYears);
  const month = select('Bulan', ['Semua bulan', ...months]);
  const measure = select('Ukuran', ['Jumlah keputusan', 'Positif', 'Negatif', 'Tidak sah']);
  const type = select('Carta', ['Bar', 'Garis']);
  const form = node('div', undefined, 'filter-row');
  form.append(project.field);
  if (screening || retina) form.append(year.field);
  if (screening) form.append(measure.field, type.field);
  if (retina) form.append(month.field);
  view.append(form);
  const result = node('p', '', 'muted');
  view.append(result);
  const chart = chartBox(view);
  const counts = disclosure(screening ? 'Jadual angka dan kaedah kiraan' : retina ? 'Jadual bilangan rekod ujian' : 'Jadual statistik tahunan');
  view.append(counts);
  const follow = screening ? panel('Panggilan susulan pertama bagi kes positif') : null;
  const followChart = follow ? chartBox(follow) : null;
  const followTable = follow ? disclosure('Jadual susulan dan sumber') : null;
  if (follow) follow.append(followTable);
  const coverage = panel('Liputan data dan sumber kajian', 'Ringkasan dokumen dan skop untuk data rekaan dalam demo.');
  const notes = screening ? ['Rekod saringan', 'Panggilan susulan', 'Semakan data', 'Sandaran dan nota teknikal']
    : retina ? ['Sasaran peserta dalam indeks subprojek', 'Kaedah pengiraan'] : ['Rekod projek', 'Kaedah pengiraan'];
  notes.forEach((name, index) => coverage.append(disclosure(name,
    table(['Sumber demo', 'Skop'], [['Contoh ' + (index + 1), 'Data sintetik untuk semakan paparan']]))));
  function update() {
    const activeMonth = month.control.selectedIndex;
    const activeProject = project.control.selectedIndex;
    const dataset = clinicalSeries(id, rows, activeProject, year.control.selectedIndex, activeMonth);
    const labels = id === 'dexa' ? dataset.map((_, index) => String(2021 + index))
      : activeMonth ? ['1–7', '8–14', '15–21', '22–31'] : shortMonths;
    const positives = dataset.map(n => Math.floor(n * .12));
    const invalid = dataset.map(n => Math.floor(n * .04));
    const metrics = [dataset, positives, dataset.map((n, index) => n - positives[index] - invalid[index]), invalid];
    const values = screening ? metrics[measure.control.selectedIndex] : dataset;
    const label = screening ? measure.control.options[measure.control.selectedIndex].textContent : 'Bilangan pemeriksaan';
    result.textContent = clinicalProjects[activeProject] + ' · ' + number.format(sum(values)) + ' rekod bagi pilihan ini';
    plot(chart, { labels, series: [{ label, values }], mode: screening && type.control.selectedIndex === 1 ? 'line' : 'bar' });
    counts.replaceChildren(counts.firstChild, table([id === 'dexa' ? 'Tahun' : 'Tempoh', label], labels.map((name, index) => [name, values[index]])));
    if (follow) {
      const called = positives.map(n => Math.floor(n * .75));
      const waiting = positives.map((n, index) => n - called[index]);
      plot(followChart, { labels, series: [{ label: 'Telah dihubungi', values: called },
        { label: 'Menunggu panggilan', values: waiting }], mode: 'bar' });
      followTable.replaceChildren(followTable.firstChild, table(['Tempoh', 'Telah dihubungi', 'Menunggu'], labels.map((name, index) => [name, called[index], waiting[index]])));
    }
  }
  form.addEventListener('change', update);
  update();
}

function render() {
  const section = (draft ? state.draft : state.published).find(section => section.id === tab);
  const defaultTitle = { research: 'Research Subprojects', recruitment: 'Recruitment', ifobt: 'iFOBT', retina: 'Retina', dexa: 'DEXA' };
  document.getElementById('view-title').textContent = section.title === defaultTitle[tab] ? titles[tab] : section.title;
  document.getElementById('view-context').textContent = (tab === 'recruitment' ? 'Contoh rekod ' + demoYear + ' setakat ' + cutoff + ' Disember · ' : '')
    + (draft ? 'Pratonton draf · Data rekaan' : 'Demo · Data rekaan');
  document.getElementById('editor-link').href = '/dashboard-demo/editor.html?tab=' + tab;
  document.getElementById('publish').hidden = !draft;
  for (const link of document.querySelectorAll('[data-tab]')) {
    link.href = '?tab=' + link.dataset.tab + (draft ? '&draft=1' : '');
    if (link.dataset.tab === tab) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  }
  root.replaceChildren();
  if (tab === 'recruitment') recruitmentView();
  else if (tab === 'research') researchView(section.rows);
  else clinicalView(tab, section.rows);
}

document.getElementById('publish').addEventListener('click', () => {
  const result = publishDemo(state);
  const notice = document.getElementById('feedback');
  notice.hidden = false;
  if (result.error || result.section) {
    notice.textContent = 'Lengkapkan baris dan angka untuk ' + (result.section ?? 'draf ini') + ' sebelum menerbitkan.';
    return;
  }
  draft = false;
  history.replaceState(null, '', '?tab=' + tab);
  render();
  notice.textContent = 'Demo diterbitkan dalam tab ini · Versi ' + state.version;
});
window.addEventListener('pageshow', event => { if (event.persisted) location.reload(); });
render();
