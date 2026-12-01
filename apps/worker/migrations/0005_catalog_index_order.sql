-- One composite index supports both domestic and complete public index pagination.
DROP INDEX jobs_order_idx;
DROP INDEX jobs_seen_idx;
DROP INDEX jobs_geography_order_idx;
CREATE INDEX jobs_geography_order_idx ON jobs(geo_scope DESC, sort_at DESC, id DESC);
