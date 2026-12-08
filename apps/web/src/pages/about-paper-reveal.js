(() => {
  const section = document.querySelector('.home-page #about');
  if (!section) return;
  const panel = section.querySelector('.about-panel');
  const holder = section.querySelector('.founder-portrait-card');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const canvas = document.createElement('canvas');
  canvas.width = 800; canvas.height = 1000;
  canvas.setAttribute('role', 'img');
  canvas.setAttribute('aria-label', 'Baker sketch on paper unrolling downward');
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const image = new Image();
  const clamp = value => Math.max(0, Math.min(1, value));
  function draw(p) {
    ctx.setTransform(2, 0, 0, 2, 0, 0);
    ctx.clearRect(0, 0, 400, 500);
    const x = 45, y = 40, w = 310, h = 415;
    const edge = y + h * p;
    if (p > 0) {
      ctx.save();
      ctx.beginPath(); ctx.rect(x, y, w, h * p); ctx.clip();
      ctx.shadowColor = 'rgba(66,44,24,.18)'; ctx.shadowBlur = 10;
      ctx.drawImage(image, x, y, w, h);
      ctx.restore();
    }
    if (p >= 1) return;
    const r = 17 * Math.sqrt(1 - p) + 1;
    ctx.save();
    ctx.shadowColor = 'rgba(66,44,24,.28)'; ctx.shadowBlur = 12; ctx.shadowOffsetY = 9;
    const g = ctx.createLinearGradient(0, edge - r, 0, edge + r);
    g.addColorStop(0, '#b49a76'); g.addColorStop(.24, '#e1cbaa');
    g.addColorStop(.52, '#fff1d6'); g.addColorStop(.78, '#e4cdaa'); g.addColorStop(1, '#a98b64');
    ctx.fillStyle = g; ctx.beginPath(); ctx.roundRect(x - 2, edge - r, w + 4, r * 2, 3); ctx.fill();
    ctx.shadowColor = 'transparent';
    for (const side of [x - 2, x + w + 2]) {
      ctx.fillStyle = '#d7bd95'; ctx.beginPath(); ctx.ellipse(side, edge, r * .19, r, 0, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#9e8059'; ctx.lineWidth = .7; ctx.beginPath(); ctx.ellipse(side, edge, r * .1, r * .7, 0, 0, Math.PI * 2); ctx.stroke();
    }
    ctx.restore();
  }
  image.onload = () => {
    holder.append(canvas);
    section.classList.add('paper-ready', 'paper-visible');
    panel.classList.remove('reveal'); holder.classList.remove('reveal');
    let queued = false;
    function render() {
      queued = false;
      const rect = holder.getBoundingClientRect();
      const p = reduced.matches ? 1 : clamp((innerHeight * .85 - rect.top) / Math.max(1, Math.min(rect.height, innerHeight * .65)));
      draw(p);
      const textRect = panel.getBoundingClientRect();
      const textProgress = reduced.matches ? 1 : clamp((innerHeight * .85 - textRect.top) / Math.max(1, Math.min(textRect.height, innerHeight * .6)));
      [...panel.children].forEach((line, i) => {
        const t = reduced.matches ? 1 : clamp((textProgress - i * .07) / .55);
        line.style.clipPath = `inset(0 0 ${(1 - t) * 100}% 0)`;
        line.style.transform = `translateY(${-14 * (1 - t)}px)`;
        line.style.opacity = String(Math.min(1, t * 3));
      });
    }
    function schedule() { if (!queued) { queued = true; requestAnimationFrame(render); } }
    addEventListener('scroll', schedule, { passive: true });
    addEventListener('resize', schedule); reduced.addEventListener('change', schedule);
    render();
  };
  image.src = '/src/assets/about-deckled-portrait.png';
})();
