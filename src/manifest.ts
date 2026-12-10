/** 已装清单的读写。文件放在 dataDir，文件名带 World id 前缀。 */
import type { InstalledManifest, ManifestEntry, SourceRecord } from './types.ts';

export const MANIFEST_FILE = 'skillinstall-manifest.json';
/** 每个 skill 的来源追溯副本，便于人工对账。 */
export const SOURCES_DIR = 'skillinstall-sources';

export function manifestPath(dataDir: string): string {
  return `${dataDir.replace(/[\\/]+$/, '')}/${MANIFEST_FILE}`;
}

export function sourceRecordPath(dataDir: string, name: string): string {
  return `${dataDir.replace(/[\\/]+$/, '')}/${SOURCES_DIR}/${name}.json`;
}

export function emptyManifest(): InstalledManifest {
  return { version: 2, installed: {} };
}

/**
 * 清单里的来源记录。kind 只校验是字符串：清单可能来自更新版本，
 * 未知 kind 原样保留（下次保存不丢条目），已知字段逐一保留。
 */
function parseSource(value: unknown): SourceRecord | null {
  if (!value || typeof value !== 'object') return null;
  const node = value as Record<string, unknown>;
  const kind = node.kind;
  if (typeof kind !== 'string' || !kind) return null;
  const record: Record<string, unknown> = { kind };
  for (const key of ['repo', 'ref', 'path', 'url', 'localPath', 'id', 'marketBase', 'license', 'commit', 'marketHash'] as const) {
    if (typeof node[key] === 'string') record[key] = node[key];
  }
  return record as unknown as SourceRecord;
}

export function parseManifest(raw: string): InstalledManifest {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return emptyManifest();
  }
  if (!parsed || typeof parsed !== 'object') return emptyManifest();
  const obj = parsed as { version?: unknown; installed?: unknown };
  if (obj.version !== 2 || !obj.installed || typeof obj.installed !== 'object') return emptyManifest();

  const installed: Record<string, ManifestEntry> = {};
  for (const [name, value] of Object.entries(obj.installed as Record<string, unknown>)) {
    const entry = value as Partial<ManifestEntry> | null;
    if (!entry || typeof entry.installedAt !== 'string') continue;
    const source = parseSource(entry.source);
    if (!source) continue;
    installed[name] = {
      name,
      source,
      installedAt: entry.installedAt,
      files: Array.isArray(entry.files) ? entry.files.filter((f): f is string => typeof f === 'string') : [],
      bytes: typeof entry.bytes === 'number' ? entry.bytes : 0,
      targetDir: typeof entry.targetDir === 'string' ? entry.targetDir : '',
      // 老清单没有这个字段：默认启用。
      disabled: entry.disabled === true,
    };
  }
  return { version: 2, installed };
}

export function serializeManifest(manifest: InstalledManifest): string {
  return `${JSON.stringify(manifest, null, 2)}\n`;
}
