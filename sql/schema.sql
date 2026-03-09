-- ============================================================
-- 7DS Origin Database — Supabase Schema
-- Run this entire file in the Supabase SQL Editor
-- Project: https://supabase.com/dashboard
-- ============================================================

-- Enable UUID extension (optional, we use BIGINT identity)
-- CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- ============================================================
-- TABLE: characters
-- Stores core character data
-- ============================================================
CREATE TABLE IF NOT EXISTS public.characters (
    id          BIGINT PRIMARY KEY GENERATED ALWAYS AS IDENTITY,
    name        TEXT NOT NULL,
    rarity      TEXT,                    -- SSR, SR, R
    weapon_type TEXT,                    -- Axe, Sword, Staff, etc.
    image_url   TEXT,                    -- Full URL or relative path to character image
    description TEXT,
    created_at  TIMESTAMPTZ DEFAULT now() NOT NULL,
    updated_at  TIMESTAMPTZ DEFAULT now() NOT NULL,
    CONSTRAINT characters_name_unique UNIQUE (name)
);

COMMENT ON TABLE public.characters IS 'Core character data for Seven Deadly Sins: Origin';
COMMENT ON COLUMN public.characters.rarity IS 'Character rarity: SSR, SR, or R';
COMMENT ON COLUMN public.characters.weapon_type IS 'Primary weapon type: Axe, Greatsword, Shield, Staff, etc.';

-- ============================================================
-- TABLE: weapons
-- Each character can have multiple weapon types (Weapon 1, 2, 3)
-- ============================================================
CREATE TABLE IF NOT EXISTS public.weapons (
    id           BIGINT PRIMARY KEY GENERATED ALWAYS AS IDENTITY,
    character_id BIGINT NOT NULL REFERENCES public.characters(id) ON DELETE CASCADE,
    weapon_name  TEXT NOT NULL,
    created_at   TIMESTAMPTZ DEFAULT now() NOT NULL
);

COMMENT ON TABLE public.weapons IS 'Weapons associated with each character';
CREATE INDEX IF NOT EXISTS weapons_character_id_idx ON public.weapons(character_id);

-- ============================================================
-- TABLE: skills
-- Each weapon has multiple skills
-- ============================================================
CREATE TABLE IF NOT EXISTS public.skills (
    id               BIGINT PRIMARY KEY GENERATED ALWAYS AS IDENTITY,
    weapon_id        BIGINT NOT NULL REFERENCES public.weapons(id) ON DELETE CASCADE,
    skill_name       TEXT NOT NULL,
    skill_description TEXT,
    skill_icon_url   TEXT,
    skill_type       TEXT,              -- Active, Passive, Ultimate
    created_at       TIMESTAMPTZ DEFAULT now() NOT NULL
);

COMMENT ON TABLE public.skills IS 'Skills associated with each weapon';
COMMENT ON COLUMN public.skills.skill_type IS 'Skill type: Active, Passive, or Ultimate';
CREATE INDEX IF NOT EXISTS skills_weapon_id_idx ON public.skills(weapon_id);

-- ============================================================
-- TABLE: tiers
-- Tier ranking for each character (one tier per character)
-- ============================================================
CREATE TABLE IF NOT EXISTS public.tiers (
    id           BIGINT PRIMARY KEY GENERATED ALWAYS AS IDENTITY,
    character_id BIGINT NOT NULL REFERENCES public.characters(id) ON DELETE CASCADE,
    tier_rank    TEXT NOT NULL CHECK (tier_rank IN ('SS', 'S', 'A', 'B', 'C', 'D')),
    created_at   TIMESTAMPTZ DEFAULT now() NOT NULL,
    updated_at   TIMESTAMPTZ DEFAULT now() NOT NULL,
    CONSTRAINT tiers_character_id_unique UNIQUE (character_id)
);

COMMENT ON TABLE public.tiers IS 'Tier rankings for characters (SS > S > A > B > C > D)';
CREATE INDEX IF NOT EXISTS tiers_tier_rank_idx ON public.tiers(tier_rank);

-- ============================================================
-- FUNCTION: auto-update updated_at timestamp
-- ============================================================
CREATE OR REPLACE FUNCTION public.update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = now();
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Attach trigger to characters
DROP TRIGGER IF EXISTS set_characters_updated_at ON public.characters;
CREATE TRIGGER set_characters_updated_at
    BEFORE UPDATE ON public.characters
    FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- Attach trigger to tiers
DROP TRIGGER IF EXISTS set_tiers_updated_at ON public.tiers;
CREATE TRIGGER set_tiers_updated_at
    BEFORE UPDATE ON public.tiers
    FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- ============================================================
-- ROW LEVEL SECURITY (RLS)
-- Public read access; authenticated users can write
-- ============================================================

ALTER TABLE public.characters ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.weapons    ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.skills     ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tiers      ENABLE ROW LEVEL SECURITY;

-- Allow anyone to read
CREATE POLICY "Public read characters"
    ON public.characters FOR SELECT USING (true);

CREATE POLICY "Public read weapons"
    ON public.weapons FOR SELECT USING (true);

CREATE POLICY "Public read skills"
    ON public.skills FOR SELECT USING (true);

CREATE POLICY "Public read tiers"
    ON public.tiers FOR SELECT USING (true);

-- Allow authenticated users to insert/update/delete
CREATE POLICY "Auth insert characters"
    ON public.characters FOR INSERT TO authenticated WITH CHECK (true);

CREATE POLICY "Auth update characters"
    ON public.characters FOR UPDATE TO authenticated USING (true);

CREATE POLICY "Auth delete characters"
    ON public.characters FOR DELETE TO authenticated USING (true);

CREATE POLICY "Auth insert weapons"
    ON public.weapons FOR INSERT TO authenticated WITH CHECK (true);

CREATE POLICY "Auth update weapons"
    ON public.weapons FOR UPDATE TO authenticated USING (true);

CREATE POLICY "Auth delete weapons"
    ON public.weapons FOR DELETE TO authenticated USING (true);

CREATE POLICY "Auth insert skills"
    ON public.skills FOR INSERT TO authenticated WITH CHECK (true);

CREATE POLICY "Auth update skills"
    ON public.skills FOR UPDATE TO authenticated USING (true);

CREATE POLICY "Auth delete skills"
    ON public.skills FOR DELETE TO authenticated USING (true);

CREATE POLICY "Auth insert tiers"
    ON public.tiers FOR INSERT TO authenticated WITH CHECK (true);

CREATE POLICY "Auth update tiers"
    ON public.tiers FOR UPDATE TO authenticated USING (true);

CREATE POLICY "Auth delete tiers"
    ON public.tiers FOR DELETE TO authenticated USING (true);

-- ============================================================
-- SAMPLE DATA (Optional — remove in production)
-- Uncomment to seed with example characters for testing
-- ============================================================

/*
INSERT INTO public.characters (name, rarity, weapon_type, image_url, description) VALUES
  ('Escanor',    'SSR', 'Axe',       'https://7dsorigin.gg/images/characters/slot_Escanor_001.png',    'A member of The Seven Deadly Sins bearing the mark of Pride. He wields the magic "Sunshine".'),
  ('Elizabeth',  'SSR', 'Staff',     'https://7dsorigin.gg/images/characters/slot_elizabeth_001.png',  'The third princess of the Kingdom of Liones.'),
  ('Derieri',    'SSR', 'Gauntlets', 'https://7dsorigin.gg/images/characters/slot_Derieri_001.png',    'A Demon of The Ten Commandments bestowed with the Commandment of Purity.'),
  ('Tristan',    'SSR', 'Longsword', 'https://7dsorigin.gg/images/characters/slot_tristan_001.png',    'The son of Meliodas and Elizabeth, and the prince of the Kingdom of Liones.'),
  ('Gilthunder', 'SR',  'Longsword', 'https://7dsorigin.gg/images/characters/slot_gil_thunder_001.png','A Holy Knight of the Kingdom of Liones, wielder of the magic of Thunderbolt.'),
  ('Griamore',   'SR',  'Shield',    'https://7dsorigin.gg/images/characters/slot_griamore_001.png',   'A Holy Knight of Liones, wielder of the magic known as Wall.')
ON CONFLICT (name) DO NOTHING;

INSERT INTO public.tiers (character_id, tier_rank)
SELECT id, 'S'  FROM public.characters WHERE name = 'Escanor'    ON CONFLICT (character_id) DO NOTHING;
INSERT INTO public.tiers (character_id, tier_rank)
SELECT id, 'S'  FROM public.characters WHERE name = 'Elizabeth'  ON CONFLICT (character_id) DO NOTHING;
INSERT INTO public.tiers (character_id, tier_rank)
SELECT id, 'A'  FROM public.characters WHERE name = 'Derieri'    ON CONFLICT (character_id) DO NOTHING;
INSERT INTO public.tiers (character_id, tier_rank)
SELECT id, 'A'  FROM public.characters WHERE name = 'Tristan'    ON CONFLICT (character_id) DO NOTHING;
INSERT INTO public.tiers (character_id, tier_rank)
SELECT id, 'B'  FROM public.characters WHERE name = 'Gilthunder' ON CONFLICT (character_id) DO NOTHING;
INSERT INTO public.tiers (character_id, tier_rank)
SELECT id, 'B'  FROM public.characters WHERE name = 'Griamore'   ON CONFLICT (character_id) DO NOTHING;
*/
