/**
 * app.js
 * ============================================================
 * Shared Utilities & Global Functions
 * Used across all pages of the 7DS Origin Database
 * ============================================================
 */

'use strict';

// ============================================================
// Navigation: Mobile Toggle
// ============================================================
document.addEventListener('DOMContentLoaded', () => {
  const toggle = document.getElementById('navToggle');
  const menu   = document.getElementById('navMenu');

  if (toggle && menu) {
    toggle.addEventListener('click', () => {
      menu.classList.toggle('open');
      toggle.textContent = menu.classList.contains('open') ? '✕' : '☰';
    });
  }

  // Highlight active nav link
  const currentPath = window.location.pathname.split('/').pop() || 'index.html';
  document.querySelectorAll('.navbar-nav a').forEach(link => {
    const href = link.getAttribute('href');
    if (href === currentPath || (currentPath === '' && href === 'index.html')) {
      link.classList.add('active');
    } else {
      link.classList.remove('active');
    }
  });
});

// ============================================================
// Toast Notifications
// ============================================================
function showToast(message, type = 'info', duration = 3500) {
  const container = document.getElementById('toastContainer');
  if (!container) return;

  const toast = document.createElement('div');
  toast.className = `toast ${type}`;
  toast.textContent = message;
  container.appendChild(toast);

  setTimeout(() => {
    toast.style.opacity = '0';
    toast.style.transform = 'translateX(100%)';
    toast.style.transition = 'all 0.3s ease';
    setTimeout(() => toast.remove(), 300);
  }, duration);
}

// ============================================================
// Character Card Renderer
// Shared between index.html, characters.html
// ============================================================
function renderCharacterCard(character) {
  const tier = character.tiers?.[0]?.tier_rank || character.tier_rank || null;
  const rarity = character.rarity || '';
  const rarityClass = rarity.toLowerCase().replace(/\+/g, '');
  const tierClass = tier ? `tier-${tier.toLowerCase()}` : '';

  const imageUrl = character.image_url || 'images/placeholder.png';

  return `
    <a href="character.html?id=${character.id}" class="character-card" title="${escapeHtml(character.name)}">
      <div class="character-card-image">
        <img
          src="${escapeHtml(imageUrl)}"
          alt="${escapeHtml(character.name)}"
          loading="lazy"
          onerror="this.src='images/placeholder.png'"
        />
        ${rarity ? `<span class="character-card-rarity rarity-${rarityClass}">${escapeHtml(rarity)}</span>` : ''}
        ${tier ? `<span class="character-card-tier ${tierClass}">${escapeHtml(tier)}</span>` : ''}
      </div>
      <div class="character-card-info">
        <div class="character-card-name">${escapeHtml(character.name)}</div>
        ${character.weapon_type ? `
          <div class="character-card-type">
            <img src="images/weapons/${character.weapon_type.toLowerCase()}.png"
                 alt="${escapeHtml(character.weapon_type)}"
                 onerror="this.style.display='none'"
            />
            ${escapeHtml(character.weapon_type)}
          </div>
        ` : ''}
      </div>
    </a>
  `;
}

// ============================================================
// Skeleton Loader
// ============================================================
function renderSkeletonCards(count = 6) {
  return Array.from({ length: count }, () =>
    `<div class="skeleton" style="height:260px; border-radius:var(--radius-lg);"></div>`
  ).join('');
}

// ============================================================
// URL Query Parameter Helpers
// ============================================================
function getQueryParam(name) {
  return new URLSearchParams(window.location.search).get(name);
}

// ============================================================
// HTML Escape (XSS prevention)
// ============================================================
function escapeHtml(str) {
  if (!str) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

// ============================================================
// Rarity → Numeric Stars
// ============================================================
function rarityToStars(rarity) {
  const map = { SSR: '★★★★★', SR: '★★★★', R: '★★★' };
  return map[rarity] || rarity;
}

// ============================================================
// Tier Color Helper
// ============================================================
function getTierColor(tier) {
  const colors = {
    SS: '#ef4444',
    S:  '#f97316',
    A:  '#eab308',
    B:  '#22c55e',
    C:  '#3b82f6',
    D:  '#8b5cf6',
  };
  return colors[tier] || '#6b7280';
}

// ============================================================
// Debounce
// ============================================================
function debounce(fn, delay = 300) {
  let timer;
  return (...args) => {
    clearTimeout(timer);
    timer = setTimeout(() => fn(...args), delay);
  };
}

// ============================================================
// Loading State Helpers
// ============================================================
function setLoading(elementId, isLoading, message = 'Loading...') {
  const el = document.getElementById(elementId);
  if (!el) return;
  if (isLoading) {
    el.innerHTML = `<div class="loading-spinner"><div class="spinner"></div> ${message}</div>`;
  }
}

// ============================================================
// Error Display
// ============================================================
function showError(elementId, message) {
  const el = document.getElementById(elementId);
  if (!el) return;
  el.innerHTML = `<div class="alert alert-error">${escapeHtml(message)}</div>`;
}

// ============================================================
// Format Date
// ============================================================
function formatDate(dateStr) {
  if (!dateStr) return '—';
  return new Date(dateStr).toLocaleDateString('en-US', {
    year: 'numeric', month: 'short', day: 'numeric'
  });
}
