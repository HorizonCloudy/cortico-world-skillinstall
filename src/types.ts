/**
 * 技能管理器的数据形状。
 *
 * 这里**没有厂商注册表**：来源是 git / url / local 三档任意值，
 * 与只读目录 World（skillhub）彻底解耦——那边负责「有什么」，这边负责「装什么」，靠参数衔接。
 */

export type SourceKind = 'git' | 'url' | 'local';

export interface SourceSpec {
  readonly kind: SourceKind;
  /** git：`owner/repo`。 */
  readonly repo?: string;
  /** git：分支 / 标签 / commit，缺省 main。 */
  readonly ref?: string;
  /** git：仓库内含 `SKILL.md` 的目录（也可直接给到 `…/SKILL.md`）。 */
  readonly path?: string;
  /** url：https 直链，指向单个文本文件。 */
  readonly url?: string;
  /** local：本机绝对路径，指向一个 skill 目录。 */
  readonly localPath?: string;
  /** 许可声明，原样记录，不做判定。 */
  readonly license?: string;
}

/** 落盘时记进清单的来源（比 spec 多一个尽力而为解析到的 commit）。 */
export interface SourceRecord extends SourceSpec {
  readonly commit?: string;
}

/** 一个待写入的文件。 */
export interface SkillFile {
  /** skill 目录内的相对路径。 */
  readonly path: string;
  readonly bytes: number;
  readonly text: string;
}

export interface FetchedSkill {
  readonly files: SkillFile[];
  readonly skipped: string[];
  readonly commit?: string;
}

export type FindingCode =
  | 'ignore-instructions'
  | 'pipe-to-shell'
  | 'base64-blob'
  | 'eval'
  | 'rm-rf'
  | 'executable'
  | 'huge-link';

export interface AuditFinding {
  readonly code: FindingCode;
  /** 命中的文件（相对路径）。 */
  readonly path: string;
  /** 命中片段，压到 120 字以内。 */
  readonly excerpt: string;
}

export interface Preview {
  name: string;
  source: SourceRecord;
  files: SkillFile[];
  bytes: number;
  /** 目标目录（绝对路径）。 */
  targetDir: string;
  /** 已存在同名安装。 */
  exists: boolean;
  audit: AuditFinding[];
  skipped: string[];
}

export interface FetchOpts {
  timeoutMs: number;
  token: string;
  signal?: AbortSignal;
}

export interface LocalReadLimits {
  maxFiles: number;
  maxBytes: number;
}

export interface InstallDeps {
  now(): number;
  /** git 来源：列目录 + 取正文。实现在 `fetch-git.ts`。 */
  fetchGit(spec: SourceSpec & { repo: string }, opts: FetchOpts, limits: LocalReadLimits): Promise<FetchedSkill>;
  /** url 来源：取单个文件。实现在 `fetch-url.ts`。 */
  fetchUrl(spec: SourceSpec & { url: string }, opts: FetchOpts, limits: LocalReadLimits): Promise<FetchedSkill>;
  /** local 来源：读本机目录。实现在 `read-local.ts`。 */
  readLocal(spec: SourceSpec & { localPath: string }, limits: LocalReadLimits): Promise<FetchedSkill>;
  mkdir(path: string): Promise<void>;
  writeFile(path: string, text: string): Promise<void>;
  rename(from: string, to: string): Promise<void>;
  rm(path: string): Promise<void>;
  readFile(path: string): Promise<string>;
  exists(path: string): Promise<boolean>;
  /** 只用于回收站保留策略（`trashKeep`）。 */
  readdir(path: string): Promise<string[]>;
}

export interface ManifestEntry {
  name: string;
  source: SourceRecord;
  installedAt: string;
  files: string[];
  bytes: number;
  targetDir: string;
  /**
   * 停用中。停用 = 目录在 `<targetDir>/.disabled/<name>`，启用 = 在 `<targetDir>/<name>`。
   * 只挪位置、不删内容，所以停用是可逆的；老清单没有这个字段时按 false 读。
   */
  disabled: boolean;
}

export interface InstalledManifest {
  version: 2;
  installed: Record<string, ManifestEntry>;
}
