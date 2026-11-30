const root = document.querySelector('#pdcTopnav');
const capsule = document.querySelector('#pdcNavCapsule');
const pill = document.querySelector('#pdcNavPill');
const groups = [...document.querySelectorAll('[data-nav-group]')];
const menuButtons = [...root.querySelectorAll('button[data-nav-key]')];
const drawer = document.querySelector('#pdcMobileMenu');
const mobileButton = document.querySelector('#pdcMobileToggle');
const escape = value => String(value).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
let closeTimer;
let activeMenu = null;
let openedByHover = false;
let previousOverflow = '';

function movePill(key = 'toolbox') {
  const target = root.querySelector(`[data-nav-key="${key}"]`);
  if (!target || !capsule.offsetWidth) return;
  const a = target.getBoundingClientRect(), b = capsule.getBoundingClientRect();
  pill.style.width = a.width + 'px';
  pill.style.transform = `translateX(${a.left - b.left - 1}px)`;
  root.querySelectorAll('[data-nav-key]').forEach(item => item.classList.toggle('is-active', item.dataset.navKey === key));
}
function closeMenus(returnFocus = false) {
  clearTimeout(closeTimer);
  const previous = activeMenu;
  activeMenu = null;
  menuButtons.forEach(button => button.setAttribute('aria-expanded', 'false'));
  root.querySelectorAll('.pdc-dropdown').forEach(menu => menu.hidden = true);
  movePill();
  if (returnFocus && previous) root.querySelector(`[data-nav-key="${previous}"]`).focus();
}
function openMenu(key, focusFirst = false, hover = false) {
  closeMenus();
  activeMenu = key;
  openedByHover = hover;
  root.querySelector(`[data-nav-key="${key}"]`).setAttribute('aria-expanded', 'true');
  const menu = document.querySelector('#pdc-menu-' + key);
  menu.hidden = false;
  movePill(key);
  if (focusFirst) menu.querySelector('a')?.focus();
}
groups.forEach(group => {
  const key = group.dataset.navGroup;
  const button = group.querySelector('button');
  group.addEventListener('pointerenter', event => {
    if (event.pointerType === 'mouse') openMenu(key, false, true);
  });
  group.addEventListener('pointerleave', event => {
    if (event.pointerType === 'mouse') { clearTimeout(closeTimer); closeTimer = setTimeout(() => closeMenus(), 200); movePill(); }
  });
  button.addEventListener('click', () => activeMenu === key && !openedByHover ? closeMenus() : openMenu(key));
  button.addEventListener('keydown', event => {
    if (event.key === 'ArrowDown') { event.preventDefault(); openMenu(key, true); }
  });
});
root.querySelectorAll('a[data-nav-key]').forEach(link => {
  link.addEventListener('pointerenter', () => { closeMenus(); movePill(link.dataset.navKey); });
  link.addEventListener('pointerleave', () => movePill());
  link.addEventListener('focus', () => movePill(link.dataset.navKey));
  link.addEventListener('blur', () => movePill());
});
root.addEventListener('keydown', event => {
  if (event.key === 'Escape') { event.preventDefault(); closeMenus(true); }
  if (event.target.getAttribute('role') !== 'menuitem') return;
  const items = [...event.target.closest('[role=menu]').querySelectorAll('[role=menuitem]')];
  const index = items.indexOf(event.target);
  if (['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) {
    event.preventDefault();
    const next = event.key === 'Home' ? 0 : event.key === 'End' ? items.length - 1 : (index + (event.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length;
    items[next].focus();
  }
});
document.addEventListener('pointerdown', event => { if (!root.contains(event.target)) closeMenus(); });
document.addEventListener('focusin', event => { if (!root.contains(event.target)) closeMenus(); });
function closeDrawer() { drawer.close(); }
mobileButton.onclick = () => {
  closeMenus(); previousOverflow = document.body.style.overflow;
  document.body.style.overflow = 'hidden';
  drawer.showModal(); mobileButton.setAttribute('aria-expanded', 'true');
};
document.querySelector('#pdcMobileClose').onclick = closeDrawer;
drawer.addEventListener('close', () => {
  document.body.style.overflow = previousOverflow;
  mobileButton.setAttribute('aria-expanded', 'false');
  mobileButton.focus();
});
drawer.addEventListener('click', event => {
  const bounds = drawer.getBoundingClientRect();
  if (event.target === drawer && (event.clientX < bounds.left || event.clientX > bounds.right || event.clientY < bounds.top || event.clientY > bounds.bottom)) closeDrawer();
  if (event.target.closest('a')) closeDrawer();
});
addEventListener('resize', () => { closeMenus(); if (innerWidth >= 768 && drawer.open) closeDrawer(); movePill(); });

// Menus come from the actual PDC NAV_GROUPS config, not a second copied catalog.
async function loadNavigation() {
  try {
    const response = await fetch('/api/navigation');
    if (!response.ok) throw new Error('Navigation unavailable');
    const navigation = await response.json();
    document.querySelectorAll('[data-pdc-path]').forEach(link => link.href = navigation.siteOrigin + link.dataset.pdcPath);
    const itemsFor = group => group.key === 'toolbox'
      ? group.items.flatMap(item => item.path === '/toolbox/schedule-generate'
        ? [item, { label: 'Automation Workspace', path: '/', current: true }]
        : [item])
      : group.items;
    const linkHTML = (item, menu = false) => `<a href="${escape(item.current ? '/' : navigation.siteOrigin + item.path)}"${menu ? ' role="menuitem"' : ''}${item.current ? ' aria-current="page" data-current-page' : ''}>${escape(item.label)}</a>`;
    navigation.groups.forEach(group => {
      document.querySelector('#pdc-menu-' + group.key).innerHTML = `<ul>${itemsFor(group).map(item => `<li role="none">${linkHTML(item, true)}</li>`).join('')}</ul>`;
    });
    document.querySelector('#pdcMobileGroups').innerHTML = navigation.groups.map(group => `<section class="pdc-mobile-section ${group.key === 'toolbox' ? 'active' : ''}"><p>${escape(group.label)}</p><ul>${itemsFor(group).map(item => `<li>${linkHTML(item)}</li>`).join('')}</ul></section>`).join('');
    document.querySelectorAll('[data-current-page]').forEach(link => link.onclick = event => {
      event.preventDefault(); closeMenus(); if (drawer.open) closeDrawer();
    });
  } catch {
    root.querySelectorAll('.pdc-dropdown').forEach(menu => menu.textContent = 'Navigation is unavailable. Please refresh to retry.');
  }
  movePill();
}
movePill();
loadNavigation();
