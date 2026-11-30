-- ============================================================
-- Turkish tone edits (docs/tone-tr-edits.md, approved by Buse): two badge texts.
-- Only the "tr" value of description changes; names, ids and logic stay the same.
-- Safe to run more than once.
-- ============================================================
update public.badge_definitions
   set description = jsonb_set(description, '{tr}', to_jsonb('On canlı ders! Gelmeye devam ediyorsun, bütün sır da bu.'::text))
 where id = 'classes-10';

update public.badge_definitions
   set description = jsonb_set(description, '{tr}', to_jsonb('İlk birebir seansın. Güzel bir şeyin başlangıcı.'::text))
 where id = 'coaching-first-session';
