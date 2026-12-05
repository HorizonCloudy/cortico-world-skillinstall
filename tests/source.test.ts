import { describe, expect, it } from 'vitest';
import { deriveName, parseSource, readFrontmatterName, sourceLabel } from '../src/source.ts';
import type { SkillFile } from '../src/types.ts';

const md = (text: string): SkillFile => ({ path: 'SKILL.md', bytes: text.length, text });

describe('来源解析', () => {
  it('git：缺省 ref=main，完整仓地址也认', () => {
    const parsed = parseSource({ source: 'git', repo: 'https://github.com/anthropics/skills', path: 'skills/pdf' });
    expect('spec' in parsed).toBe(true);
    if (!('spec' in parsed)) return;
    expect(parsed.spec).toEqual({ kind: 'git', repo: 'anthropics/skills', ref: 'main', path: 'skills/pdf' });
  });

  it('git：path 指到 SKILL.md 时自动退成目录', () => {
    const parsed = parseSource({ source: 'git', repo: 'o/r', ref: 'dev', path: '/skills/pdf/SKILL.md' });
    expect('spec' in parsed).toBe(true);
    if (!('spec' in parsed)) return;
    expect(parsed.spec.path).toBe('skills/pdf');
  });

  it('git：path 跳目录被拒', () => {
    const parsed = parseSource({ source: 'git', repo: 'o/r', path: '../etc' });
    expect(parsed).toEqual({ error: expect.stringContaining('path 不合规') });
  });

  it('url：只收 https 且要文本扩展名', () => {
    expect(parseSource({ source: 'url', url: 'http://x.dev/a.md' })).toEqual({ error: expect.stringContaining('https') });
    expect(parseSource({ source: 'url', url: 'https://x.dev/a.exe' })).toEqual({ error: expect.stringContaining('不是文本') });
    const ok = parseSource({ source: 'url', url: 'https://x.dev/a.md', license: 'MIT' });
    expect('spec' in ok && ok.spec.license).toBe('MIT');
  });

  it('local：必须绝对路径', () => {
    expect(parseSource({ source: 'local', localPath: './skills/pdf' })).toEqual({
      error: expect.stringContaining('绝对路径'),
    });
  });

  it('未知形状被拒', () => {
    expect(parseSource({ source: 'npm', name: 'x' })).toEqual({ error: expect.stringContaining('git / url / local') });
  });
});

describe('安装名推导', () => {
  it('优先用仓库目录末段', () => {
    expect(deriveName({ kind: 'git', repo: 'o/r', ref: 'main', path: 'skills/pdf' }, [])).toBe('pdf');
  });

  it('目录末段不可用时退回 SKILL.md 的 name', () => {
    const files = [md('---\nname: PDF Tools\ndescription: x\n---\n\n# PDF')];
    expect(readFrontmatterName(files)).toBe('PDF Tools');
    expect(deriveName({ kind: 'git', repo: 'o/r', ref: 'main', path: 'a/b c' }, files)).toBe('pdf-tools');
  });
});

describe('来源描述', () => {
  it('git 来源带 commit 与许可', () => {
    const label = sourceLabel({ kind: 'git', repo: 'o/r', ref: 'main', path: 'skills/pdf', commit: 'abcdef1234567', license: 'MIT' });
    expect(label).toBe('git o/r@main:skills/pdf｜commit abcdef123456｜许可 MIT');
  });
});
