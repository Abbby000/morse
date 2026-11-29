export const MIGRATIONS = `
PRAGMA journal_mode = WAL;
PRAGMA busy_timeout = 5000;

CREATE TABLE IF NOT EXISTS connect_keys (
  id TEXT PRIMARY KEY,
  provider_id TEXT NOT NULL,
  label TEXT NOT NULL,
  fingerprint TEXT NOT NULL,
  iv TEXT NOT NULL,
  auth_tag TEXT NOT NULL,
  ciphertext TEXT NOT NULL,
  key_version INTEGER NOT NULL,
  created_at INTEGER NOT NULL,
  last_used_at INTEGER,
  last_auth_error_at INTEGER,
  disabled INTEGER NOT NULL DEFAULT 0
);
CREATE UNIQUE INDEX IF NOT EXISTS connect_keys_provider_fingerprint
  ON connect_keys (provider_id, fingerprint);

CREATE TABLE IF NOT EXISTS connect_models (
  ref TEXT PRIMARY KEY,
  provider_id TEXT NOT NULL,
  external_id TEXT NOT NULL,
  display_name TEXT NOT NULL,
  context_window INTEGER NOT NULL,
  reasoning_levels TEXT NOT NULL,
  priority INTEGER NOT NULL,
  supported_in_api INTEGER NOT NULL DEFAULT 1,
  fetched_from_key_id TEXT NOT NULL,
  fetched_at INTEGER NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS connect_models_provider_external
  ON connect_models (provider_id, external_id);

CREATE TABLE IF NOT EXISTS connect_agent_state (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  backend TEXT NOT NULL,
  model_ref TEXT,
  key_id TEXT,
  effort TEXT,
  updated_at INTEGER NOT NULL
);
INSERT OR IGNORE INTO connect_agent_state
  (id, backend, model_ref, key_id, effort, updated_at)
  VALUES (1, 'codex', NULL, NULL, NULL, 0);

CREATE TABLE IF NOT EXISTS agent_sessions (
  id TEXT PRIMARY KEY,
  created_at TEXT NOT NULL,
  history TEXT NOT NULL,
  cwd TEXT,
  model TEXT,
  effort TEXT
);
CREATE INDEX IF NOT EXISTS agent_sessions_created_at
  ON agent_sessions (created_at DESC);

CREATE TABLE IF NOT EXISTS agent_decisions (
  id TEXT PRIMARY KEY,
  scope_kind TEXT NOT NULL,
  scope_value TEXT NOT NULL,
  decision TEXT NOT NULL,
  rationale TEXT NOT NULL,
  evidence TEXT NOT NULL,
  created_at TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'accepted',
  confidence REAL NOT NULL DEFAULT 1,
  session_id TEXT,
  checkpoint_id TEXT,
  content_hash TEXT
);
CREATE INDEX IF NOT EXISTS agent_decisions_scope_kind_value
  ON agent_decisions (scope_kind, scope_value);
CREATE INDEX IF NOT EXISTS agent_decisions_session_id
  ON agent_decisions (session_id);
CREATE INDEX IF NOT EXISTS agent_decisions_checkpoint_id
  ON agent_decisions (checkpoint_id);
CREATE INDEX IF NOT EXISTS agent_decisions_content_hash
  ON agent_decisions (content_hash);

CREATE TABLE IF NOT EXISTS agent_decision_edges (
  parent_id TEXT NOT NULL,
  child_id TEXT NOT NULL,
  kind TEXT NOT NULL DEFAULT 'follows',
  created_at TEXT NOT NULL,
  PRIMARY KEY (parent_id, child_id)
);
CREATE INDEX IF NOT EXISTS agent_decision_edges_parent_id
  ON agent_decision_edges (parent_id);

CREATE TABLE IF NOT EXISTS agent_actions (
  id TEXT PRIMARY KEY,
  action TEXT NOT NULL,
  scope_kind TEXT NOT NULL,
  scope_value TEXT NOT NULL,
  evidence TEXT NOT NULL,
  created_at TEXT NOT NULL,
  session_id TEXT,
  checkpoint_id TEXT,
  content_hash TEXT
);
CREATE INDEX IF NOT EXISTS agent_actions_scope_kind_value
  ON agent_actions (scope_kind, scope_value);
CREATE INDEX IF NOT EXISTS agent_actions_session_id
  ON agent_actions (session_id);
CREATE INDEX IF NOT EXISTS agent_actions_checkpoint_id
  ON agent_actions (checkpoint_id);
CREATE INDEX IF NOT EXISTS agent_actions_content_hash
  ON agent_actions (content_hash);

CREATE TABLE IF NOT EXISTS agent_action_links (
  action_id TEXT NOT NULL,
  decision_id TEXT NOT NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY (action_id, decision_id)
);
CREATE INDEX IF NOT EXISTS agent_action_links_decision_id
  ON agent_action_links (decision_id);
`;
