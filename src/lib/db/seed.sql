INSERT OR IGNORE INTO orgs (id, slug, name, created_at) VALUES ('org-dev', 'dev', 'Dev Org', 1711234567890);

INSERT OR IGNORE INTO apps (id, org_id, slug, name, description, system_prompt, model, status, created_at, updated_at)
VALUES (
  'app-demo',
  'org-dev',
  'demo',
  'Demo Agent',
  'A general-purpose agent with web search and file management',
  'You are a helpful assistant. Use your available tools when relevant to the user request.',
  NULL,
  'active',
  1711234567890,
  1711234567890
);

INSERT OR IGNORE INTO app_skills (id, app_id, slug, label, description, enabled, sort_order, created_at)
VALUES ('skill-ws', 'app-demo', 'web-search', 'Web Search', 'Search the web and return results', 1, 0, 1711234567890);

INSERT OR IGNORE INTO app_skills (id, app_id, slug, label, description, enabled, sort_order, created_at)
VALUES ('skill-fm', 'app-demo', 'file-manager', 'File Manager', 'Read and write files in the chat drive', 1, 1, 1711234567890);
