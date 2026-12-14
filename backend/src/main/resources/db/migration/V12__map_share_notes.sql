ALTER TABLE map_shares ADD COLUMN recipient_note TEXT NOT NULL DEFAULT '';

UPDATE map_shares s
SET recipient_note = notes.body
FROM (
    SELECT n.share_id, string_agg(n.body, E'\n\n' ORDER BY o.observed_on, o.id) AS body
    FROM observation_share_notes n
    JOIN observations o ON o.id = n.observation_id
    JOIN map_shares source ON source.id = n.share_id AND source.map_id = o.map_id
    GROUP BY n.share_id
) notes
WHERE notes.share_id = s.id;

DROP TABLE observation_share_notes;
