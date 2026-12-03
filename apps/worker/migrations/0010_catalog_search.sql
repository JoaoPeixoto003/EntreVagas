-- Only durable job metadata is indexed. The temporary source is served from memory.
CREATE VIEW catalog_search_document AS
SELECT rowid, geo_scope,
  coalesce(json_extract(content,'$.title'),'') AS title,
  coalesce(json_extract(content,'$.companyName'),'') AS company,
  coalesce((SELECT group_concat(value,' ') FROM json_each(content,'$.skills')),'') AS skills
FROM jobs;

CREATE VIRTUAL TABLE catalog_search USING fts5(title, company, skills,
  tokenize = "unicode61 remove_diacritics 2 tokenchars '+#'", prefix='2 3');

INSERT INTO catalog_search(rowid,title,company,skills)
SELECT rowid,title,company,skills FROM catalog_search_document
WHERE geo_scope IN ('PORTUGAL_DOMESTIC','INTERNATIONAL_REMOTE_PT_ELIGIBLE');

CREATE TRIGGER catalog_search_insert AFTER INSERT ON jobs
WHEN NEW.geo_scope IN ('PORTUGAL_DOMESTIC','INTERNATIONAL_REMOTE_PT_ELIGIBLE')
BEGIN
  INSERT INTO catalog_search(rowid,title,company,skills)
  SELECT rowid,title,company,skills FROM catalog_search_document WHERE rowid=NEW.rowid;
END;

CREATE TRIGGER catalog_search_delete AFTER DELETE ON jobs
WHEN OLD.geo_scope IN ('PORTUGAL_DOMESTIC','INTERNATIONAL_REMOTE_PT_ELIGIBLE')
BEGIN
  DELETE FROM catalog_search WHERE rowid=OLD.rowid;
END;

CREATE TRIGGER catalog_search_update AFTER UPDATE OF content ON jobs
WHEN OLD.geo_scope IS NOT NEW.geo_scope
  OR json_extract(OLD.content,'$.title') IS NOT json_extract(NEW.content,'$.title')
  OR json_extract(OLD.content,'$.companyName') IS NOT json_extract(NEW.content,'$.companyName')
  OR json_extract(OLD.content,'$.skills') IS NOT json_extract(NEW.content,'$.skills')
BEGIN
  DELETE FROM catalog_search WHERE rowid=OLD.rowid;
  INSERT INTO catalog_search(rowid,title,company,skills)
  SELECT rowid,title,company,skills FROM catalog_search_document WHERE rowid=NEW.rowid
    AND geo_scope IN ('PORTUGAL_DOMESTIC','INTERNATIONAL_REMOTE_PT_ELIGIBLE');
END;

CREATE INDEX jobs_catalog_category_idx
ON jobs(geo_scope,json_extract(content,'$.category'),sort_at DESC,id DESC);
CREATE INDEX jobs_catalog_district_idx
ON jobs(geo_scope,json_extract(content,'$.district'),sort_at DESC,id DESC,json_extract(content,'$.city'));
CREATE INDEX jobs_catalog_work_model_idx
ON jobs(geo_scope,json_extract(content,'$.workModel'),sort_at DESC,id DESC);
