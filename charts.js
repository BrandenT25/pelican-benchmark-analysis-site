// Computes stats client-side from data.js and renders all charts/tables.
// Grayscale palette to match the page's black-and-white style.
(function () {
  const COLORS = {
    black: '#000000',
    dark: '#333333',
    mid: '#777777',
    light: '#aaaaaa',
    fill: 'rgba(0,0,0,0.08)'
  };

  function mean(arr) { return arr.reduce((a, b) => a + b, 0) / arr.length; }
  function median(arr) {
    const s = [...arr].sort((a, b) => a - b);
    const n = s.length;
    return n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2;
  }
  function stdev(arr) {
    const m = mean(arr);
    const v = arr.reduce((a, b) => a + (b - m) ** 2, 0) / (arr.length - 1);
    return Math.sqrt(v);
  }
  function cov(arr) { return stdev(arr) / mean(arr); }
  function fmt(n, d = 3) { return n.toFixed(d); }

  Chart.defaults.font.family = "Georgia, 'Times New Roman', serif";
  Chart.defaults.color = '#000000';
  Chart.defaults.borderColor = '#dddddd';

  // ---------- Benchmark 1 stats ----------
  const b1 = DATA.b1;
  const b1Conditions = [
    { key: 'local', label: 'Local (Lustre)' },
    { key: 'cold', label: 'Pelican Cold Cache' },
    { key: 'warm', label: 'Pelican Warm Cache' }
  ];
  const b1StatsEl = document.getElementById('b1-stats');
  b1Conditions.forEach(c => {
    const arr = b1[c.key];
    const card = document.createElement('div');
    card.className = 'stat-card';
    card.innerHTML = `<div class="label">${c.label}</div>
      <div class="value">${fmt(mean(arr))}s &plusmn; ${fmt(stdev(arr))}s</div>
      <div class="label">CoV ${fmt(cov(arr), 2)} &middot; median ${fmt(median(arr))}s</div>`;
    b1StatsEl.appendChild(card);
  });

  // Fig 1: line chart, all three conditions, run order
  new Chart(document.getElementById('b1-lines'), {
    type: 'line',
    data: {
      labels: b1.local.map((_, i) => i + 1),
      datasets: [
        { label: 'Local', data: b1.local, borderColor: COLORS.light, backgroundColor: COLORS.light, borderWidth: 1.5, pointRadius: 0 },
        { label: 'Pelican Cold', data: b1.cold, borderColor: COLORS.black, backgroundColor: COLORS.black, borderWidth: 1.5, pointRadius: 0 },
        { label: 'Pelican Warm', data: b1.warm, borderColor: COLORS.mid, backgroundColor: COLORS.mid, borderWidth: 1.5, pointRadius: 0 }
      ]
    },
    options: {
      responsive: true,
      scales: {
        x: { title: { display: true, text: 'Run #' } },
        y: { title: { display: true, text: 'TTFB (seconds)' } }
      }
    }
  });

  // Fig 2: histogram of cold cache
  (function () {
    const cold = [...b1.cold].sort((a, b) => a - b);
    const mn = cold[0], mx = cold[cold.length - 1];
    const nBins = 5;
    const width = (mx - mn) / nBins;
    const counts = new Array(nBins).fill(0);
    cold.forEach(v => {
      const idx = Math.min(Math.floor((v - mn) / width), nBins - 1);
      counts[idx]++;
    });
    const labels = counts.map((_, i) => `${fmt(mn + i * width, 2)}–${fmt(mn + (i + 1) * width, 2)}s`);
    new Chart(document.getElementById('b1-hist'), {
      type: 'bar',
      data: {
        labels,
        datasets: [{
          label: 'Runs',
          data: counts,
          backgroundColor: COLORS.dark
        }]
      },
      options: {
        responsive: true,
        plugins: { legend: { display: false } },
        scales: {
          x: { title: { display: true, text: 'TTFB bin' } },
          y: { title: { display: true, text: '# of runs' }, beginAtZero: true }
        }
      }
    });
  })();

  // ---------- Benchmark 2 stats ----------
  const b2 = DATA.b2;
  const localTotal = b2.localStream.map(r => r[0]);
  const pelicanTotal = b2.pelicanStream.map(r => r[0]);
  const downloadFirst = b2.downloadFirst;

  const b2StatsEl = document.getElementById('b2-stats');
  [
    { label: 'Local Streaming', arr: localTotal },
    { label: 'Pelican Streaming', arr: pelicanTotal },
    { label: 'Download-First (Local)', arr: downloadFirst }
  ].forEach(c => {
    const card = document.createElement('div');
    card.className = 'stat-card';
    card.innerHTML = `<div class="label">${c.label}</div>
      <div class="value">${fmt(mean(c.arr))}s &plusmn; ${fmt(stdev(c.arr))}s</div>
      <div class="label">CoV ${fmt(cov(c.arr), 2)} &middot; median ${fmt(median(c.arr))}s</div>`;
    b2StatsEl.appendChild(card);
  });

  // Fig 3: local vs pelican streaming, run order
  new Chart(document.getElementById('b2-lines'), {
    type: 'line',
    data: {
      labels: localTotal.map((_, i) => i + 1),
      datasets: [
        { label: 'Local Streaming', data: localTotal, borderColor: COLORS.light, backgroundColor: COLORS.light, borderWidth: 1.5, pointRadius: 0 },
        { label: 'Pelican Streaming', data: pelicanTotal, borderColor: COLORS.black, backgroundColor: COLORS.black, borderWidth: 1.5, pointRadius: 0 }
      ]
    },
    options: {
      responsive: true,
      scales: {
        x: { title: { display: true, text: 'Run #' } },
        y: { title: { display: true, text: 'Total time (seconds)' } }
      }
    }
  });

  // ---------- Cluster analysis ----------
  const sortedIdx = pelicanTotal.map((v, i) => i).sort((a, b) => pelicanTotal[a] - pelicanTotal[b]);
  const sortedVals = sortedIdx.map(i => pelicanTotal[i]);
  let gapIdx = 0, gapSize = 0;
  for (let i = 0; i < sortedVals.length - 1; i++) {
    const g = sortedVals[i + 1] - sortedVals[i];
    if (g > gapSize) { gapSize = g; gapIdx = i; }
  }
  const boundary = { lo: sortedVals[gapIdx], hi: sortedVals[gapIdx + 1] };
  const fastVals = sortedVals.slice(0, gapIdx + 1);
  const slowVals = sortedVals.slice(gapIdx + 1);

  // run-order split (confirmed to align with sorted split at n=30)
  const fastRows = b2.pelicanStream.slice(0, fastVals.length);
  const slowRows = b2.pelicanStream.slice(fastVals.length);
  const fastCompute = mean(fastRows.map(r => r[1]));
  const slowCompute = mean(slowRows.map(r => r[1]));
  const fastStream = mean(fastRows.map(r => r[2]));
  const slowStream = mean(slowRows.map(r => r[2]));

  const clusterStatsEl = document.getElementById('cluster-stats');
  [
    { label: 'Fast cluster', n: fastVals.length, m: mean(fastVals) },
    { label: 'Slow cluster', n: slowVals.length, m: mean(slowVals) },
    { label: 'Gap (boundary)', n: null, m: null, custom: `${fmt(boundary.lo)}s – ${fmt(boundary.hi)}s` }
  ].forEach(c => {
    const card = document.createElement('div');
    card.className = 'stat-card';
    const valueHtml = c.custom ? c.custom : `${fmt(c.m)}s`;
    const subHtml = c.n ? `n = ${c.n} runs` : 'no runs fall in this range';
    card.innerHTML = `<div class="label">${c.label}</div><div class="value">${valueHtml}</div><div class="label">${subHtml}</div>`;
    clusterStatsEl.appendChild(card);
  });

  // Fig 4: sorted pelican runs
  new Chart(document.getElementById('b2-sorted'), {
    type: 'bar',
    data: {
      labels: sortedVals.map((_, i) => i + 1),
      datasets: [{
        label: 'Total time (sorted)',
        data: sortedVals,
        backgroundColor: sortedVals.map((v, i) => (i <= gapIdx ? COLORS.mid : COLORS.black))
      }]
    },
    options: {
      responsive: true,
      plugins: { legend: { display: false } },
      scales: {
        x: { title: { display: true, text: 'Rank (sorted by total time)' } },
        y: { title: { display: true, text: 'Total time (seconds)' } }
      }
    }
  });

  // Fig 5: run order (unsorted) pelican runs
  new Chart(document.getElementById('b2-runorder'), {
    type: 'bar',
    data: {
      labels: pelicanTotal.map((_, i) => i + 1),
      datasets: [{
        label: 'Total time (run order)',
        data: pelicanTotal,
        backgroundColor: pelicanTotal.map((_, i) => (i < fastVals.length ? COLORS.mid : COLORS.black))
      }]
    },
    options: {
      responsive: true,
      plugins: { legend: { display: false } },
      scales: {
        x: { title: { display: true, text: 'Run # (original order)' } },
        y: { title: { display: true, text: 'Total time (seconds)' } }
      }
    }
  });

  // Fig 6: compute vs stream breakdown
  new Chart(document.getElementById('b2-breakdown'), {
    type: 'bar',
    data: {
      labels: ['Fast cluster', 'Slow cluster'],
      datasets: [
        { label: 'Compute time', data: [fastCompute, slowCompute], backgroundColor: COLORS.light },
        { label: 'Stream time', data: [fastStream, slowStream], backgroundColor: COLORS.black }
      ]
    },
    options: {
      responsive: true,
      scales: {
        x: { stacked: true },
        y: { stacked: true, title: { display: true, text: 'Average time (seconds)' } }
      }
    }
  });
})();
