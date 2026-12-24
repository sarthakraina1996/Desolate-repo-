-- The files on a board (a PDF, pictures) are kept once, apart from the versions that show them. A version
-- made before this holds its files itself and has no rows here.
CREATE TABLE board_media (
  tenant_id TEXT NOT NULL,
  board_id TEXT NOT NULL,
  version INTEGER NOT NULL,
  sha256 TEXT NOT NULL,
  size_bytes INTEGER NOT NULL,
  PRIMARY KEY (tenant_id, board_id, version, sha256),
  FOREIGN KEY (tenant_id, board_id, version) REFERENCES board_versions(tenant_id, board_id, version) ON DELETE CASCADE
);
CREATE INDEX board_media_sha ON board_media (tenant_id, sha256);

DROP VIEW IF EXISTS stored_files;
CREATE VIEW stored_files AS
  SELECT b.tenant_id, b.owner_id, v.sha256, v.size_bytes FROM board_versions v JOIN boards b ON b.tenant_id = v.tenant_id AND b.id = v.board_id WHERE b.deleted_at IS NULL
  UNION ALL SELECT b.tenant_id, b.owner_id, m.sha256, m.size_bytes FROM board_media m JOIN boards b ON b.tenant_id = m.tenant_id AND b.id = m.board_id WHERE b.deleted_at IS NULL
  UNION ALL SELECT tenant_id, owner_id, sheet_sha, sheet_size FROM assignments WHERE sheet_sha IS NOT NULL
  UNION ALL SELECT tenant_id, user_id, sha256, size_bytes FROM assignment_submissions WHERE sha256 IS NOT NULL
  UNION ALL SELECT tenant_id, user_id, pending_sha, pending_size FROM assignment_work WHERE pending_sha IS NOT NULL
  UNION ALL SELECT w.tenant_id, a.owner_id, w.draft_sha, w.draft_size FROM assignment_work w JOIN assignments a ON a.tenant_id = w.tenant_id AND a.id = w.assignment_id WHERE w.draft_sha IS NOT NULL
  UNION ALL SELECT w.tenant_id, a.owner_id, w.result_sha, w.result_size FROM assignment_work w JOIN assignments a ON a.tenant_id = w.tenant_id AND a.id = w.assignment_id WHERE w.result_sha IS NOT NULL;
