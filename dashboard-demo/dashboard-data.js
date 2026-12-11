export const months = ['Januari', 'Februari', 'Mac', 'April', 'Mei', 'Jun',
  'Julai', 'Ogos', 'September', 'Oktober', 'November', 'Disember'];
export const shortMonths = ['Jan', 'Feb', 'Mac', 'Apr', 'Mei', 'Jun', 'Jul', 'Ogos', 'Sept', 'Okt', 'Nov', 'Dis'];
export const demoYear = 2026;
export const cutoff = 8;
export const goal = 4800;
export const categories = ['Semua kategori', 'TMC', 'MSB', 'Retina', 'DXA', 'UWC', 'HeDIMS'];
export const number = new Intl.NumberFormat('ms-MY');
export const sum = values => values.reduce((total, value) => total + value, 0);

const monthlyPace = [18, 12, 14, 15, 14, 20, 19, 16, 19, 20, 17, 13];
const decemberPace = [18, 14, 6, 7, 0, 0, 13, 12];
const novemberReview = new Map([[3, 2], [10, 3], [17, 1], [24, 4]]);

export const recruitment = Array.from({ length: 365 }, (_, index) => {
  const date = new Date(Date.UTC(demoYear, 0, index + 1));
  const month = date.getUTCMonth();
  const day = date.getUTCDate();
  const eligible = month < 11 || day <= cutoff;
  const working = date.getUTCDay() > 0 && date.getUTCDay() < 6;
  const total = eligible && working ? (month === 11 ? decemberPace[day - 1] : monthlyPace[month] + index % 7 - 3) : 0;
  const weights = [
    52 + month % 4 * 3,
    12 + (month >= 8 ? 10 : month % 4),
    6 + (month % 5 === 0 ? 10 : month % 3),
    3 + month % 3,
    4 + (month % 6 === 0 ? 12 : month % 4),
    3 + (month % 5) * 2,
  ];
  const weight = sum(weights);
  let distributed = 0;
  const counts = weights.map(part => {
    const previous = Math.round(total * distributed / weight);
    distributed += part;
    return Math.round(total * distributed / weight) - previous;
  });
  return { month, day, eligible, counts, correction: month === 10 ? (novemberReview.get(day) ?? 0) : 0 };
});

export function dailyCount(day, category = 0) {
  return category ? day.counts[category - 1] : sum(day.counts);
}

export function monthTotals(category = 0) {
  return months.map((_, index) => sum(recruitment.filter(day => day.month === index)
    .map(day => dailyCount(day, category) + (category <= 1 ? day.correction : 0))));
}

export const clinicalYears = ['Semua tahun', '2024', '2025', '2026'];
export const screeningYears = Array.from({ length: 10 }, (_, index) => String(2017 + index));
export const retinaYears = ['2021', '2022', '2023', '2025', '2026'];
export const dexaYears = ['2017', '2020', '2021', '2022', '2023', '2025', '2026'];
export const screeningProjects = ['Keseluruhan', 'Saringan Demo A', 'Saringan Demo B', 'Saringan Demo C', 'Saringan Demo D'];
export const retinaProjects = ['Semua kajian', 'Kajian Retina A', 'Kajian Retina B', 'Kajian Retina C', 'Kajian Retina D'];
export const dexaProjects = ['Keseluruhan', 'Kohort Imbasan Demo', 'Kajian Kepadatan Demo', 'Susulan Tulang Demo'];

const multiplier = rows => sum(rows.map(row => row[1] ?? 0));

function distribute(total, parts) {
  const weights = Array.from({ length: parts }, (_, index) => (index * 11 + 3) % 9 + 1);
  const totalWeight = sum(weights);
  let accumulated = 0;
  return weights.map(weight => {
    const before = Math.round(total * accumulated / totalWeight);
    accumulated += weight;
    return Math.round(total * accumulated / totalWeight) - before;
  });
}

export function screeningData(rows, project, year) {
  const weight = project ? [1, .57, .19, .15, .09][project] : 1;
  const yearly = [36, 46, 71, 24, 19, 64, 54, 14, 6, 11]
    .map(count => Math.round(count * multiplier(rows) * weight));
  const totals = year ? distribute(yearly[year - 1], 12) : yearly;
  const positives = totals.map((count, index) => Math.floor(count * (.16 + index % 4 * .025)));
  const invalid = totals.map((count, index) => Math.floor(count * (.003 + index % 3 * .002)));
  const negatives = totals.map((count, index) => count - positives[index] - invalid[index]);
  return { labels: year ? shortMonths : screeningYears, totals, positives, negatives, invalid };
}

export function retinaData(rows, project, year, month) {
  const baseline = multiplier(rows);
  const groups = [[0, 0, 9, 0, 0], [24, 10, 0, 0, 0], [0, 0, 0, 12, 11], [0, 0, 0, 0, 7]];
  const totalsByProject = groups.map(group => group.map(count => Math.round(count * baseline)));
  const yearly = project ? totalsByProject[project - 1] : retinaYears.map((_, index) => sum(totalsByProject.map(group => group[index])));
  const monthly = year ? distribute(yearly[year - 1], 12) : [];
  const days = month ? new Date(Date.UTC(Number(retinaYears[year - 1]), month, 0)).getUTCDate() : 0;
  const values = month ? distribute(monthly[month - 1], days) : year ? monthly : yearly;
  const labels = month ? values.map((_, index) => String(index + 1)) : year ? shortMonths : retinaYears;
  return { values, labels, coverage: totalsByProject.map(sum) };
}

export function dexaData(rows) {
  const fixedYears = [
    [65, null, null, null, null, null, null],
    [null, 18, 112, 148, 51, null, null],
    [null, null, null, null, null, 0, 4],
  ];
  const baseline = multiplier(rows);
  return fixedYears.map(group => group.map(count => count == null ? null : Math.round(count * baseline)));
}
