CREATE INDEX idx_observations_geography ON observations USING GIST ((location::geography));
