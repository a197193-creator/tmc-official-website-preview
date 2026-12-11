import { readDemo, publishDemo } from './demo-state.js';
import { categories, clinicalYears, cutoff, dailyCount, demoYear, dexaData, dexaProjects, dexaYears,
  goal, monthTotals, months, number, recruitment, retinaData, retinaProjects, retinaYears,
  screeningData, screeningProjects, screeningYears, shortMonths, sum } from './dashboard-data.js';
import { plot } from './plot.js';
import { researchSamples } from './research-data.js';

const titles = {
  research: 'Indeks Subprojek Penyelidikan TMC',
  recruitment: 'Statistik Rekrutmen TMC',
  ifobt: 'Indeks iFOBT TMC',
  retina: 'Dashboard Retina TMC',
  dexa: 'Dashboard DEXA TMC',
};
const root = document.getElementById('dashboard-content');
const query = new URLSearchParams(location.search);
const tab = Object.hasOwn(titles, query.get('tab')) ? query.get('tab') : 'research';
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
      if (value instanceof Node) cell.append(value);
      else cell.textContent = typeof value === 'number' ? number.format(value) : (value ?? '–');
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

function recruitmentPicker(section, label, options, selected) {
  const picker = select(label, options, selected);
  const summary = node('summary', label + ': ' + options[selected]);
  const disclosure = node('details', undefined, 'recruitment-filter');
  disclosure.append(summary, picker.field);
  const heading = node('div', undefined, 'panel-heading');
  const intro = node('div');
  intro.append(section.querySelector('h2'), section.querySelector('p'));
  heading.append(intro, disclosure);
  section.prepend(heading);
  picker.control.addEventListener('change', () => {
    summary.textContent = label + ': ' + options[picker.control.selectedIndex];
  });
  return picker.control;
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
  const tickPositions = [0, ...months.map((_, index) => (calendar[index] + calendar[index + 1]) / 2)];
  const unfilteredSeries = [
    { label: 'Kumulatif sebenar', values: cumulative, positions: observed },
    { label: 'Sasaran panduan', values: guide, positions: calendar, guide: true },
  ];
  plot(timeline, { labels: ['', ...shortMonths], series: unfilteredSeries, max: goal, tickPositions });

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
  const annualTable = node('div', undefined, 'visually-hidden');
  annualTable.append(node('p', 'Jadual KPI tahunan'),
    table(['Bulan', 'Kumulatif sebenar', 'Sasaran panduan'], months.map((month, index) => [month, cumulative[index + 1], guide[index + 1]])));
  annual.append(annualTable);

  const monthly = panel('Prestasi bulanan', 'Pilih kategori untuk mengemas kini carta bulanan dan harian.');
  monthly.classList.add('recruitment-monthly');
  const category = recruitmentPicker(monthly, 'Kategori', categories, 0);
  const monthlyChart = chartBox(monthly);
  const reconciliation = node('p', undefined, 'partial-note');
  monthly.append(reconciliation);
  const monthTable = node('div', undefined, 'visually-hidden');
  monthly.append(monthTable);

  const daily = panel('Rekod harian', 'Jumlah harian demo · Bulatan kosong menandakan tiada angka bagi paparan ini.');
  daily.classList.add('recruitment-daily');
  const month = recruitmentPicker(daily, 'Bulan', months, 11);
  const dailyChart = chartBox(daily);
  const dailyContent = disclosure('Lihat semua baris Disember');
  daily.append(dailyContent);
  root.append(node('p', 'Angka KPI dan jumlah bulanan menggunakan jadual bulanan demo. Rekod harian menggunakan jadual kehadiran demo. Disember bertanda * kerana angka hanya dipaparkan setakat ' + cutoff + ' Disember.', 'muted'));

  const refreshDaily = () => {
    const monthIndex = month.selectedIndex;
    const selection = category.selectedIndex;
    const chosen = recruitment.filter(day => day.month === monthIndex);
    const showReview = monthIndex === 10 && selection <= 1;
    const columns = ['Tarikh', ...(selection ? [categories[selection]] : categories.slice(1)), 'Jumlah',
      ...(showReview ? ['Semakan'] : [])];
    const rows = chosen.map(day => {
      const values = [...(selection ? [dailyCount(day, selection)] : day.counts), dailyCount(day)];
      return [day.day + ' ' + shortMonths[monthIndex], ...(day.eligible ? values : values.map(() => null)),
        ...(showReview ? [day.correction ? '+' + day.correction + ' dalam jadual bulanan demo' : '–'] : [])];
    });
    plot(dailyChart, {
      labels: chosen.map(day => day.eligible ? String(day.day) : ''),
      series: [{ label: categories[selection], values: chosen.map(day => day.eligible ? dailyCount(day, selection) : null) }],
      mode: 'bar', levels: 5, barWidth: 26, missingDots: true, legendPosition: 'none',
    });
    const details = table(columns, rows);
    if (showReview) chosen.forEach((day, index) => {
      if (day.correction) details.querySelector('tbody').rows[index].classList.add('reviewed-day');
    });
    dailyContent.replaceChildren(node('summary', 'Lihat semua baris ' + months[monthIndex]), details);
  };
  const refreshMonthly = () => {
    const selection = category.selectedIndex;
    const byCategory = categories.slice(1).map((label, index) => ({ label, values: monthTotals(index + 1) }));
    byCategory[1].color = '#4b69a1';
    byCategory[1].swatch = 'third';
    byCategory[2].color = '#a76229';
    byCategory[2].swatch = 'secondary';
    const values = monthTotals(selection);
    const november = recruitment.filter(day => day.month === 10);
    const recorded = sum(november.map(day => dailyCount(day, selection)));
    const reviewed = selection <= 1 ? november.filter(day => day.correction).length : 0;
    reconciliation.replaceChildren('Semakan November: ', node('strong', number.format(values[10])),
      ' dalam jadual bulanan demo dan ', node('strong', number.format(recorded)),
      ' daripada jumlah harian demo. ', reviewed ? reviewed + ' baris ditandakan dalam jadual November.' : 'Jumlah sepadan bagi kategori ini.');
    plot(monthlyChart, {
      labels: [...shortMonths.slice(0, 11), 'Dis*'],
      series: selection ? [byCategory[selection - 1]] : byCategory,
      mode: 'stacked', values: true, barWidth: 49, highlight: 11, max: selection ? undefined : 500,
      onPick(index) {
        month.selectedIndex = index;
        month.dispatchEvent(new Event('change'));
      },
    });
    monthTable.replaceChildren(node('p', 'Jadual prestasi bulanan'),
      table(['Bulan', 'Jumlah rekrutmen'], months.map((label, index) => [label, values[index]])));
    refreshDaily();
  };
  category.addEventListener('change', refreshMonthly);
  month.addEventListener('change', refreshDaily);
  refreshMonthly();
}

function researchView(rows) {
  const section = node('section');
  section.id = 'indeks';
  root.append(section);
  const projects = researchSamples(rows);
  const documentTypes = ['Folder projek', 'Ringkasan kajian', 'Jadual lawatan', 'Borang contoh', 'Carta alir', 'Nota semakan'];
  const documents = projects.flatMap(project => documentTypes.map((name, index) => ({
    project, name: name + ' · ' + project.name, type: ['Folder', 'Dokumen', 'Jadual'][index % 3],
    date: project.year + '-03-' + String(10 + index),
  })));
  const menu = node('div', undefined, 'actions');
  const projectMode = node('button', 'Jadual projek', 'action');
  const fileMode = node('button', 'Katalog fail demo', 'action');
  fileMode.id = 'katalog';
  menu.append(projectMode, fileMode);
  const filters = node('div', undefined, 'research-controls');
  const search = node('input');
  search.type = 'search';
  search.setAttribute('aria-label', 'Carian');
  const year = select('Tahun', clinicalYears).control;
  const scope = select('Folder', ['Semua folder', ...projects.map(project => project.name)]).control;
  const total = node('p');
  filters.append(search, year, scope, total);
  const results = node('div');
  const fileInfo = node('p', undefined, 'partial-note');
  fileInfo.hidden = true;
  fileInfo.setAttribute('role', 'status');
  const paging = node('div', undefined, 'pagination catalog-pagination');
  section.append(menu, filters, fileInfo, results, paging);
  section.append(disclosure('Liputan dan cara penggunaan',
    node('p', 'Gunakan kata kunci dan tahun untuk mencari projek. Nama projek membuka subprojek, manakala Butiran memaparkan maklumat dan pautan ke katalog contoh.')));
  const sources = document.getElementById('view-sources');
  const indexLink = node('a', 'Jadual projek demo');
  const catalogLink = node('a', 'Folder induk demo');
  indexLink.href = '#indeks';
  catalogLink.href = '#katalog';
  sources.replaceChildren(indexLink, catalogLink);
  sources.hidden = false;
  document.getElementById('view-context').textContent = (draft ? 'Pratonton draf · ' : '')
    + number.format(projects.length + sum(projects.map(project => project.children.length)))
    + ' baris projek dan subprojek demo · ' + number.format(documents.length) + ' entri contoh dalam katalog';
  let files = false;
  let page = 0;

  function showMode(catalog, project) {
    files = catalog;
    scope.selectedIndex = project ? projects.indexOf(project) + 1 : 0;
    search.value = '';
    page = 0;
    update();
  }

  function projectRow(project, child) {
    const row = node('article', undefined, 'research-row');
    const name = child ?? project.name;
    const label = project.children.length && !child ? name + '  (' + project.children.length + ')' : name;
    const heading = node('button', label, 'project-name');
    const details = node('button', 'Butiran', 'action');
    details.setAttribute('aria-label', 'Butiran ' + name);
    details.setAttribute('aria-expanded', 'false');
    const information = node('div', undefined, 'research-meta');
    information.hidden = true;
    const metadata = node('dl', undefined, 'project-fields');
    const fields = [
      ['Dana', 'Peruntukan demo'], ['Collaborator', 'Pasukan kajian contoh'], ['Date Started', String(project.year)],
      ['Date End', 'Dalam semakan demo'], ['Targeted Participants', project.target],
      ['Current Participants', project.count], ['Sumber Data Peserta', 'Rekod contoh'],
    ];
    for (const [key, value] of fields) {
      const item = node('div');
      item.append(node('dt', key), node('dd', typeof value === 'number' ? number.format(value) : (value ?? '–')));
      metadata.append(item);
    }
    const jump = node('button', 'Lihat katalog projek', 'action');
    jump.addEventListener('click', () => { showMode(true, project); fileMode.focus(); });
    information.append(metadata, jump);
    details.addEventListener('click', () => {
      information.hidden = !information.hidden;
      details.textContent = information.hidden ? 'Butiran' : 'Tutup butiran';
      details.setAttribute('aria-expanded', String(!information.hidden));
    });
    row.append(heading, node('p', child ? 'Rekod contoh bagi ' + project.name + '.' : project.description, 'project-description'), details, information);
    if (project.children.length && !child) {
      const nested = node('div', undefined, 'research-children');
      nested.hidden = true;
      const toggle = () => {
        nested.hidden = !nested.hidden;
        heading.setAttribute('aria-expanded', String(!nested.hidden));
      };
      heading.setAttribute('aria-expanded', 'false');
      heading.addEventListener('click', toggle);
      nested.append(...project.children.map(name => projectRow(project, name)));
      row.append(nested);
    } else {
      heading.addEventListener('click', () => details.click());
    }
    return row;
  }

  function update() {
    const text = search.value.trim().toLocaleLowerCase('ms');
    const contains = value => value.toLocaleLowerCase('ms').includes(text);
    projectMode.setAttribute('aria-pressed', String(!files));
    fileMode.setAttribute('aria-pressed', String(files));
    search.placeholder = files ? 'Cari nama fail atau subfolder...' : 'Cari projek atau kata kunci...';
    year.hidden = files;
    scope.hidden = !files;
    paging.hidden = !files;
    filters.classList.toggle('catalog', files);
    results.classList.toggle('research-catalog', files);
    fileInfo.hidden = true;
    results.replaceChildren();
    if (!files) {
      const matched = projects.filter(project => (!year.selectedIndex || project.year === Number(clinicalYears[year.selectedIndex]))
        && contains([project.name, project.id, project.description, ...project.children].join(' ')));
      total.textContent = number.format(matched.length) + ' projek peringkat utama';
      results.append(...matched.map(project => projectRow(project)));
      if (!matched.length) results.append(node('p', 'Tiada hasil untuk penapis ini.'));
      return;
    }
    const matched = documents.filter(file => (!scope.selectedIndex || file.project === projects[scope.selectedIndex - 1])
      && contains(file.name + ' ' + file.type));
    total.textContent = number.format(matched.length) + ' entri';
    const pageSize = 8;
    const visible = matched.slice(page * pageSize, (page + 1) * pageSize);
    results.append(table(['Nama fail demo', 'Lokasi', 'Jenis', 'Diubah suai'], visible.map(file => {
      const link = node('button', file.name, 'file-name');
      link.type = 'button';
      link.addEventListener('click', () => {
        if (file.type === 'Folder') { showMode(true, file.project); scope.focus(); return; }
        fileInfo.textContent = file.name + ' · ' + file.type + ' · ' + file.date + ' · Dokumen rekaan';
        fileInfo.hidden = false;
      });
      return [link, file.project.name, file.type, file.date];
    })));
    if (!matched.length) results.append(node('p', 'Tiada hasil untuk penapis ini.'));
    const previous = node('button', 'Sebelumnya', 'action');
    const next = node('button', 'Seterusnya', 'action');
    previous.disabled = page === 0;
    next.disabled = (page + 1) * pageSize >= matched.length;
    previous.addEventListener('click', () => { page--; update(); paging.querySelector('button:not(:disabled)')?.focus(); });
    next.addEventListener('click', () => { page++; update(); paging.querySelector('button:not(:disabled)')?.focus(); });
    paging.replaceChildren(previous, node('span', 'Halaman ' + (page + 1)), next);
  }
  const filter = () => { page = 0; update(); };
  projectMode.addEventListener('click', () => showMode(false));
  fileMode.addEventListener('click', () => showMode(true));
  indexLink.addEventListener('click', () => showMode(false));
  catalogLink.addEventListener('click', () => showMode(true));
  year.addEventListener('change', filter);
  scope.addEventListener('change', filter);
  search.addEventListener('input', filter);
  update();
}

function clinicalFilters(section, ...fields) {
  const form = node('div', undefined, 'filter-row');
  form.append(...fields.map(item => item.field));
  section.append(form);
  return form;
}

function screeningView(rows) {
  const view = panel('Trend keputusan saringan');
  const project = select('Projek', screeningProjects);
  const year = select('Tahun', ['Semua tahun', ...screeningYears]);
  const metrics = ['Jumlah keputusan', 'Positif', 'Negatif', 'Invalid'];
  const measure = select('Ukuran', metrics);
  const type = select('Carta', ['Bar', 'Garis']);
  const form = clinicalFilters(view, project, year, measure, type);
  const context = node('p', undefined, 'clinical-result');
  view.append(context);
  const chart = chartBox(view);
  view.append(node('p', 'Liputan rekod demo. Carta merangkumi keputusan contoh dengan tarikh yang boleh digunakan. Rekod tanpa tarikh atau tanpa keputusan dikecualikan daripada carta. Tahun tertentu dipaparkan mengikut bulan.', 'clinical-note'));
  const counts = disclosure('Jadual angka dan kaedah kiraan');
  view.append(counts);
  const follow = panel('Panggilan susulan pertama bagi kes positif',
    'Carta ini mengikut projek dan tahun yang dipilih di atas. Rekod contoh dibahagikan kepada kes dengan tarikh panggilan dan tanpa tarikh panggilan.');
  const followSummary = node('p', undefined, 'clinical-result');
  follow.append(followSummary);
  const followChart = chartBox(follow);
  const followTable = disclosure('Jadual susulan dan sumber');
  follow.append(followTable);
  const links = node('div', undefined, 'source-links');
  const source = node('a', 'Helaian saringan demo');
  source.href = '#saringan-nota';
  const folder = node('a', 'Folder iFOBT demo');
  folder.href = '#ifobt-demo-sources';
  links.className = 'clinical-source-links source-links';
  links.append(source, folder);
  root.append(links);
  const dataSources = node('section', undefined, 'source-sections');
  dataSources.id = 'ifobt-demo-sources';
  const groups = [
    ['Rekod saringan', ['Saringan Demo A', 'Saringan Demo B', 'Saringan Demo C', 'Saringan Demo D']],
    ['Panggilan susulan', ['Daftar susulan contoh', 'Ringkasan panggilan demo', 'Status semakan demo']],
    ['Semakan data', ['Semakan rekod contoh', 'Ringkasan keputusan demo']],
    ['Sandaran dan nota teknikal', ['Sandaran demo', 'Nota kaedah demo']],
  ];
  groups.forEach(([label, entries], index) => {
    const list = node('ul');
    list.append(...entries.map(name => node('li', name)));
    const block = disclosure(label + ' · ' + entries.length + ' helaian demo', list);
    if (index === 0) block.open = true;
    dataSources.append(block);
  });
  root.append(dataSources);
  function update() {
    const projectIndex = project.control.selectedIndex;
    const yearIndex = year.control.selectedIndex;
    const period = yearIndex ? screeningYears[yearIndex - 1] : '2017–2026';
    const filter = screeningProjects[projectIndex] + ' · ' + period + ' · ';
    const data = screeningData(rows, projectIndex, yearIndex);
    const values = [data.totals, data.positives, data.negatives, data.invalid][measure.control.selectedIndex];
    const metric = metrics[measure.control.selectedIndex];
    context.textContent = filter + number.format(sum(data.totals)) + ' keputusan ('
      + number.format(sum(data.positives)) + ' positif, ' + number.format(sum(data.negatives))
      + ' negatif, ' + number.format(sum(data.invalid)) + ' invalid)';
    plot(chart, { labels: data.labels, series: [{ label: metric, values }],
      mode: type.control.selectedIndex ? 'line' : 'bar', legendPosition: 'none',
      exactAxis: true, levels: 4, barWidth: 27 });
    const method = node('p', 'Jumlah keputusan merangkumi keputusan positif, negatif dan invalid untuk tempoh yang sama.');
    method.id = 'saringan-nota';
    counts.replaceChildren(counts.firstChild, table(['Tempoh', ...metrics],
      data.labels.map((label, index) => [label, data.totals[index], data.positives[index], data.negatives[index], data.invalid[index]])), method);
    const called = data.positives.map((value, index) => Math.round(value * ([.11, .17, .45, .38, .72, .93, .89, .42, .15, .22][index % 10])));
    const waiting = data.positives.map((value, index) => value - called[index]);
    followSummary.textContent = filter + number.format(sum(data.positives)) + ' kes positif, '
      + number.format(sum(called)) + ' dengan tarikh panggilan dan ' + number.format(sum(waiting)) + ' tanpa tarikh panggilan';
    plot(followChart, { labels: data.labels, series: [{ label: 'Tarikh panggilan direkodkan', values: called },
      { label: 'Tiada tarikh panggilan yang boleh digunakan', values: waiting }], mode: 'stacked',
      legendPosition: 'before', exactAxis: true, levels: 4, barWidth: 27 });
    followTable.replaceChildren(followTable.firstChild, table(['Tempoh', 'Tarikh direkodkan', 'Tiada tarikh', 'Jumlah kes positif'],
      data.labels.map((label, index) => [label, called[index], waiting[index], data.positives[index]])));
  }
  form.addEventListener('change', update);
  update();
}

function retinaView(rows) {
  const view = panel('Trend ujian mengikut tarikh');
  const project = select('Kajian', retinaProjects);
  const year = select('Tahun', ['Semua tahun', ...retinaYears]);
  const month = select('Bulan', ['Semua bulan', ...months]);
  const form = clinicalFilters(view, project, year, month);
  const summary = node('p', undefined, 'clinical-result');
  view.append(summary);
  const chart = chartBox(view);
  const recordTable = disclosure('Jadual bilangan rekod ujian');
  view.append(recordTable);
  const coverage = panel('Liputan data dan sumber kajian');
  const ranges = ['Jan–Jun 2023', 'Sep 2021–Jul 2022', 'Feb 2025–Jul 2026', 'Mei–Dis 2026'];
  const totals = retinaData(rows, 0, 0, 0).coverage;
  coverage.append(table(['Kajian / sumber', 'Rekod ujian', 'Tarikh ujian dalam sumber'],
    retinaProjects.slice(1).map((label, index) => [label, totals[index], ranges[index]])));
  coverage.append(disclosure('Sasaran peserta dalam Indeks Subprojek TMC', table(['Kajian demo', 'Sasaran peserta contoh'],
    retinaProjects.slice(1).map((label, index) => [label, (index + 2) * 75]))));
  coverage.append(disclosure('Kaedah pengiraan',
    node('p', 'Angka demo dikumpulkan mengikut tahun, bulan atau hari. Sasaran peserta dan bilangan rekod ujian mewakili ukuran yang berbeza.')));
  function update() {
    const yearIndex = year.control.selectedIndex;
    month.control.disabled = yearIndex === 0;
    if (!yearIndex) month.control.selectedIndex = 0;
    const data = retinaData(rows, project.control.selectedIndex, yearIndex, month.control.selectedIndex);
    summary.textContent = number.format(sum(data.values)) + ' rekod ujian bagi pilihan ini';
    plot(chart, { labels: data.labels, series: [{ label: 'Rekod ujian', values: data.values }],
      mode: 'bar', grid: false, values: true, legendPosition: 'none', barWidth: 68 });
    recordTable.replaceChildren(recordTable.firstChild, table(['Tempoh', 'Rekod ujian'],
      data.labels.map((label, index) => [label, data.values[index]])));
  }
  form.addEventListener('change', update);
  update();
}

function dexaView(rows) {
  const view = panel('Statistik DEXA mengikut tahun');
  const project = select('Projek', dexaProjects);
  const form = clinicalFilters(view, project);
  const summary = node('p', undefined, 'clinical-result');
  view.append(summary);
  const chart = chartBox(view);
  const records = disclosure('Jadual statistik tahunan');
  view.append(records);
  const coverage = panel('Liputan data dan sumber kajian');
  const examples = ['Rekod contoh bagi lawatan susulan pertama. Angka mewakili sesi dalam dataset demo.',
    'Bilangan pemeriksaan demo mengikut tahun lawatan. Satu tahun boleh mengandungi beberapa siri pemeriksaan.',
    'Contoh pemeriksaan tambahan. Nilai sifar ditunjukkan apabila dataset demo mempunyai tahun tanpa pemeriksaan.'];
  const coverageList = node('ul', undefined, 'coverage-links');
  coverageList.append(...examples.map((text, index) => {
    const item = node('li');
    item.append(node('strong', dexaProjects[index + 1] + '. '), text);
    return item;
  }));
  coverage.append(coverageList);
  const values = dexaData(rows);
  const colors = [['#8e4618', 'copper'], ['#167260', 'key'], ['#405f9a', 'third']];
  function update() {
    const choice = project.control.selectedIndex;
    const selected = choice ? [choice - 1] : [0, 1, 2];
    const visible = dexaYears.map((_, index) => index).filter(index => selected.some(group => values[group][index] != null));
    const labels = visible.map(index => dexaYears[index]);
    const series = selected.map(group => ({
      label: dexaProjects[group + 1], values: visible.map(index => values[group][index]),
      color: colors[group][0], swatch: colors[group][1],
    }));
    summary.textContent = series.map(group => group.label + ' ' + number.format(sum(group.values.filter(value => value != null)))).join(' · ');
    plot(chart, { labels, series, mode: 'bar', grid: false,
      values: true, legendPosition: 'before', barWidth: 68 });
    records.replaceChildren(records.firstChild, table(['Tahun', ...series.map(group => group.label)],
      labels.map((label, index) => [label, ...series.map(group => group.values[index])])));
  }
  form.addEventListener('change', update);
  update();
}

function render() {
  const section = (draft ? state.draft : state.published).find(section => section.id === tab);
  const defaultTitle = { research: 'Research Subprojects', recruitment: 'Recruitment', ifobt: 'iFOBT', retina: 'Retina', dexa: 'DEXA' };
  document.getElementById('view-title').textContent = section.title === defaultTitle[tab] ? titles[tab] : section.title;
  document.body.dataset.view = tab;
  document.body.classList.toggle('clinical', ['ifobt', 'retina', 'dexa'].includes(tab));
  document.querySelector('.eyebrow').textContent = tab === 'research' ? 'The Malaysian Cohort · UMBI–UKM' : 'The Malaysian Cohort · UMBI';
  document.getElementById('view-sources').hidden = true;
  const context = {
    recruitment: 'Contoh rekod ' + demoYear + ' setakat ' + cutoff + ' Disember · ',
    ifobt: 'Pilih projek dan tahun untuk menyemak hasil saringan dan rekod susulan contoh. Helaian dan nota pengiraan demo tersedia di bawah. ',
    retina: 'Rekod ujian imbasan fundus contoh setakat ' + cutoff + ' Disember ' + demoYear + ' · ',
  };
  document.getElementById('view-context').textContent = (context[tab] ?? '') + (draft ? 'Pratonton draf · Data rekaan' : 'Demo · Data rekaan');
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
  else ({ ifobt: screeningView, retina: retinaView, dexa: dexaView })[tab](section.rows);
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
