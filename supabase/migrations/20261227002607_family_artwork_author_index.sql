-- Cover author_id FK so account deletion does not scan the family gallery.
create index family_artworks_author_fk_idx on public.family_artworks(author_id);
