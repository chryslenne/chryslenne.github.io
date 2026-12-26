// Shows which part of the page you are in, and darkens the other cards a little.
// Without this script every card is simply shown.
{
  const root = document.documentElement, bar = document.querySelector('.top');
  const cards = [...document.querySelectorAll('.card')], n = cards.length;
  const where = document.createElement('div'), label = document.createElement('b'), title = document.createElement('span'), next = document.createElement('button');
  where.className = 'where';
  next.type = 'button';
  where.append(label, title, next);
  if (n > 1) bar.querySelector('.name').after(where);

  let places = [], barHeight = 0, current = -2, queued = false;
  // Positions are measured once and kept, so scrolling itself never has to measure the page.
  const measure = () => {
    barHeight = bar.offsetHeight;
    root.style.setProperty('--bar', barHeight + 'px');
    places = cards.map(c => { const r = c.getBoundingClientRect(); return [r.top + scrollY, r.bottom + scrollY]; });
    update();
  };
  const update = () => {
    queued = false;
    const middle = scrollY + (barHeight + innerHeight) / 2;
    const away = ([a, b]) => Math.max(a - middle, middle - b, 0);
    let best = 0;
    places.forEach((p, i) => { if (away(p) < away(places[best])) best = i; });
    if (scrollY < 40 && places[0][0] > middle) best = -1; // still at the title picture
    if (best === current) return;
    current = best;
    cards.forEach((c, i) => c.classList.toggle('on', i === best));
    document.body.classList.toggle('deep', best >= 0);
    label.textContent = best < 0 ? `${n} parts` : `${best + 1} of ${n}`;
    title.textContent = best < 0 ? '' : cards[best].dataset.spot;
    next.textContent = best < 0 ? 'Start' : best < n - 1 ? 'Next' : 'Back to top';
  };
  const go = i => {
    const [a, b] = places[i], room = innerHeight - barHeight;
    scrollTo({ top: b - a > room - 24 ? a - barHeight - 12 : (a + b) / 2 - barHeight - room / 2, behavior: 'instant' });
  };
  next.addEventListener('click', () => current < n - 1 ? go(current + 1) : scrollTo({ top: 0, behavior: 'instant' }));
  root.classList.add('js');
  addEventListener('scroll', () => { if (!queued) { queued = true; requestAnimationFrame(update); } }, { passive: true });
  addEventListener('resize', measure);
  new ResizeObserver(measure).observe(document.body);
  measure();
}
