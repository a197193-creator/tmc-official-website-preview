import { number } from './dashboard-data.js';

const colors = ['#096452', '#a76229', '#4b69a1'];
const instances = new WeakMap();

export function plot(box, { labels, series, mode = 'line', max, onPick }) {
  instances.get(box)?.disconnect();
  const canvas = document.createElement('canvas');
  canvas.tabIndex = 0;
  canvas.setAttribute('aria-label', 'Carta. Gunakan kekunci anak panah untuk menyemak nilai.');
  const tooltip = document.createElement('output');
  tooltip.hidden = true;
  const legend = document.createElement('ul');
  legend.className = 'legend';
  for (const [index, item] of series.entries()) {
    const key = document.createElement('li');
    const swatch = document.createElement('span');
    if (item.guide) swatch.className = 'guide';
    else if (index > 0) swatch.className = index === 1 ? 'secondary' : 'third';
    key.append(swatch, item.label);
    legend.append(key);
  }
  box.replaceChildren(canvas, tooltip, legend);
  const ctx = canvas.getContext('2d');
  let cursor = null;
  let left = 58;
  let width = 0;
  const peak = Math.max(max ?? 0, 1, ...series.flatMap(item => item.values));
  const step = peak > 10 ? Math.ceil(peak / (5 * 10 ** Math.floor(Math.log10(peak / 5)))) * 10 ** Math.floor(Math.log10(peak / 5)) : Math.max(1, Math.ceil(peak / 5));
  const upper = step * 5;
  const x = index => left + (mode === 'bar' ? width * (index + .5) / labels.length : width * index / Math.max(1, labels.length - 1));
  const seriesX = (item, index) => item.positions ? left + item.positions[index] * width : x(index);

  function draw() {
    const size = canvas.getBoundingClientRect();
    if (!size.width || !size.height) return;
    const scale = window.devicePixelRatio || 1;
    canvas.width = Math.round(size.width * scale);
    canvas.height = Math.round(size.height * scale);
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
    left = size.width < 480 ? 39 : 58;
    width = size.width - left - 14;
    const top = 13;
    const bottom = size.height - 29;
    const y = value => bottom - (bottom - top) * value / upper;
    ctx.font = (size.width < 480 ? '10' : '12') + 'px system-ui, sans-serif';
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    for (let index = 0; index <= 5; index++) {
      const value = index * step;
      ctx.strokeStyle = '#dce7e9';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(left, y(value));
      ctx.lineTo(left + width, y(value));
      ctx.stroke();
      ctx.fillStyle = '#3a556a';
      ctx.fillText(number.format(value), left - 7, y(value));
    }
    ctx.textAlign = 'center';
    const interval = Math.max(1, Math.ceil(labels.length / (size.width < 480 ? 6 : 14)));
    labels.forEach((label, index) => {
      if (index % interval === 0 || index === labels.length - 1) ctx.fillText(label, x(index), bottom + 16);
    });
    series.forEach((item, s) => {
      const color = colors[s % colors.length];
      ctx.strokeStyle = color;
      ctx.fillStyle = color;
      ctx.lineWidth = item.guide ? 2 : 3;
      ctx.setLineDash(item.guide ? [6, 5] : []);
      if (mode === 'bar') {
        const bar = Math.max(1, Math.min(24, width / labels.length / (series.length + 1)));
        item.values.forEach((value, index) => ctx.fillRect(x(index) + (s - series.length / 2) * bar, y(value), bar - .5, bottom - y(value)));
      } else {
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
      }
      ctx.setLineDash([]);
    });
  }

  function point(index) {
    cursor = Math.max(0, Math.min(labels.length - 1, index));
    tooltip.textContent = [labels[cursor], ...series.map(item => item.label + ' · ' + number.format(item.values[cursor]))].filter(Boolean).join('\n');
    tooltip.hidden = false;
    draw();
  }
  const hide = () => { cursor = null; tooltip.hidden = true; draw(); };
  canvas.addEventListener('pointermove', event => {
    const ratio = (event.clientX - canvas.getBoundingClientRect().left - left) / width;
    point(mode === 'bar' ? Math.floor(ratio * labels.length) : Math.round(ratio * (labels.length - 1)));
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
