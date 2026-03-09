/**
 * characters.js
 * ============================================================
 * Logic for characters.html — Character Grid with Filtering
 * ============================================================
 */

'use strict';

// ── State ────────────────────────────────────────────────────
let allCharacters = [];
let activeFilters = {
  search: '',
  rarity: 'all',
  weapon: 'all',
  tier: 'all',
  sort: 'name',
};

// ── Init ─────────────────────────────────────────────────────
document.addEventListener('DOMContentLoaded', async () => {
  await loadWeaponFilters();
  await loadAllCharacters();
  bindFilterEvents();
});

// ── Load Data ────────────────────────────────────────────────
async function loadAllCharacters() {
  try {
    const { data, error } = await db
      .from('characters')
      .select(`
        id, name, rarity, weapon_type, image_url, created_at,
        tiers ( tier_rank )
      `)
      .order('name');

    if (error) throw error;

    allCharacters = data || [];
    renderGrid();
  } catch (e) {
    console.error('Failed to load characters:', e);
    document.getElementById('charactersGrid').innerHTML =
      `<div class="alert alert-error" style="grid-column:1/-1">
        Failed to load characters. Please check your Supabase configuration in js/supabase.js.
        <br><small>${e.message}</small>
      </div>`;
    document.getElementById('resultsCount').textContent = 'Error loading data';
  }
}

async function loadWeaponFilters() {
  try {
    const { data, error } = await db
      .from('characters')
      .select('weapon_type')
      .not('weapon_type', 'is', null);

    if (error) throw error;

    const types = [...new Set((data || []).map(c => c.weapon_type).filter(Boolean))].sort();
    const container = document.getElementById('weaponFilters');

    types.forEach(type => {
      const btn = document.createElement('button');
      btn.className = 'filter-btn';
      btn.dataset.weapon = type;
      btn.textContent = type;
      container.appendChild(btn);
    });
  } catch (e) {
    console.error('Failed to load weapon types:', e);
  }
}

// ── Filter & Sort Logic ──────────────────────────────────────
function getFilteredCharacters() {
  let result = [...allCharacters];

  // Search filter
  if (activeFilters.search) {
    const q = activeFilters.search.toLowerCase();
    result = result.filter(c => c.name.toLowerCase().includes(q));
  }

  // Rarity filter
  if (activeFilters.rarity !== 'all') {
    result = result.filter(c => c.rarity === activeFilters.rarity);
  }

  // Weapon type filter
  if (activeFilters.weapon !== 'all') {
    result = result.filter(c => c.weapon_type === activeFilters.weapon);
  }

  // Tier filter
  if (activeFilters.tier !== 'all') {
    result = result.filter(c => {
      const tier = c.tiers?.[0]?.tier_rank;
      return tier === activeFilters.tier;
    });
  }

  // Sort
  const tierOrder = { SS: 0, S: 1, A: 2, B: 3, C: 4, D: 5 };
  const rarityOrder = { SSR: 0, SR: 1, R: 2 };

  switch (activeFilters.sort) {
    case 'name':
      result.sort((a, b) => a.name.localeCompare(b.name));
      break;
    case 'name_desc':
      result.sort((a, b) => b.name.localeCompare(a.name));
      break;
    case 'rarity':
      result.sort((a, b) => {
        const ra = rarityOrder[a.rarity] ?? 99;
        const rb = rarityOrder[b.rarity] ?? 99;
        return ra - rb || a.name.localeCompare(b.name);
      });
      break;
    case 'tier':
      result.sort((a, b) => {
        const ta = tierOrder[a.tiers?.[0]?.tier_rank] ?? 99;
        const tb = tierOrder[b.tiers?.[0]?.tier_rank] ?? 99;
        return ta - tb || a.name.localeCompare(b.name);
      });
      break;
    case 'newest':
      result.sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
      break;
  }

  return result;
}

// ── Render ───────────────────────────────────────────────────
function renderGrid() {
  const filtered = getFilteredCharacters();
  const grid = document.getElementById('charactersGrid');
  const countEl = document.getElementById('resultsCount');

  countEl.textContent = `${filtered.length} character${filtered.length !== 1 ? 's' : ''} found`;

  if (filtered.length === 0) {
    grid.innerHTML = `
      <div class="empty-state" style="grid-column:1/-1">
        <div class="empty-state-icon">🔍</div>
        <h3>No characters found</h3>
        <p>Try adjusting your filters or search query.</p>
      </div>
    `;
    return;
  }

  grid.innerHTML = filtered.map(c => renderCharacterCard(c)).join('');
}

// ── Event Binding ─────────────────────────────────────────────
function bindFilterEvents() {
  // Search
  const searchInput = document.getElementById('searchInput');
  searchInput.addEventListener('input', debounce(() => {
    activeFilters.search = searchInput.value.trim();
    renderGrid();
  }, 250));

  // Rarity filter buttons
  document.getElementById('rarityFilters').addEventListener('click', e => {
    const btn = e.target.closest('[data-rarity]');
    if (!btn) return;
    document.querySelectorAll('[data-rarity]').forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    activeFilters.rarity = btn.dataset.rarity;
    renderGrid();
  });

  // Weapon filter buttons
  document.getElementById('weaponFilters').addEventListener('click', e => {
    const btn = e.target.closest('[data-weapon]');
    if (!btn) return;
    document.querySelectorAll('[data-weapon]').forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    activeFilters.weapon = btn.dataset.weapon;
    renderGrid();
  });

  // Tier filter buttons
  document.getElementById('tierFilters').addEventListener('click', e => {
    const btn = e.target.closest('[data-tier]');
    if (!btn) return;
    document.querySelectorAll('[data-tier]').forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    activeFilters.tier = btn.dataset.tier;
    renderGrid();
  });

  // Sort select
  document.getElementById('sortSelect').addEventListener('change', e => {
    activeFilters.sort = e.target.value;
    renderGrid();
  });
}
