import { describe, expect, it } from 'vitest';
import { assertInside, assertSafeName, assertSafeRelPath, joinUnder } from '../src/paths.ts';

describe('paths', () => {
  it('接受合法 skill 名', () => {
    for (const name of ['pdf', 'docx', 'glm-ocr', 'a1', 'x.y_z']) {
      expect(() => assertSafeName(name)).not.toThrow();
    }
  });

  it('拒绝穿越与绝对路径的 skill 名', () => {
    for (const name of ['../evil', 'a/b', 'C:', '.hidden', '', 'a b']) {
      expect(() => assertSafeName(name)).toThrow();
    }
  });

  it('拒绝越界的相对路径', () => {
    for (const path of ['../x', 'a/../../x', '/etc/passwd', 'C:/Windows', 'a\\b', '']) {
      expect(() => assertSafeRelPath(path)).toThrow();
    }
    expect(() => assertSafeRelPath('scripts/run.py')).not.toThrow();
  });

  it('assertInside 只放行根内路径', () => {
    const root = process.platform === 'win32' ? 'C:\\tmp\\root' : '/tmp/root';
    expect(() => assertInside(root, joinUnder(root, 'a'))).not.toThrow();
    const outside = process.platform === 'win32' ? 'C:\\tmp\\other' : '/tmp/other';
    expect(() => assertInside(root, outside)).toThrow();
  });
});
