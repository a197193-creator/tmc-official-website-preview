export const months = ['Januari', 'Februari', 'Mac', 'April', 'Mei', 'Jun',
  'Julai', 'Ogos', 'September', 'Oktober', 'November', 'Disember'];
export const shortMonths = ['Jan', 'Feb', 'Mac', 'Apr', 'Mei', 'Jun', 'Jul', 'Ogos', 'Sept', 'Okt', 'Nov', 'Dis'];
export const demoYear = 2026;
export const cutoff = 9;
export const goal = 4800;
export const categories = ['Semua kategori', 'Kumpulan A', 'Kumpulan B', 'Kumpulan C', 'Kumpulan D', 'Kumpulan E', 'Kumpulan F'];
export const number = new Intl.NumberFormat('ms-MY');
export const sum = values => values.reduce((total, value) => total + value, 0);

export const recruitment = Array.from({ length: 365 }, (_, index) => {
  const date = new Date(Date.UTC(demoYear, 0, index + 1));
  const month = date.getUTCMonth();
  const day = date.getUTCDate();
  const eligible = month < 11 || day <= cutoff;
  const working = date.getUTCDay() > 0 && date.getUTCDay() < 6;
  const counts = categories.slice(1).map((_, column) =>
    eligible && working ? (index * (column + 2) + month * 7 + column * 3) % 5 + (column < 3 ? 1 : 0) : 0);
  return { index, month, day, eligible, counts };
});

export function dailyCount(day, category = 0) {
  return category ? day.counts[category - 1] : sum(day.counts);
}

export function monthTotals(category = 0) {
  return months.map((_, index) => sum(recruitment.filter(day => day.month === index).map(day => dailyCount(day, category))));
}

export const clinicalProjects = ['Semua projek', 'Projek Demo A', 'Projek Demo B', 'Projek Demo C'];
export const clinicalYears = ['Semua tahun', '2024', '2025', '2026'];

export function clinicalSeries(tab, rows, project, year, month) {
  const baseline = sum(rows.map(row => row[1] ?? 0));
  const weight = project ? (5 - project) / 8 : 1;
  const yearFactor = year ? (6 + year) / 9 : 1;
  const count = tab === 'dexa' ? 6 : month ? 4 : 12;
  return Array.from({ length: count }, (_, index) => Math.round(
    baseline * weight * yearFactor * (tab === 'dexa' ? 1.15 : .75)
      * (.8 + ((index * 13 + month * 7 + project) % 12) / 20)
  ));
}
