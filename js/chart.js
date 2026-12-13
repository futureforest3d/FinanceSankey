/* FinanceSankey — small line chart of end-of-year balances (timeline tab). */
window.FS = window.FS || {};

(function () {
  const money = (v) => '$' + Math.round(v).toLocaleString('en-CA');
  const short = (v) => {
    const a = Math.abs(v);
    if (a >= 1e6) return '$' + (v / 1e6).toFixed(1) + 'M';
    if (a >= 1e3) return '$' + Math.round(v / 1e3) + 'k';
    return '$' + Math.round(v);
  };

  // series: [{name, color, dash, values:[...]}], labels: [year,...]
  function lineChart(container, labels, series) {
    container.innerHTML = '';
    const W = Math.max(560, container.clientWidth || 800), H = 280;
    const m = { l: 64, r: 16, t: 12, b: 28 };
    const all = series.flatMap((s) => s.values);
    let max = Math.max(0, ...all), min = Math.min(0, ...all);
    if (max === min) max = min + 1;
    const nice = (v) => { const p = Math.pow(10, Math.floor(Math.log10(Math.abs(v) || 1))); return Math.ceil(v / p) * p; };
    max = nice(max);
    const x = (i) => m.l + (labels.length === 1 ? (W - m.l - m.r) / 2 : i * (W - m.l - m.r) / (labels.length - 1));
    const y = (v) => m.t + (max - v) * (H - m.t - m.b) / (max - min);
    const NS = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`); svg.setAttribute('width', '100%'); svg.setAttribute('class', 'linechart');
    const el = (tag, attrs, text) => { const e = document.createElementNS(NS, tag); Object.entries(attrs).forEach(([k, v]) => e.setAttribute(k, v)); if (text != null) e.textContent = text; svg.appendChild(e); return e; };

    for (let i = 0; i <= 4; i++) {
      const v = min + (max - min) * i / 4;
      el('line', { x1: m.l, x2: W - m.r, y1: y(v), y2: y(v), class: 'grid' });
      el('text', { x: m.l - 8, y: y(v), dy: '0.35em', 'text-anchor': 'end', class: 'axis' }, short(v));
    }
    labels.forEach((lab, i) => el('text', { x: x(i), y: H - 8, 'text-anchor': 'middle', class: 'axis' }, lab));

    series.forEach((s) => {
      const d = s.values.map((v, i) => `${i ? 'L' : 'M'}${x(i)},${y(v)}`).join(' ');
      el('path', { d, fill: 'none', stroke: s.color, 'stroke-width': 2, 'stroke-dasharray': s.dash ? '5 4' : 'none' });
      s.values.forEach((v, i) => el('circle', { cx: x(i), cy: y(v), r: 4, fill: s.color, stroke: 'var(--surface)', 'stroke-width': 2 }));
    });

    // hover layer
    const tip = document.createElement('div'); tip.className = 'tooltip'; tip.hidden = true;
    const cross = el('line', { y1: m.t, y2: H - m.b, class: 'cross', visibility: 'hidden' });
    const hit = el('rect', { x: m.l, y: m.t, width: W - m.l - m.r, height: H - m.t - m.b, fill: 'transparent' });
    hit.addEventListener('mousemove', (ev) => {
      const r = svg.getBoundingClientRect();
      const px = (ev.clientX - r.left) * W / r.width;
      let best = 0; labels.forEach((_, i) => { if (Math.abs(x(i) - px) < Math.abs(x(best) - px)) best = i; });
      cross.setAttribute('x1', x(best)); cross.setAttribute('x2', x(best)); cross.setAttribute('visibility', 'visible');
      tip.hidden = false;
      tip.innerHTML = `<b>${labels[best]}</b>` + series.map((s) => `<div><i style="background:${s.color}"></i>${s.name}<span>${money(s.values[best])}</span></div>`).join('');
      const left = x(best) * r.width / W;
      tip.style.left = Math.min(left + 12, r.width - 230) + 'px';
      tip.style.top = '8px';
    });
    hit.addEventListener('mouseleave', () => { tip.hidden = true; cross.setAttribute('visibility', 'hidden'); });

    const legend = document.createElement('div'); legend.className = 'legend';
    legend.innerHTML = series.map((s) => `<span><i style="background:${s.color}${s.dash ? ';opacity:.6' : ''}"></i>${s.name}</span>`).join('');
    const wrap = document.createElement('div'); wrap.className = 'chartwrap';
    wrap.appendChild(svg); wrap.appendChild(tip);
    container.appendChild(legend); container.appendChild(wrap);
  }

  FS.chart = { lineChart };
})();
