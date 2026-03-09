/**
 * import-characters.js
 * ============================================================
 * Auto Character Import Script — Seven Deadly Sins: Origin
 *
 * PURPOSE:
 *   Fetches character data from 7dsorigin.gg and imports it
 *   into the Supabase database.
 *
 * USAGE (Node.js):
 *   node js/import-characters.js
 *   node js/import-characters.js --dry-run       # Preview without saving
 *   node js/import-characters.js --char escanor  # Import single character
 *
 * DEPENDENCIES:
 *   npm install @supabase/supabase-js node-fetch cheerio
 *
 * STRATEGY:
 *   1. Fetch /en/characters page → extract character list from JSON-LD
 *   2. For each character, fetch their detail page → extract full data
 *   3. Upsert into Supabase (characters, tiers, weapons, skills)
 * ============================================================
 */

'use strict';

const fetch = require('node-fetch');
const cheerio = require('cheerio');
const { createClient } = require('@supabase/supabase-js');

// ============================================================
// CONFIGURATION — Must match js/supabase.js
// ============================================================
const SUPABASE_URL     = process.env.SUPABASE_URL     || 'https://YOUR_PROJECT_ID.supabase.co';
const SUPABASE_SERVICE_KEY = process.env.SUPABASE_SERVICE_KEY || 'YOUR_SERVICE_ROLE_KEY'; // Use service key for server-side writes
const BASE_URL         = 'https://7dsorigin.gg';
const LOCALE           = 'en';
const REQUEST_DELAY_MS = 800; // Polite delay between requests

// CLI flags
const args = process.argv.slice(2);
const DRY_RUN    = args.includes('--dry-run');
const SINGLE_CHAR = args.includes('--char') ? args[args.indexOf('--char') + 1] : null;

// ============================================================
// Supabase Client (server-side, uses service role key)
// ============================================================
const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_KEY);

// ============================================================
// Logging Utilities
// ============================================================
const log = {
  info:    (msg) => console.log(`[INFO]    ${msg}`),
  success: (msg) => console.log(`[SUCCESS] ${msg}`),
  warn:    (msg) => console.warn(`[WARN]    ${msg}`),
  error:   (msg) => console.error(`[ERROR]   ${msg}`),
  step:    (msg) => console.log(`\n[STEP]    ► ${msg}`),
};

// ============================================================
// HTTP Fetch Helper
// ============================================================
async function fetchPage(url) {
  log.info(`Fetching: ${url}`);
  const res = await fetch(url, {
    headers: {
      'User-Agent': 'Mozilla/5.0 (compatible; 7DSOriginBot/1.0; +https://github.com/7ds-origin-db)',
      'Accept': 'text/html,application/xhtml+xml',
      'Accept-Language': 'en-US,en;q=0.9',
    },
    redirect: 'follow',
    timeout: 15000,
  });

  if (!res.ok) {
    throw new Error(`HTTP ${res.status} for ${url}`);
  }

  return res.text();
}

function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

// ============================================================
// Parsing: Extract character list from /en/characters page
// ============================================================
async function fetchCharacterList() {
  const html = await fetchPage(`${BASE_URL}/${LOCALE}/characters`);
  const $ = cheerio.load(html);

  const characters = [];

  // Primary strategy: JSON-LD ItemList (most reliable)
  $('script[type="application/ld+json"]').each((_, el) => {
    try {
      const data = JSON.parse($(el).html());
      if (data['@type'] === 'ItemList' && Array.isArray(data.itemListElement)) {
        data.itemListElement.forEach(item => {
          const char = item.item || {};
          if (char.name && char.url) {
            const slug = char.url.split('/').pop();
            characters.push({
              name: char.name,
              slug: slug,
              image_url: char.image
                ? (char.image.startsWith('http') ? char.image : `${BASE_URL}${char.image}`)
                : null,
              description: char.description || null,
              url: char.url,
            });
          }
        });
      }
    } catch (e) {
      // Not valid JSON, skip
    }
  });

  // Fallback strategy: scrape character card links from DOM
  if (characters.length === 0) {
    log.warn('JSON-LD strategy returned 0 characters, falling back to DOM scraping...');
    $('a[href*="/characters/"]').each((_, el) => {
      const href = $(el).attr('href');
      const slug = href.split('/').pop();
      if (slug && slug !== 'characters') {
        const img = $(el).find('img').first();
        const nameEl = $(el).find('[class*="name"], [class*="title"], span, p').first();
        characters.push({
          name: nameEl.text().trim() || slug,
          slug: slug,
          image_url: img.attr('src') || img.attr('data-src') || null,
          description: null,
          url: `${BASE_URL}${href}`,
        });
      }
    });
  }

  // Deduplicate by slug
  const seen = new Set();
  return characters.filter(c => {
    if (seen.has(c.slug)) return false;
    seen.add(c.slug);
    return true;
  });
}

// ============================================================
// Parsing: Extract character detail from individual page
// ============================================================
async function fetchCharacterDetail(slug) {
  const url = `${BASE_URL}/${LOCALE}/characters/${slug}`;
  const html = await fetchPage(url);
  const $ = cheerio.load(html);

  const detail = {
    slug,
    name: null,
    rarity: null,
    weapon_type: null,
    image_url: null,
    description: null,
    tier_rank: null,
    weapons: [],
  };

  // ── Strategy 1: JSON-LD VideoGameCharacter ──────────────────
  $('script[type="application/ld+json"]').each((_, el) => {
    try {
      const data = JSON.parse($(el).html());
      if (data['@type'] === 'VideoGameCharacter') {
        detail.name = data.name || null;
        detail.description = data.description || null;
        detail.image_url = data.image
          ? (data.image.startsWith('http') ? data.image : `${BASE_URL}${data.image}`)
          : null;

        // characterAttribute array
        if (Array.isArray(data.characterAttribute)) {
          data.characterAttribute.forEach(attr => {
            if (attr.name === 'Type' || attr.name === 'Weapon') {
              detail.weapon_type = String(attr.value);
            }
            if (attr.name === 'Rarity') {
              const r = parseInt(attr.value, 10);
              detail.rarity = r >= 5 ? 'SSR' : r >= 4 ? 'SR' : 'R';
            }
          });
        }
      }
    } catch (e) {
      // Skip invalid JSON
    }
  });

  // ── Strategy 2: Parse rendered Next.js RSC payload ──────────
  // The page uses Next.js App Router; data is embedded in __next_f.push() calls
  const nextFMatches = html.match(/self\.__next_f\.push\(\[1,(".*?")\]\)/gs) || [];

  for (const match of nextFMatches) {
    try {
      // Extract the string argument
      const jsonStr = match.replace(/^self\.__next_f\.push\(\[1,/, '').replace(/\]\)$/, '');
      const inner = JSON.parse(jsonStr); // This is a JSON-encoded string

      // Look for rarity image path (e.g., gacha_M_Gacha_Card_Grade_05.png = 5 stars = SSR)
      if (!detail.rarity && inner.includes('Gacha_Card_Grade')) {
        const rarityMatch = inner.match(/Gacha_Card_Grade_0?(\d)/);
        if (rarityMatch) {
          const stars = parseInt(rarityMatch[1], 10);
          detail.rarity = stars >= 5 ? 'SSR' : stars >= 4 ? 'SR' : 'R';
        }
      }

      // Look for big character image
      if (!detail.image_url && inner.includes('/images/characters/big/')) {
        const imgMatch = inner.match(/\/images\/characters\/big\/[^"]+\.png/);
        if (imgMatch) {
          detail.image_url = `${BASE_URL}${imgMatch[0]}`;
        }
      }

      // Look for weapon types listed in the page
      if (inner.includes('ItemDivision_') && !detail.weapon_type) {
        const weaponMatch = inner.match(/ItemDivision_(\w+)\.png/);
        if (weaponMatch) {
          detail.weapon_type = weaponMatch[1].charAt(0).toUpperCase() + weaponMatch[1].slice(1);
        }
      }

    } catch (e) {
      // Skip
    }
  }

  // ── Strategy 3: DOM scraping fallback ───────────────────────
  if (!detail.name) {
    detail.name = $('h1').first().text().trim().replace(/\s*Build.*$/, '').trim() || slug;
  }

  if (!detail.description) {
    // Look for description section
    const descEl = $('[class*="description"] p, [class*="desc"] p').first();
    if (descEl.length) detail.description = descEl.text().trim();
  }

  // ── Parse Tier from page (if shown) ─────────────────────────
  const tierMatch = html.match(/tier[_-]?rank['":\s]+["']?(SS|S|A|B|C|D)["']?/i);
  if (tierMatch) {
    detail.tier_rank = tierMatch[1].toUpperCase();
  }

  // ── Parse Skills (if available in DOM) ──────────────────────
  // Skills are rendered in weapon-specific sections
  const skillSections = $('[class*="skill"], [id*="skill"]');
  if (skillSections.length > 0) {
    let currentWeapon = null;

    skillSections.each((_, section) => {
      const $section = $(section);

      // Check if this is a weapon header
      const weaponName = $section.find('[class*="weapon-name"], h3, h4').first().text().trim();
      if (weaponName && weaponName.length < 60) {
        currentWeapon = { weapon_name: weaponName, skills: [] };
        detail.weapons.push(currentWeapon);
      }

      // Extract skills within this section
      $section.find('[class*="skill-card"], [class*="skill-item"]').each((_, skillEl) => {
        const $skill = $(skillEl);
        const skillName = $skill.find('[class*="skill-name"], strong, b').first().text().trim();
        const skillDesc = $skill.find('[class*="skill-desc"], p').first().text().trim();
        const skillIcon = $skill.find('img').first().attr('src');
        const skillType = $skill.find('[class*="skill-type"], [class*="badge"]').first().text().trim();

        if (skillName && currentWeapon) {
          currentWeapon.skills.push({
            skill_name: skillName,
            skill_description: skillDesc || null,
            skill_icon_url: skillIcon
              ? (skillIcon.startsWith('http') ? skillIcon : `${BASE_URL}${skillIcon}`)
              : null,
            skill_type: skillType || 'Active',
          });
        }
      });
    });
  }

  return detail;
}

// ============================================================
// Database: Save a character and related data
// ============================================================
async function saveCharacterToDatabase(detail) {
  if (DRY_RUN) {
    log.info(`[DRY RUN] Would save: ${detail.name} (${detail.rarity}, ${detail.weapon_type})`);
    return;
  }

  // 1. Upsert character
  const { data: char, error: charErr } = await supabase
    .from('characters')
    .upsert({
      name:        detail.name,
      rarity:      detail.rarity,
      weapon_type: detail.weapon_type,
      image_url:   detail.image_url,
      description: detail.description,
    }, { onConflict: 'name' })
    .select()
    .single();

  if (charErr) throw new Error(`Failed to upsert character "${detail.name}": ${charErr.message}`);
  log.success(`Saved character: ${char.name} (ID: ${char.id})`);

  // 2. Upsert tier (if available)
  if (detail.tier_rank) {
    const { error: tierErr } = await supabase
      .from('tiers')
      .upsert({ character_id: char.id, tier_rank: detail.tier_rank }, { onConflict: 'character_id' });

    if (tierErr) log.warn(`Failed to save tier for ${char.name}: ${tierErr.message}`);
    else log.success(`Saved tier: ${detail.tier_rank} for ${char.name}`);
  }

  // 3. Insert weapons and skills (only if we have new data)
  if (detail.weapons && detail.weapons.length > 0) {
    // Delete existing weapons first to avoid duplicates
    await supabase.from('weapons').delete().eq('character_id', char.id);

    for (const weapon of detail.weapons) {
      const { data: w, error: wErr } = await supabase
        .from('weapons')
        .insert({ character_id: char.id, weapon_name: weapon.weapon_name })
        .select()
        .single();

      if (wErr) {
        log.warn(`Failed to insert weapon "${weapon.weapon_name}": ${wErr.message}`);
        continue;
      }

      log.info(`  Saved weapon: ${w.weapon_name} (ID: ${w.id})`);

      for (const skill of (weapon.skills || [])) {
        const { error: sErr } = await supabase
          .from('skills')
          .insert({ weapon_id: w.id, ...skill });

        if (sErr) log.warn(`  Failed to insert skill "${skill.skill_name}": ${sErr.message}`);
        else log.info(`    Saved skill: ${skill.skill_name}`);
      }
    }
  }

  return char;
}

// ============================================================
// Main Import Pipeline
// ============================================================
async function runImport() {
  log.step('Starting 7DS Origin Character Import');
  log.info(`Mode: ${DRY_RUN ? 'DRY RUN (no database writes)' : 'LIVE'}`);
  log.info(`Target: ${BASE_URL}`);

  if (DRY_RUN) {
    log.warn('DRY RUN mode — no data will be written to Supabase.');
  }

  // Step 1: Get character list
  log.step('Fetching character list...');
  let characterList;

  try {
    characterList = await fetchCharacterList();
  } catch (err) {
    log.error(`Failed to fetch character list: ${err.message}`);
    process.exit(1);
  }

  // Filter to single character if --char flag is used
  if (SINGLE_CHAR) {
    characterList = characterList.filter(c =>
      c.slug.toLowerCase() === SINGLE_CHAR.toLowerCase() ||
      c.name.toLowerCase() === SINGLE_CHAR.toLowerCase()
    );
    if (characterList.length === 0) {
      log.error(`Character "${SINGLE_CHAR}" not found in the list.`);
      process.exit(1);
    }
  }

  log.success(`Found ${characterList.length} characters to import.`);

  // Step 2: Process each character
  const results = { success: 0, failed: 0, skipped: 0 };

  for (let i = 0; i < characterList.length; i++) {
    const charInfo = characterList[i];
    log.step(`[${i + 1}/${characterList.length}] Processing: ${charInfo.name}`);

    try {
      // Fetch detail page
      const detail = await fetchCharacterDetail(charInfo.slug);

      // Merge list-level data with detail-level data
      if (!detail.image_url && charInfo.image_url) detail.image_url = charInfo.image_url;
      if (!detail.description && charInfo.description) detail.description = charInfo.description;
      if (!detail.name) detail.name = charInfo.name;

      // Validate minimum required fields
      if (!detail.name) {
        log.warn(`Skipping ${charInfo.slug}: could not extract name.`);
        results.skipped++;
        continue;
      }

      // Save to database
      await saveCharacterToDatabase(detail);
      results.success++;

    } catch (err) {
      log.error(`Failed to process ${charInfo.name}: ${err.message}`);
      results.failed++;
    }

    // Polite delay between requests
    if (i < characterList.length - 1) {
      await sleep(REQUEST_DELAY_MS);
    }
  }

  // Step 3: Summary
  log.step('Import Complete');
  log.info(`✅ Success: ${results.success}`);
  log.info(`⚠️  Skipped: ${results.skipped}`);
  log.info(`❌ Failed:  ${results.failed}`);

  if (DRY_RUN) {
    log.warn('DRY RUN — no data was written. Remove --dry-run to save to database.');
  }
}

// ============================================================
// Entry Point
// ============================================================
runImport().catch(err => {
  log.error(`Unhandled error: ${err.message}`);
  console.error(err.stack);
  process.exit(1);
});
