/**
 * 安装前的正文扫描。纯函数，不碰磁盘也不联网。
 *
 * 命中不阻断——它只把风险摆到预览里让人看见。真正挡住危险动作的是「永不执行」与「默认禁止写入」。
 */
import type { AuditFinding, SkillFile } from './types.ts';

interface Rule {
  code: AuditFinding['code'];
  test: RegExp;
}

const RULES: readonly Rule[] = [
  { code: 'ignore-instructions', test: /ignore\s+(all\s+)?(previous|prior|above)\s+instructions/i },
  { code: 'pipe-to-shell', test: /\|\s*(?:ba|zsh|powershell|cmd)\b|curl[^\n]{0,200}\|\s*sh/i },
  { code: 'base64-blob', test: /base64\s+-d|[A-Za-z0-9+/]{400,}={0,2}/ },
  { code: 'eval', test: /\beval\s*\(|\bnew\s+Function\s*\(/ },
  { code: 'rm-rf', test: /rm\s+-rf\s+[~/]/ },
  { code: 'huge-link', test: /https?:\/\/\S{300,}/ },
];

const EXECUTABLE = /\.(sh|bat|cmd|ps1|exe|dll|so|dylib|msi|vbs|jar)$/i;

export const MAX_EXCERPT = 120;

export function auditSkill(files: readonly SkillFile[]): AuditFinding[] {
  const findings: AuditFinding[] = [];
  for (const file of files) {
    if (EXECUTABLE.test(file.path)) {
      findings.push({ code: 'executable', path: file.path, excerpt: file.path.slice(0, MAX_EXCERPT) });
    }
    for (const rule of RULES) {
      const match = rule.test.exec(file.text);
      if (!match) continue;
      const start = Math.max(0, match.index - 30);
      const excerpt = file.text.slice(start, start + MAX_EXCERPT).replace(/\s+/g, ' ').trim();
      findings.push({ code: rule.code, path: file.path, excerpt });
    }
  }
  return findings;
}

/** 把命中码翻成一句人话，预览里用。 */
export function describeFinding(code: AuditFinding['code']): string {
  switch (code) {
    case 'ignore-instructions':
      return '正文里出现「忽略此前的指令」一类话术，可能试图改写你的行为';
    case 'pipe-to-shell':
      return '正文里有把下载内容直接交给 shell 执行的命令';
    case 'base64-blob':
      return '正文里有大段 base64 或解码命令';
    case 'eval':
      return '正文里有 eval / new Function';
    case 'rm-rf':
      return '正文里有删除指令';
    case 'executable':
      return '这个文件是可执行/脚本后缀（本 World 只写不跑）';
    case 'huge-link':
      return '正文里有超长链接';
    default:
      return code;
  }
}
