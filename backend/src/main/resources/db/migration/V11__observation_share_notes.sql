CREATE TABLE observation_share_notes (
    share_id UUID NOT NULL REFERENCES map_shares(id) ON DELETE CASCADE,
    observation_id UUID NOT NULL REFERENCES observations(id) ON DELETE CASCADE,
    body VARCHAR(2000) NOT NULL,
    PRIMARY KEY (share_id, observation_id)
);
