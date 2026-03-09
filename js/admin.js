/**
 * admin.js
 * ============================================================
 * Admin Panel Logic — Authentication, CRUD, Import
 * ============================================================
 */

'use strict';

// ── Auth State ────────────────────────────────────────────────
let currentUser = null;

// ── Init ─────────────────────────────────────────────────────
document.addEventListener('DOMContentLoaded', async () => {
  await checkAuthState();
  bindAdminNav();
  bindLoginForm();
  bindLogout();
});

// ── Authentication ────────────────────────────────────────────
async function checkAuthState() {
  try {
    const { data: { user } } = await db.auth.getUser();
    if (user) {
      currentUser = user;
      showAdminPanel(user);
    } else {
      showLoginGate();
    }
  } catch (e) {
    showLoginGate();
  }

  // Listen for auth state changes
  db.auth.onAuthStateChange((event, session) => {
    if (event === 'SIGNED_IN' && session?.user) {
      currentUser = session.user;
      showAdminPanel(session.user);
    } else if (event === 'SIGNED_OUT') {
      currentUser = null;
      showLoginGate();
    }
  });
}

function showAdminPanel(user) {
  document.getElementById('loginGate').style.display = 'none';
  document.getElementById('adminPanel').style.display = 'block';
  document.getElementById('adminUserEmail').textContent = user.email;
  loadAdminData();
}

function showLoginGate() {
  document.getElementById('loginGate').style.display = 'block';
  document.getElementById('adminPanel').style.display = 'none';
}

function bindLoginForm() {
  const loginBtn = document.getElementById('loginBtn');
  const emailInput = document.getElementById('loginEmail');
  const passwordInput = document.getElementById('loginPassword');
  const errorEl = document.getElementById('loginError');

  async function attemptLogin() {
    const email = emailInput.value.trim();
    const password = passwordInput.value;

    if (!email || !password) {
      errorEl.textContent = 'Please enter email and password.';
      errorEl.style.display = 'flex';
      return;
    }

    loginBtn.textContent = 'Signing in...';
    loginBtn.disabled = true;
    errorEl.style.display = 'none';

    try {
      const { error } = await db.auth.signInWithPassword({ email, password });
      if (error) throw error;
    } catch (e) {
      errorEl.textContent = e.message || 'Login failed. Please check your credentials.';
      errorEl.style.display = 'flex';
      loginBtn.textContent = 'Sign In';
      loginBtn.disabled = false;
    }
  }

  loginBtn.addEventListener('click', attemptLogin);
  passwordInput.addEventListener('keydown', e => {
    if (e.key === 'Enter') attemptLogin();
  });
}

function bindLogout() {
  document.getElementById('logoutBtn').addEventListener('click', async () => {
    await db.auth.signOut();
    showToast('Signed out successfully.', 'info');
  });
}

// ── Admin Navigation ──────────────────────────────────────────
function bindAdminNav() {
  document.querySelectorAll('.admin-nav-item').forEach(btn => {
    btn.addEventListener('click', () => {
      const section = btn.dataset.section;
      showSection(section);
    });
  });
}

function showSection(sectionId) {
  // Update nav buttons
  document.querySelectorAll('.admin-nav-item').forEach(b => {
    b.classList.toggle('active', b.dataset.section === sectionId);
  });

  // Update sections
  document.querySelectorAll('.admin-section').forEach(s => {
    s.classList.toggle('active', s.id === `section-${sectionId}`);
  });

  // Load section-specific data
  if (sectionId === 'tiers') loadTiersSection();
  if (sectionId === 'weapons') loadWeaponsSection();
}

// ── Load All Admin Data ───────────────────────────────────────
async function loadAdminData() {
  await Promise.all([
    loadCharactersTable(),
    loadCharacterSelects(),
  ]);
}

// ── Characters Table ──────────────────────────────────────────
async function loadCharactersTable() {
  const tbody = document.getElementById('charactersTableBody');
  tbody.innerHTML = `<tr><td colspan="5" class="text-center text-muted" style="padding:2rem;">Loading...</td></tr>`;

  try {
    const characters = await dbGetAllCharacters();

    if (characters.length === 0) {
      tbody.innerHTML = `<tr><td colspan="5" class="text-center text-muted" style="padding:2rem;">No characters yet. Add one or use Import.</td></tr>`;
      return;
    }

    tbody.innerHTML = characters.map(c => {
      const tier = c.tiers?.[0]?.tier_rank;
      return `
        <tr>
          <td>
            <div style="display:flex; align-items:center; gap:0.75rem;">
              <img class="char-avatar" src="${escapeHtml(c.image_url || 'images/placeholder.png')}" alt="${escapeHtml(c.name)}" onerror="this.src='images/placeholder.png'" />
              <div>
                <div style="font-weight:600; color:var(--text-primary);">${escapeHtml(c.name)}</div>
                <div style="font-size:0.75rem; color:var(--text-muted);">ID: ${c.id}</div>
              </div>
            </div>
          </td>
          <td><span class="badge rarity-${(c.rarity || '').toLowerCase()}">${escapeHtml(c.rarity || '—')}</span></td>
          <td>${escapeHtml(c.weapon_type || '—')}</td>
          <td>${tier ? `<span class="character-tier-badge tier-${tier.toLowerCase()}">${escapeHtml(tier)}</span>` : '<span class="text-muted">—</span>'}</td>
          <td>
            <div style="display:flex; gap:0.5rem;">
              <button class="btn btn-secondary btn-sm" onclick="editCharacter(${c.id})">Edit</button>
              <button class="btn btn-danger btn-sm" onclick="confirmDeleteCharacter(${c.id}, '${escapeHtml(c.name)}')">Delete</button>
            </div>
          </td>
        </tr>
      `;
    }).join('');
  } catch (e) {
    tbody.innerHTML = `<tr><td colspan="5"><div class="alert alert-error">${escapeHtml(e.message)}</div></td></tr>`;
  }
}

// ── Character Form ────────────────────────────────────────────
async function saveCharacter() {
  const id = document.getElementById('editCharId').value || null;
  const name = document.getElementById('charName').value.trim();
  const rarity = document.getElementById('charRarity').value;
  const weapon_type = document.getElementById('charWeapon').value.trim();
  const image_url = document.getElementById('charImage').value.trim();
  const description = document.getElementById('charDescription').value.trim();

  if (!name) {
    showToast('Character name is required.', 'error');
    return;
  }

  const btn = document.getElementById('saveCharBtn');
  btn.textContent = 'Saving...';
  btn.disabled = true;

  try {
    await dbSaveCharacter({ id, name, rarity, weapon_type, image_url, description });
    showToast(`Character "${name}" saved successfully!`, 'success');
    resetCharForm();
    showSection('characters');
    await loadCharactersTable();
    await loadCharacterSelects();
  } catch (e) {
    showToast(`Failed to save: ${e.message}`, 'error');
  } finally {
    btn.textContent = 'Save Character';
    btn.disabled = false;
  }
}

async function editCharacter(id) {
  try {
    const char = await dbGetCharacterById(id);
    document.getElementById('editCharId').value = char.id;
    document.getElementById('charName').value = char.name || '';
    document.getElementById('charRarity').value = char.rarity || '';
    document.getElementById('charWeapon').value = char.weapon_type || '';
    document.getElementById('charImage').value = char.image_url || '';
    document.getElementById('charDescription').value = char.description || '';
    document.getElementById('charFormTitle').textContent = `Edit: ${char.name}`;
    showSection('add-character');
  } catch (e) {
    showToast(`Failed to load character: ${e.message}`, 'error');
  }
}

function resetCharForm() {
  document.getElementById('editCharId').value = '';
  document.getElementById('charName').value = '';
  document.getElementById('charRarity').value = '';
  document.getElementById('charWeapon').value = '';
  document.getElementById('charImage').value = '';
  document.getElementById('charDescription').value = '';
  document.getElementById('charFormTitle').textContent = 'Add New Character';
  showSection('characters');
}

async function confirmDeleteCharacter(id, name) {
  if (!confirm(`Are you sure you want to delete "${name}"?\nThis will also delete all associated weapons, skills, and tier data.`)) return;

  try {
    await dbDeleteCharacter(id);
    showToast(`"${name}" deleted.`, 'success');
    await loadCharactersTable();
    await loadCharacterSelects();
  } catch (e) {
    showToast(`Delete failed: ${e.message}`, 'error');
  }
}

// ── Character Selects (shared dropdowns) ─────────────────────
async function loadCharacterSelects() {
  try {
    const characters = await dbGetAllCharacters();
    const selects = ['tierCharSelect', 'weaponCharSelect', 'skillCharSelect'];

    selects.forEach(selectId => {
      const el = document.getElementById(selectId);
      if (!el) return;
      const currentVal = el.value;
      el.innerHTML = `<option value="">— Select Character —</option>` +
        characters.map(c => `<option value="${c.id}">${escapeHtml(c.name)}</option>`).join('');
      if (currentVal) el.value = currentVal;
    });
  } catch (e) {
    console.error('Failed to load character selects:', e);
  }
}

// ── Tiers Section ─────────────────────────────────────────────
async function loadTiersSection() {
  const tbody = document.getElementById('tiersTableBody');
  tbody.innerHTML = `<tr><td colspan="3" class="text-center text-muted" style="padding:2rem;">Loading...</td></tr>`;

  try {
    const tiers = await dbGetAllTiers();

    if (tiers.length === 0) {
      tbody.innerHTML = `<tr><td colspan="3" class="text-center text-muted" style="padding:2rem;">No tier rankings yet.</td></tr>`;
      return;
    }

    tbody.innerHTML = tiers.map(t => `
      <tr>
        <td>
          <div style="display:flex; align-items:center; gap:0.75rem;">
            <img class="char-avatar" src="${escapeHtml(t.characters?.image_url || 'images/placeholder.png')}" alt="${escapeHtml(t.characters?.name || '')}" onerror="this.src='images/placeholder.png'" />
            <span style="font-weight:600;">${escapeHtml(t.characters?.name || '—')}</span>
          </div>
        </td>
        <td><span class="character-tier-badge tier-${t.tier_rank.toLowerCase()}">${escapeHtml(t.tier_rank)}</span></td>
        <td>
          <button class="btn btn-danger btn-sm" onclick="deleteTier(${t.id}, '${escapeHtml(t.characters?.name || '')}')">Remove</button>
        </td>
      </tr>
    `).join('');
  } catch (e) {
    tbody.innerHTML = `<tr><td colspan="3"><div class="alert alert-error">${escapeHtml(e.message)}</div></td></tr>`;
  }
}

async function saveTier() {
  const characterId = document.getElementById('tierCharSelect').value;
  const tierRank = document.getElementById('tierRankSelect').value;

  if (!characterId || !tierRank) {
    showToast('Please select both a character and a tier rank.', 'error');
    return;
  }

  try {
    await dbSaveTier(parseInt(characterId), tierRank);
    showToast('Tier ranking saved!', 'success');
    await loadTiersSection();
    await loadCharactersTable();
  } catch (e) {
    showToast(`Failed to save tier: ${e.message}`, 'error');
  }
}

async function deleteTier(tierId, charName) {
  if (!confirm(`Remove tier ranking for "${charName}"?`)) return;

  try {
    await dbDeleteTier(tierId);
    showToast('Tier ranking removed.', 'success');
    await loadTiersSection();
    await loadCharactersTable();
  } catch (e) {
    showToast(`Failed to delete tier: ${e.message}`, 'error');
  }
}

// ── Weapons Section ───────────────────────────────────────────
async function loadWeaponsSection() {
  // Ensure character selects are loaded
  await loadCharacterSelects();
}

async function addWeapon() {
  const characterId = document.getElementById('weaponCharSelect').value;
  const weaponName = document.getElementById('weaponName').value.trim();

  if (!characterId || !weaponName) {
    showToast('Please select a character and enter a weapon name.', 'error');
    return;
  }

  try {
    await dbAddWeapon(parseInt(characterId), weaponName);
    showToast(`Weapon "${weaponName}" added!`, 'success');
    document.getElementById('weaponName').value = '';
  } catch (e) {
    showToast(`Failed to add weapon: ${e.message}`, 'error');
  }
}

async function loadWeaponsForSkill() {
  const characterId = document.getElementById('skillCharSelect').value;
  const weaponSelect = document.getElementById('skillWeaponSelect');

  weaponSelect.innerHTML = `<option value="">— Select Weapon —</option>`;

  if (!characterId) return;

  try {
    const weapons = await dbGetWeaponsForCharacter(parseInt(characterId));
    weapons.forEach(w => {
      const opt = document.createElement('option');
      opt.value = w.id;
      opt.textContent = w.weapon_name;
      weaponSelect.appendChild(opt);
    });
  } catch (e) {
    console.error('Failed to load weapons:', e);
  }
}

async function addSkill() {
  const weaponId = document.getElementById('skillWeaponSelect').value;
  const skillName = document.getElementById('skillName').value.trim();
  const skillDescription = document.getElementById('skillDescription').value.trim();
  const skillIconUrl = document.getElementById('skillIcon').value.trim();
  const skillType = document.getElementById('skillType').value;

  if (!weaponId || !skillName) {
    showToast('Please select a weapon and enter a skill name.', 'error');
    return;
  }

  try {
    await dbAddSkill(parseInt(weaponId), {
      skill_name: skillName,
      skill_description: skillDescription || null,
      skill_icon_url: skillIconUrl || null,
      skill_type: skillType,
    });
    showToast(`Skill "${skillName}" added!`, 'success');
    document.getElementById('skillName').value = '';
    document.getElementById('skillDescription').value = '';
    document.getElementById('skillIcon').value = '';
  } catch (e) {
    showToast(`Failed to add skill: ${e.message}`, 'error');
  }
}

// ── Import Section ────────────────────────────────────────────
let importRunning = false;

function appendImportLog(message, type = 'success') {
  const log = document.getElementById('importLog');
  const typeClass = {
    success: 'log-success',
    error: 'log-error',
    warn: 'log-warn',
    info: 'log-info',
  }[type] || 'log-info';

  const line = document.createElement('span');
  line.className = typeClass;
  line.textContent = message + '\n';
  log.appendChild(line);
  log.scrollTop = log.scrollHeight;
}

function clearImportLog() {
  document.getElementById('importLog').innerHTML = 'Log cleared.\n';
}

async function startImport() {
  if (importRunning) return;
  importRunning = true;

  const btn = document.getElementById('startImportBtn');
  btn.textContent = '⏳ Importing...';
  btn.disabled = true;

  clearImportLog();
  appendImportLog('Starting import from 7dsorigin.gg...', 'info');

  try {
    // Use a CORS proxy for browser-based fetching
    const CORS_PROXY = 'https://corsproxy.io/?';
    const TARGET_URL = 'https://7dsorigin.gg/en/characters';

    appendImportLog(`Fetching: ${TARGET_URL}`, 'info');

    const response = await fetch(CORS_PROXY + encodeURIComponent(TARGET_URL));
    if (!response.ok) throw new Error(`HTTP ${response.status}`);

    const html = await response.text();
    appendImportLog(`Page fetched (${(html.length / 1024).toFixed(1)} KB)`, 'info');

    // Parse JSON-LD ItemList
    const jsonLdMatches = html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g) || [];
    const characters = [];

    for (const match of jsonLdMatches) {
      try {
        const content = match.replace(/<script[^>]*>/, '').replace(/<\/script>/, '');
        const data = JSON.parse(content);
        if (data['@type'] === 'ItemList' && Array.isArray(data.itemListElement)) {
          data.itemListElement.forEach(item => {
            const char = item.item || {};
            if (char.name) {
              const slug = (char.url || '').split('/').pop();
              characters.push({
                name: char.name,
                description: char.description || null,
                image_url: char.image
                  ? (char.image.startsWith('http') ? char.image : `https://7dsorigin.gg${char.image}`)
                  : null,
                slug,
              });
            }
          });
        }
      } catch (e) {
        // Skip invalid JSON
      }
    }

    if (characters.length === 0) {
      appendImportLog('No characters found in JSON-LD. The page structure may have changed.', 'warn');
      return;
    }

    appendImportLog(`Found ${characters.length} characters. Saving to database...`, 'info');

    const mode = document.getElementById('importMode').value;
    const results = await dbBulkImportCharacters(characters, mode, appendImportLog);

    appendImportLog('', 'info');
    appendImportLog(`Import complete!`, 'success');
    appendImportLog(`  ✅ Success: ${results.success}`, 'success');
    appendImportLog(`  ⚠️  Skipped: ${results.skipped}`, 'warn');
    appendImportLog(`  ❌ Failed:  ${results.failed}`, results.failed > 0 ? 'error' : 'info');

    showToast(`Import complete! ${results.success} characters saved.`, 'success');
    await loadCharactersTable();
    await loadCharacterSelects();

  } catch (e) {
    appendImportLog(`Import failed: ${e.message}`, 'error');
    showToast(`Import failed: ${e.message}`, 'error');
  } finally {
    importRunning = false;
    btn.textContent = '⬇️ Start Import';
    btn.disabled = false;
  }
}

async function importFromJson() {
  const raw = document.getElementById('jsonImportData').value.trim();
  if (!raw) {
    showToast('Please paste JSON data first.', 'error');
    return;
  }

  let characters;
  try {
    characters = JSON.parse(raw);
    if (!Array.isArray(characters)) throw new Error('Expected a JSON array.');
  } catch (e) {
    showToast(`Invalid JSON: ${e.message}`, 'error');
    return;
  }

  appendImportLog(`Starting JSON import of ${characters.length} characters...`, 'info');

  const mode = document.getElementById('importMode').value;
  const results = await dbBulkImportCharacters(characters, mode, appendImportLog);

  showToast(`JSON import complete! ${results.success} saved.`, 'success');
  await loadCharactersTable();
  await loadCharacterSelects();
}
