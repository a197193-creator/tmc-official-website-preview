import { number } from './dashboard-data.js';

const colors = ['#096452', '#a76229', '#4b69a1', '#725096', '#277c89', '#a64165'];
const instances = new WeakMap();

export function plot(box, { labels, series, mode = 'line', max, onPick, grid = true,
  values = false, legendPosition = 'after', barWidth = 24, levels = 5, exactAxis = false, highlight,
  tickPositions, missingDots = false }) {
  instances.get(box)?.disconnect();
  const canvas = document.createElement('canvas');
  canvas.tabIndex = 0;
  canvas.setAttribute('aria-label', 'Carta. Gunakan kekunci anak panah untuk menyemak nilai.');
  const tooltip = document.createElement('output');
  tooltip.hidden = true;
  const legend = document.createElement('ul');
  legend.className = 'legend';
  const barMode = mode === 'bar' || mode === 'stacked';
  const colorFor = (item, index) => item.color ?? colors[index % colors.length];
  for (const [index, item] of series.entries()) {
    const key = document.createElement('li');
    const swatch = document.createElement('span');
    if (item.guide) swatch.className = 'guide';
    else if (item.swatch) swatch.className = item.swatch;
    else if (index > 2) swatch.className = 'swatch-' + index;
    else if (index > 0) swatch.className = index === 1 ? 'secondary' : 'third';
    key.append(swatch, item.label);
    legend.append(key);
  }
  const visibleLegend = legendPosition === 'none' ? [] : [legend];
  box.replaceChildren(...(legendPosition === 'before' ? visibleLegend : []), canvas, tooltip,
    ...(legendPosition === 'after' ? visibleLegend : []));
  const ctx = canvas.getContext('2d');
  let cursor = null;
  let left = 58;
  let width = 0;
  const totals = labels.map((_, index) => series.reduce((total, item) => total + (item.values[index] ?? 0), 0));
  const peak = Math.max(max ?? 0, 1, ...(mode === 'stacked' ? totals : series.flatMap(item => item.values)));
  const unit = 10 ** Math.floor(Math.log10(peak / levels));
  const step = exactAxis ? Math.max(1, peak / levels)
    : peak > 10 ? Math.ceil(peak / (levels * unit)) * unit : Math.max(1, Math.ceil(peak / levels));
  const upper = grid ? step * levels : peak * 1.12;
  const x = index => left + (barMode ? width * (index + .5) / labels.length : width * index / Math.max(1, labels.length - 1));
  const seriesX = (item, index) => item.positions ? left + item.positions[index] * width : x(index);

  function draw() {
    const size = canvas.getBoundingClientRect();
    if (!size.width || !size.height) return;
    const scale = window.devicePixelRatio || 1;
    canvas.width = Math.round(size.width * scale);
    canvas.height = Math.round(size.height * scale);
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
    left = grid ? (size.width < 480 ? 39 : 58) : 0;
    width = size.width - left - 14;
    const top = grid ? (exactAxis ? 35 : 13) : 7;
    const bottom = size.height - (grid ? 29 : 23);
    const y = value => bottom - (bottom - top) * value / upper;
    ctx.font = (size.width < 480 ? '10' : '12') + 'px system-ui, sans-serif';
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    if (Number.isInteger(highlight)) {
      const band = width / labels.length;
      ctx.fillStyle = '#e5f3ed';
      ctx.fillRect(x(highlight) - band / 2, top, band, bottom - top + 24);
    }
    for (let index = 0; grid && index <= levels; index++) {
      const value = index * step;
      ctx.strokeStyle = '#dce7e9';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(left, y(value));
      ctx.lineTo(left + width, y(value));
      ctx.stroke();
      ctx.fillStyle = '#3a556a';
      ctx.fillText(number.format(Math.round(value)), left - 7, y(value));
    }
    ctx.fillStyle = '#3a556a';
    ctx.textAlign = 'center';
    const interval = Math.max(1, Math.ceil(labels.filter(Boolean).length / (size.width < 480 ? 7 : 24)));
    labels.forEach((label, index) => {
      const tickX = tickPositions ? left + tickPositions[index] * width : x(index);
      if (index % interval === 0 || index === labels.length - 1) ctx.fillText(label, tickX, bottom + 16);
    });
    if (barMode) {
      for (const [index] of labels.entries()) {
        const bars = series.map((item, position) => ({ item, position, value: item.values[index] }))
          .filter(bar => bar.value != null);
        const count = mode === 'stacked' ? 1 : Math.max(1, bars.length);
        const bar = Math.max(1, Math.min(barWidth, width / labels.length * .72 / count));
        let accumulated = 0;
        for (const [slot, entry] of bars.entries()) {
          const offset = mode === 'stacked' ? 0 : slot;
          const from = mode === 'stacked' ? accumulated : 0;
          const to = from + entry.value;
          const center = x(index) + (offset - (count - 1) / 2) * bar;
          const height = Math.max(grid ? 0 : 1.5, y(from) - y(to));
          ctx.fillStyle = colorFor(entry.item, entry.position);
          ctx.beginPath();
          if (missingDots && entry.value === 0) {
            ctx.strokeStyle = '#6a8b99';
            ctx.lineWidth = 1;
            ctx.arc(center, bottom - 4, 3.5, 0, Math.PI * 2);
            ctx.stroke();
          } else {
            const radius = mode === 'stacked' || height < 5 ? 0 : 2;
            ctx.roundRect(center - bar / 2, y(from) - height, bar - .5, height, [radius, radius, 0, 0]);
            ctx.fill();
          }
          if (values && mode !== 'stacked') {
            ctx.fillStyle = '#103530';
            ctx.fillText(number.format(entry.value), center, y(to) - 11);
          }
          accumulated = to;
        }
        if (values && mode === 'stacked') {
          ctx.fillStyle = '#3a556a';
          ctx.fillText(number.format(accumulated), x(index), y(accumulated) - 10);
        }
      }
      return;
    }
    series.forEach((item, s) => {
      const color = colorFor(item, s);
      ctx.strokeStyle = color;
      ctx.fillStyle = color;
      ctx.lineWidth = item.guide ? 2 : 3;
      ctx.setLineDash(item.guide ? [6, 5] : []);
      ctx.beginPath();
      item.values.forEach((value, index) => {
        if (index === 0) ctx.moveTo(seriesX(item, index), y(value));
        else ctx.lineTo(seriesX(item, index), y(value));
      });
      ctx.stroke();
      if (!item.guide) item.values.forEach((value, index) => {
        ctx.beginPath();
        ctx.arc(seriesX(item, index), y(value), index === cursor ? 5.5 : 3.4, 0, Math.PI * 2);
        ctx.fill();
      });
      ctx.setLineDash([]);
    });
  }

  function point(index) {
    cursor = Math.max(0, Math.min(labels.length - 1, index));
    tooltip.textContent = [labels[cursor], ...series.filter(item => item.values[cursor] != null)
      .map(item => item.label + ' · ' + number.format(item.values[cursor]))].filter(Boolean).join('\n');
    tooltip.hidden = false;
    draw();
  }
  const hide = () => { cursor = null; tooltip.hidden = true; draw(); };
  canvas.addEventListener('pointermove', event => {
    const ratio = (event.clientX - canvas.getBoundingClientRect().left - left) / width;
    point(barMode ? Math.floor(ratio * labels.length) : Math.round(ratio * (labels.length - 1)));
  });
  canvas.addEventListener('pointerleave', hide);
  canvas.addEventListener('blur', hide);
  canvas.addEventListener('click', () => { if (cursor !== null) onPick?.(cursor); });
  canvas.addEventListener('keydown', event => {
    if (['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) {
      event.preventDefault();
      const next = { ArrowLeft: (cursor ?? 0) - 1, ArrowRight: (cursor ?? -1) + 1, Home: 0, End: labels.length - 1 };
      point(next[event.key]);
    } else if (event.key === 'Enter' && cursor !== null) {
      event.preventDefault();
      onPick?.(cursor);
    }
  });
  const observer = new ResizeObserver(draw);
  observer.observe(canvas);
  instances.set(box, observer);
  draw();
}
