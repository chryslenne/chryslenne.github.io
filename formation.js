{
  const count = 36, ground = document.getElementById('ground');
  // Each shape returns [x, y] in percent of the field.
  const shapes = {
    box: i => [50 + (i % 9 - 4) * 8.5, 50 + (Math.floor(i / 9) - 1.5) * 12],
    circle: i => {
      const outer = i < 22, n = outer ? 22 : 14, a = (outer ? i : i - 22) / n * Math.PI * 2, r = outer ? 29 : 19;
      return [50 + Math.cos(a) * r, 50 + Math.sin(a) * r * 4 / 3];
    },
    triangle: i => {
      const row = Math.floor((Math.sqrt(8 * i + 1) - 1) / 2), col = i - row * (row + 1) / 2;
      return [50 + (col - row / 2) * 8.5, 14 + row * 10.3];
    }
  };
  const men = Array.from({ length: count }, () => ground.appendChild(document.createElement('i')));
  const buttons = [...document.querySelectorAll('.picks button')];
  const form = name => {
    men.forEach((m, i) => { const [x, y] = shapes[name](i); m.style.left = x + '%'; m.style.top = y + '%'; });
    buttons.forEach(b => b.setAttribute('aria-pressed', b.dataset.f === name));
    ground.setAttribute('aria-label', `Drawing of ${count} soldiers in a ${name} formation`);
  };
  buttons.forEach(b => b.addEventListener('click', () => form(b.dataset.f)));
  form('box');
}
