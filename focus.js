// Puts the card nearest the middle of the window in focus. Without this script every card is simply shown.
{
  const root = document.documentElement, bar = document.querySelector('.top');
  const cards = [...document.querySelectorAll('.card')], hero = document.querySelector('.hero');
  const stops = hero ? [hero, ...cards] : cards;
  const spots = document.createElement('div');
  spots.className = 'spots';
  spots.setAttribute('role', 'navigation');
  spots.setAttribute('aria-label', 'Sections');
  const links = stops.map(s => {
    const a = document.createElement('a'), label = document.createElement('span');
    label.textContent = s.dataset.spot;
    a.href = '#' + s.id;
    a.append(label);
    spots.append(a);
    return a;
  });
  if (stops.length > 1) document.body.append(spots);

  // Short cards go to the middle of the window, tall ones start under the menu.
  const go = s => s.scrollIntoView({ block: s === hero || s.classList.contains('tall') ? 'start' : 'center' });
  spots.addEventListener('click', e => {
    const i = links.indexOf(e.target.closest('a'));
    if (i < 0 || e.ctrlKey || e.metaKey || e.shiftKey) return;
    e.preventDefault();
    history.replaceState(null, '', links[i].hash);
    go(stops[i]);
  });

  let current = -1, queued = false;
  const update = () => {
    queued = false;
    const top = bar.offsetHeight, middle = (top + innerHeight) / 2;
    const away = s => { const r = s.getBoundingClientRect(); return r.top > middle ? r.top - middle : Math.max(0, middle - r.bottom); };
    let best = stops.reduce((b, s, i) => away(s) < away(stops[b]) ? i : b, 0);
    if (scrollY > 0 && scrollY + innerHeight >= root.scrollHeight - 2) best = stops.length - 1;
    document.body.classList.toggle('deep', !hero || scrollY > innerHeight * .35);
    if (best === current) return;
    current = best;
    stops.forEach((s, i) => {
      s.classList.toggle('on', i === best);
      if (i === best) { s.classList.add('seen'); links[i].setAttribute('aria-current', 'true'); } else links[i].removeAttribute('aria-current');
    });
  };
  const queue = () => { if (!queued) { queued = true; requestAnimationFrame(update); } };
  const measure = () => {
    root.style.setProperty('--bar', bar.offsetHeight + 'px');
    cards.forEach(c => c.classList.toggle('tall', c.offsetHeight > innerHeight - bar.offsetHeight - 24));
    queue();
  };
  root.classList.add('js');
  addEventListener('scroll', queue, { passive: true });
  addEventListener('resize', measure);
  const sizes = new ResizeObserver(measure);
  cards.forEach(c => sizes.observe(c));
  measure();
  update();
  const linked = stops.find(s => '#' + s.id === location.hash);
  if (linked) addEventListener('load', () => go(linked));
}
