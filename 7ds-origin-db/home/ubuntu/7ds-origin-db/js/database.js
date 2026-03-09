/**
 * database.js
 * ============================================================
 * Higher-level database operations used by the Admin Panel
 * Wraps supabase.js with admin-specific CRUD functions
 * ============================================================
 */

'use strict';

// ============================================================
// Characters CRUD
// ============================================================

async function dbGetAllCharacters() {
  const { data, error } = await db
    .from('characters')
    .select(`
      id, name, rarity, weapon_type, image_url, description, created_at,
      tiers ( tier_rank )
    `)
    .order('name');

  if (error) throw error;
  return data || [];
}

async function dbGetCharacterById(id) {
  const { data, error } = await db
    .from('characters')
    .select(`
      id, name, rarity, weapon_type, image_url, description, created_at,
      tiers ( tier_rank ),
      weapons ( id, weapon_name, skills ( id, skill_name, skill_description, skill_icon_url, skill_type ) )
    `)
    .eq('id', id)
    .single();

  if (error) throw error;
  return data;
}

async function dbSaveCharacter({ id, name, rarity, weapon_type, image_url, description }) {
  if (!name || !name.trim()) throw new Error('Character name is required.');

  const payload = {
    name: name.trim(),
    rarity: rarity || null,
    weapon_type: weapon_type || null,
    image_url: image_url || null,
    description: description || null,
  };

  if (id) {
    // Update existing
    const { data, error } = await db
      .from('characters')
      .update(payload)
      .eq('id', id)
      .select()
      .single();

    if (error) throw error;
    return data;
  } else {
    // Insert new
    const { data, error } = await db
      .from('characters')
      .insert(payload)
      .select()
      .single();

    if (error) throw error;
    return data;
  }
}

async function dbDeleteCharacter(id) {
  const { error } = await db
    .from('characters')
    .delete()
    .eq('id', id);

  if (error) throw error;
}

// ============================================================
// Tier CRUD
// ============================================================

async function dbGetAllTiers() {
  const { data, error } = await db
    .from('tiers')
    .select(`
      id, tier_rank, character_id,
      characters ( id, name, image_url, rarity )
    `)
    .order('tier_rank');

  if (error) throw error;
  return data || [];
}

async function dbSaveTier(characterId, tierRank) {
  const { data, error } = await db
    .from('tiers')
    .upsert({ character_id: characterId, tier_rank: tierRank }, { onConflict: 'character_id' })
    .select()
    .single();

  if (error) throw error;
  return data;
}

async function dbDeleteTier(tierId) {
  const { error } = await db
    .from('tiers')
    .delete()
    .eq('id', tierId);

  if (error) throw error;
}

// ============================================================
// Weapons CRUD
// ============================================================

async function dbGetWeaponsForCharacter(characterId) {
  const { data, error } = await db
    .from('weapons')
    .select(`id, weapon_name, skills ( id, skill_name, skill_type )`)
    .eq('character_id', characterId)
    .order('id');

  if (error) throw error;
  return data || [];
}

async function dbAddWeapon(characterId, weaponName) {
  const { data, error } = await db
    .from('weapons')
    .insert({ character_id: characterId, weapon_name: weaponName })
    .select()
    .single();

  if (error) throw error;
  return data;
}

async function dbDeleteWeapon(weaponId) {
  const { error } = await db
    .from('weapons')
    .delete()
    .eq('id', weaponId);

  if (error) throw error;
}

// ============================================================
// Skills CRUD
// ============================================================

async function dbAddSkill(weaponId, { skill_name, skill_description, skill_icon_url, skill_type }) {
  const { data, error } = await db
    .from('skills')
    .insert({ weapon_id: weaponId, skill_name, skill_description, skill_icon_url, skill_type })
    .select()
    .single();

  if (error) throw error;
  return data;
}

async function dbDeleteSkill(skillId) {
  const { error } = await db
    .from('skills')
    .delete()
    .eq('id', skillId);

  if (error) throw error;
}

// ============================================================
// Bulk Import (used by admin import section)
// ============================================================

/**
 * Import an array of character objects into the database
 * @param {Array} characters - Array of { name, rarity, weapon_type, image_url, description, tier_rank }
 * @param {string} mode - 'upsert' or 'insert_only'
 * @param {function} logFn - Callback for logging progress
 */
async function dbBulkImportCharacters(characters, mode = 'upsert', logFn = console.log) {
  const results = { success: 0, skipped: 0, failed: 0 };

  for (const charData of characters) {
    if (!charData.name) {
      logFn(`[WARN] Skipping entry with no name`, 'warn');
      results.skipped++;
      continue;
    }

    try {
      let charRecord;

      if (mode === 'insert_only') {
        // Check if exists
        const { data: existing } = await db
          .from('characters')
          .select('id')
          .eq('name', charData.name)
          .single();

        if (existing) {
          logFn(`[SKIP] ${charData.name} already exists`, 'info');
          results.skipped++;
          continue;
        }
      }

      // Upsert character
      const { data, error } = await db
        .from('characters')
        .upsert({
          name:        charData.name,
          rarity:      charData.rarity || null,
          weapon_type: charData.weapon_type || null,
          image_url:   charData.image_url || null,
          description: charData.description || null,
        }, { onConflict: 'name' })
        .select()
        .single();

      if (error) throw error;
      charRecord = data;
      logFn(`[OK] Saved: ${charRecord.name} (ID: ${charRecord.id})`, 'success');

      // Save tier if provided
      if (charData.tier_rank && ['SS', 'S', 'A', 'B', 'C', 'D'].includes(charData.tier_rank)) {
        const { error: tierErr } = await db
          .from('tiers')
          .upsert({ character_id: charRecord.id, tier_rank: charData.tier_rank }, { onConflict: 'character_id' });

        if (tierErr) logFn(`[WARN] Tier save failed for ${charRecord.name}: ${tierErr.message}`, 'warn');
        else logFn(`  → Tier: ${charData.tier_rank}`, 'info');
      }

      results.success++;
    } catch (e) {
      logFn(`[ERROR] Failed to import "${charData.name}": ${e.message}`, 'error');
      results.failed++;
    }
  }

  return results;
}
