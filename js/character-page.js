/**
 * character-page.js
 * ============================================================
 * Logic for character.html — Dynamic Character Detail Page
 *
 * URL format: character.html?id=CHARACTER_ID
 * ============================================================
 */

'use strict';

// ── Init ─────────────────────────────────────────────────────
document.addEventListener('DOMContentLoaded', async () => {
  const id = getQueryParam('id');

  if (!id) {
    renderError('No character ID provided. Please go back and select a character.');
    return;
  }

  await loadCharacterPage(id);
});

// ── Load Character Data ───────────────────────────────────────
async function loadCharacterPage(id) {
  try {
    const { data: character, error } = await db
      .from('characters')
      .select(`
        id, name, rarity, weapon_type, image_url, description, created_at,
        tiers ( tier_rank ),
        weapons (
          id, weapon_name,
          skills (
            id, skill_name, skill_description, skill_icon_url, skill_type
          )
        )
      `)
      .eq('id', id)
      .single();

    if (error) throw error;
    if (!character) throw new Error('Character not found');

    renderCharacterPage(character);
  } catch (e) {
    console.error('Failed to load character:', e);
    renderError(`Character not found or failed to load. (${e.message})`);
  }
}

// ── Render Full Character Page ────────────────────────────────
function renderCharacterPage(character) {
  // Update page title and breadcrumb
  document.title = `${character.name} | 7DS Origin Database`;
  document.getElementById('breadcrumbName').textContent = character.name;

  const tier = character.tiers?.[0]?.tier_rank || null;
  const rarity = character.rarity || '';
  const rarityClass = rarity.toLowerCase().replace(/\+/g, '');
  const imageUrl = character.image_url || 'images/placeholder.png';

  // Build weapons tabs HTML
  const weapons = character.weapons || [];
  const hasWeapons = weapons.length > 0;

  const weaponTabsHTML = hasWeapons
    ? weapons.map((w, i) =>
        `<button class="tab-btn ${i === 0 ? 'active' : ''}" data-tab="weapon-${w.id}">
          ${escapeHtml(w.weapon_name)}
        </button>`
      ).join('')
    : '';

  const weaponPanelsHTML = hasWeapons
    ? weapons.map((w, i) => `
        <div class="tab-panel ${i === 0 ? 'active' : ''}" id="weapon-${w.id}">
          ${renderSkillsForWeapon(w)}
        </div>
      `).join('')
    : `<div class="empty-state">
        <div class="empty-state-icon">⚔️</div>
        <h3>No weapon data available</h3>
        <p>Weapon and skill data will be added when available.</p>
      </div>`;

  const html = `
    <!-- Character Detail Layout -->
    <div class="character-detail">

      <!-- Portrait Column -->
      <div class="character-portrait">
        <div class="character-portrait-image">
          <img
            src="${escapeHtml(imageUrl)}"
            alt="${escapeHtml(character.name)}"
            onerror="this.src='images/placeholder.png'"
          />
        </div>
        ${rarity ? `<span class="character-portrait-rarity rarity-${rarityClass}">${escapeHtml(rarity)}</span>` : ''}
      </div>

      <!-- Info Column -->
      <div class="character-info-panel">

        <!-- Name & Tier -->
        <div class="character-name-header">
          <h1>${escapeHtml(character.name)}</h1>
          ${tier ? `<span class="character-tier-badge tier-${tier.toLowerCase()}">${escapeHtml(tier)} Tier</span>` : ''}
        </div>

        <!-- Info Grid -->
        <div class="info-grid">
          <div class="info-item">
            <div class="info-item-label">Rarity</div>
            <div class="info-item-value">
              <span class="badge rarity-${rarityClass}">${escapeHtml(rarity || '—')}</span>
            </div>
          </div>
          <div class="info-item">
            <div class="info-item-label">Weapon Type</div>
            <div class="info-item-value">
              ${character.weapon_type
                ? `<img src="images/weapons/${character.weapon_type.toLowerCase()}.png"
                        alt="${escapeHtml(character.weapon_type)}"
                        onerror="this.style.display='none'"
                   />
                   ${escapeHtml(character.weapon_type)}`
                : '—'
              }
            </div>
          </div>
          ${tier ? `
          <div class="info-item">
            <div class="info-item-label">Tier Ranking</div>
            <div class="info-item-value">
              <span class="character-tier-badge tier-${tier.toLowerCase()}">${escapeHtml(tier)}</span>
            </div>
          </div>` : ''}
          <div class="info-item">
            <div class="info-item-label">Added</div>
            <div class="info-item-value" style="font-size:0.875rem;">${formatDate(character.created_at)}</div>
          </div>
        </div>

        <!-- Description -->
        ${character.description ? `
        <div class="character-description">
          <p>${escapeHtml(character.description)}</p>
        </div>` : ''}

      </div>
    </div>

    <!-- Weapons & Skills Section -->
    <div class="tabs-container" style="margin-top:2.5rem;">
      <div class="page-header">
        <h2>Weapons &amp; Skills</h2>
        <p>Select a weapon to view its associated skills</p>
      </div>

      ${hasWeapons ? `
      <div class="tabs-header" id="weaponTabs">
        ${weaponTabsHTML}
      </div>` : ''}

      <div id="weaponPanels">
        ${weaponPanelsHTML}
      </div>
    </div>

    <!-- Navigation: Prev / Next or Back -->
    <div style="margin-top:2.5rem; display:flex; gap:1rem; justify-content:center;">
      <a href="characters.html" class="btn btn-secondary">← Back to Characters</a>
      <a href="tier-list.html" class="btn btn-secondary">View Tier List</a>
    </div>
  `;

  document.getElementById('characterContent').innerHTML = html;

  // Bind tab switching
  bindWeaponTabs();
}

// ── Render Skills for a Weapon ────────────────────────────────
function renderSkillsForWeapon(weapon) {
  const skills = weapon.skills || [];

  if (skills.length === 0) {
    return `<div class="empty-state">
      <div class="empty-state-icon">📖</div>
      <h3>No skills available</h3>
      <p>Skills for this weapon will be added soon.</p>
    </div>`;
  }

  return `
    <div class="skills-grid">
      ${skills.map(skill => renderSkillCard(skill)).join('')}
    </div>
  `;
}

function renderSkillCard(skill) {
  const typeClass = getSkillTypeClass(skill.skill_type);

  return `
    <div class="skill-card">
      <div class="skill-icon">
        ${skill.skill_icon_url
          ? `<img src="${escapeHtml(skill.skill_icon_url)}" alt="${escapeHtml(skill.skill_name)}" loading="lazy" onerror="this.parentElement.innerHTML='<span class=\\'skill-icon-placeholder\\'>⚡</span>'">`
          : `<span class="skill-icon-placeholder">⚡</span>`
        }
      </div>
      <div class="skill-content">
        <div class="skill-header">
          <span class="skill-name">${escapeHtml(skill.skill_name)}</span>
          ${skill.skill_type
            ? `<span class="skill-type-badge skill-type-${typeClass}">${escapeHtml(skill.skill_type)}</span>`
            : ''
          }
        </div>
        <p class="skill-description">${escapeHtml(skill.skill_description || 'No description available.')}</p>
      </div>
    </div>
  `;
}

function getSkillTypeClass(type) {
  if (!type) return 'active';
  const t = type.toLowerCase();
  if (t.includes('passive')) return 'passive';
  if (t.includes('ultimate')) return 'ultimate';
  return 'active';
}

// ── Weapon Tab Switching ──────────────────────────────────────
function bindWeaponTabs() {
  const tabsHeader = document.getElementById('weaponTabs');
  if (!tabsHeader) return;

  tabsHeader.addEventListener('click', e => {
    const btn = e.target.closest('.tab-btn');
    if (!btn) return;

    const targetId = btn.dataset.tab;

    // Update button states
    tabsHeader.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
    btn.classList.add('active');

    // Update panel visibility
    document.querySelectorAll('#weaponPanels .tab-panel').forEach(p => p.classList.remove('active'));
    const panel = document.getElementById(targetId);
    if (panel) panel.classList.add('active');
  });
}

// ── Error State ───────────────────────────────────────────────
function renderError(message) {
  document.getElementById('breadcrumbName').textContent = 'Not Found';
  document.getElementById('characterContent').innerHTML = `
    <div class="empty-state" style="padding:4rem;">
      <div class="empty-state-icon">⚠️</div>
      <h3>Character Not Found</h3>
      <p>${escapeHtml(message)}</p>
      <div style="margin-top:1.5rem;">
        <a href="characters.html" class="btn btn-primary">← Browse All Characters</a>
      </div>
    </div>
  `;
}
