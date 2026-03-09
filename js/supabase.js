/**
 * supabase.js
 * Supabase Client Configuration & Database Layer
 *
 * SETUP INSTRUCTIONS:
 * 1. Create a project at https://supabase.com
 * 2. Go to Project Settings > API
 * 3. Copy your Project URL and anon/public key
 * 4. Replace SUPABASE_URL and SUPABASE_ANON_KEY below
 * 5. Run the SQL schema in /sql/schema.sql in the Supabase SQL Editor
 */

// ============================================================
// CONFIGURATION — Replace with your actual Supabase credentials
// ============================================================
const SUPABASE_URL = 'https://gzlkdxigiejwwxewyikq.supabase.co';
const SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Imd6bGtkeGlnaWVqd3d4ZXd5aWtxIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzI5NjU2NzMsImV4cCI6MjA4ODU0MTY3M30.62lXidTteew5WB2r3kmm6zqBVHB_6AHLz-vWwj3rRrs';

// ============================================================
// Initialize Supabase Client (using CDN UMD build)
// The <script> tag loading the Supabase CDN must appear before
// this file in every HTML page.
// ============================================================

let _supabaseClient = null;

function getSupabaseClient() {
  if (_supabaseClient) return _supabaseClient;

  // Supabase JS v2 CDN exposes window.supabase
  if (typeof window !== 'undefined' && window.supabase) {
    _supabaseClient = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
      },
    });
    return _supabaseClient;
  }

  // Node.js environment (for import-characters.js script)
  if (typeof require !== 'undefined') {
    const { createClient } = require('@supabase/supabase-js');
    _supabaseClient = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
    return _supabaseClient;
  }

  throw new Error('Supabase client could not be initialized. Make sure the Supabase CDN script is loaded.');
}

// Expose the client as `db` globally for convenience in browser context
const db = new Proxy({}, {
  get(_, prop) {
    const client = getSupabaseClient();
    const value = client[prop];
    return typeof value === 'function' ? value.bind(client) : value;
  }
});

// Also expose auth separately for convenience
const auth = new Proxy({}, {
  get(_, prop) {
    const client = getSupabaseClient();
    const value = client.auth[prop];
    return typeof value === 'function' ? value.bind(client.auth) : value;
  }
});

// ============================================================
// Database Helper Functions
// ============================================================

/**
 * Fetch all characters with optional tier data
 * @param {object} options
 * @param {string} [options.weaponType] - Filter by weapon type
 * @param {string} [options.rarity] - Filter by rarity (SSR, SR, R)
 * @param {string} [options.search] - Search by name
 * @param {number} [options.limit] - Max results
 * @returns {Promise<Array>}
 */
async function fetchCharacters({ weaponType, rarity, search, limit } = {}) {
  let query = db
    .from('characters')
    .select(`
      id,
      name,
      rarity,
      weapon_type,
      image_url,
      description,
      created_at,
      tiers ( tier_rank )
    `)
    .order('name');

  if (weaponType && weaponType !== 'all') {
    query = query.eq('weapon_type', weaponType);
  }
  if (rarity && rarity !== 'all') {
    query = query.eq('rarity', rarity);
  }
  if (search) {
    query = query.ilike('name', `%${search}%`);
  }
  if (limit) {
    query = query.limit(limit);
  }

  const { data, error } = await query;
  if (error) throw error;
  return data || [];
}

/**
 * Fetch a single character by ID with full details (weapons + skills + tier)
 * @param {number|string} id - Character ID
 * @returns {Promise<object>}
 */
async function fetchCharacterById(id) {
  const { data, error } = await db
    .from('characters')
    .select(`
      id,
      name,
      rarity,
      weapon_type,
      image_url,
      description,
      created_at,
      tiers ( tier_rank ),
      weapons (
        id,
        weapon_name,
        skills (
          id,
          skill_name,
          skill_description,
          skill_icon_url,
          skill_type
        )
      )
    `)
    .eq('id', id)
    .single();

  if (error) throw error;
  return data;
}

/**
 * Fetch all tier data grouped by tier_rank
 * @returns {Promise<object>} - { SS: [...chars], S: [...chars], A: [...], B: [...] }
 */
async function fetchTierList() {
  const { data, error } = await db
    .from('tiers')
    .select(`
      tier_rank,
      characters (
        id,
        name,
        image_url,
        rarity,
        weapon_type
      )
    `)
    .order('tier_rank');

  if (error) throw error;

  // Group by tier
  const tierOrder = ['SS', 'S', 'A', 'B', 'C', 'D'];
  const grouped = {};
  tierOrder.forEach(t => { grouped[t] = []; });

  (data || []).forEach(row => {
    if (row.characters && grouped[row.tier_rank] !== undefined) {
      grouped[row.tier_rank].push(row.characters);
    }
  });

  return grouped;
}

/**
 * Upsert a character (insert or update based on name)
 * @param {object} characterData
 * @returns {Promise<object>}
 */
async function upsertCharacter(characterData) {
  const { data, error } = await db
    .from('characters')
    .upsert(characterData, { onConflict: 'name' })
    .select()
    .single();

  if (error) throw error;
  return data;
}

/**
 * Upsert tier ranking for a character
 * @param {number} characterId
 * @param {string} tierRank - SS, S, A, B, C, D
 * @returns {Promise<object>}
 */
async function upsertTier(characterId, tierRank) {
  const { data, error } = await db
    .from('tiers')
    .upsert({ character_id: characterId, tier_rank: tierRank }, { onConflict: 'character_id' })
    .select()
    .single();

  if (error) throw error;
  return data;
}

/**
 * Insert a weapon for a character
 * @param {number} characterId
 * @param {string} weaponName
 * @returns {Promise<object>}
 */
async function insertWeapon(characterId, weaponName) {
  const { data, error } = await db
    .from('weapons')
    .insert({ character_id: characterId, weapon_name: weaponName })
    .select()
    .single();

  if (error) throw error;
  return data;
}

/**
 * Insert a skill for a weapon
 * @param {number} weaponId
 * @param {object} skillData - { skill_name, skill_description, skill_icon_url, skill_type }
 * @returns {Promise<object>}
 */
async function insertSkill(weaponId, skillData) {
  const { data, error } = await db
    .from('skills')
    .insert({ weapon_id: weaponId, ...skillData })
    .select()
    .single();

  if (error) throw error;
  return data;
}

/**
 * Delete a character and all related data (CASCADE handles weapons/skills/tiers)
 * @param {number} id
 */
async function deleteCharacter(id) {
  const { error } = await db
    .from('characters')
    .delete()
    .eq('id', id);

  if (error) throw error;
}

/**
 * Get distinct weapon types from characters table
 * @returns {Promise<string[]>}
 */
async function fetchWeaponTypes() {
  const { data, error } = await db
    .from('characters')
    .select('weapon_type')
    .not('weapon_type', 'is', null);

  if (error) throw error;
  return [...new Set((data || []).map(c => c.weapon_type).filter(Boolean))].sort();
}

// ============================================================
// Auth Helpers
// ============================================================

async function signIn(email, password) {
  const { data, error } = await db.auth.signInWithPassword({ email, password });
  if (error) throw error;
  return data;
}

async function signOut() {
  const { error } = await db.auth.signOut();
  if (error) throw error;
}

async function getCurrentUser() {
  const { data: { user } } = await db.auth.getUser();
  return user;
}

// ============================================================
// Export for Node.js (import-characters.js)
// ============================================================
if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    db: getSupabaseClient(),
    fetchCharacters,
    fetchCharacterById,
    fetchTierList,
    upsertCharacter,
    upsertTier,
    insertWeapon,
    insertSkill,
    deleteCharacter,
    fetchWeaponTypes,
    SUPABASE_URL,
    SUPABASE_ANON_KEY,
  };
}
