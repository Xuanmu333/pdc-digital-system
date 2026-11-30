// PDC landing reference: weight 400–900, 200 px reach, 0.3 s exponential easing.
const title = document.querySelector('#showcaseTitle');
const lines = [...title.querySelectorAll('.weight-line')];
const letters = [];
lines.forEach((line, index) => {
 const text = line.textContent;
 line.replaceChildren(...[...text].map((char, i) => {
  const span = document.createElement('span');
  span.className = 'weight-letter' + (index === lines.length - 1 && i === text.length - 1 ? ' title-accent' : '');
  span.textContent = char === ' ' ? '\u00a0' : char;
  letters.push(span);
  return span;
 }));
});
const motion = matchMedia('(hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference)');
const factors = letters.map(() => 0);
let pointer = null, frame = 0, last = 0;
const enabled = () => motion.matches && !document.body.classList.contains('paused') && !document.hidden;
function tick(now) {
 frame = 0;
 const ease = 1 - Math.exp(-Math.min(.1, (now - (last || now - 16)) / 1000) / .3);
 last = now;
 // Read every letter position before writing weights, avoiding per-letter layout flushes.
 const targets = letters.map(letter => {
  if (!pointer || !enabled()) return 0;
  const rect = letter.getBoundingClientRect();
  return Math.max(0, 1 - Math.hypot(pointer.x - rect.left - rect.width / 2, pointer.y - rect.top - rect.height / 2) / 200);
 });
 let settling = false;
 letters.forEach((letter, i) => {
  const delta = targets[i] - factors[i];
  factors[i] = Math.abs(delta) < .001 ? targets[i] : factors[i] + delta * ease;
  if (Math.abs(delta) >= .001) settling = true;
  letter.style.fontVariationSettings = `'wght' ${Math.round(400 + factors[i] * 500)}`;
 });
 if (settling) frame = requestAnimationFrame(tick);
 else last = 0;
}
function schedule() { if (!frame) frame = requestAnimationFrame(tick); }
function reset(immediate = false) {
 pointer = null;
 if (!immediate) return schedule();
 cancelAnimationFrame(frame); frame = last = 0;
 factors.fill(0);
 letters.forEach(letter => letter.style.fontVariationSettings = "'wght' 400");
}
window.addEventListener('pointermove', event => {
 if (!enabled() || event.pointerType === 'touch') return;
 const rect = title.getBoundingClientRect();
 pointer = event.clientX < rect.left - 200 || event.clientX > rect.right + 200 || event.clientY < rect.top - 200 || event.clientY > rect.bottom + 200 ? null : {x:event.clientX,y:event.clientY};
 if (pointer || factors.some(f => f > 0)) schedule();
}, {passive:true});
document.documentElement.addEventListener('pointerleave', () => reset());
window.addEventListener('blur', () => reset(true));
window.addEventListener('scroll', () => reset(), {passive:true});
window.addEventListener('resize', () => reset(true));
document.addEventListener('visibilitychange', () => { if (document.hidden) reset(true); });
motion.addEventListener('change', () => reset(true));
new MutationObserver(() => { if (!enabled()) reset(true); }).observe(document.body, {attributes:true,attributeFilter:['class']});
