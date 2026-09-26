import { describe, expect, it } from 'vitest';
import { readdirSync, readFileSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO_ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const SKILLS_DIR = join(REPO_ROOT, 'skills');

interface Frontmatter { name?: string; description?: string; [k: string]: unknown }

function parseFrontmatter(text: string): Frontmatter {
  const m = text.match(/^---\r?\n([\s\S]*?)\r?\n---/);
  const fm: Frontmatter = {};
  if (!m || !m[1]) return fm;
  for (const line of m[1].split('\n')) {
    const kv = line.match(/^([A-Za-z0-9_-]+):\s*(.*)$/);
    if (kv && kv[1] !== undefined && kv[2] !== undefined) fm[kv[1]] = kv[2].trim();
  }
  return fm;
}

function skillDirs(): string[] {
  if (!existsSync(SKILLS_DIR)) return [];
  return readdirSync(SKILLS_DIR, { withFileTypes: true })
    .filter(d => d.isDirectory())
    .map(d => d.name)
    .sort();
}

describe('Agent Skills (skills/*/SKILL.md)', () => {
  it('ships at least one skill', () => {
    expect(skillDirs().length).toBeGreaterThan(0);
  });

  for (const dir of skillDirs()) {
    it(`skill '${dir}' has a valid SKILL.md`, () => {
      const path = join(SKILLS_DIR, dir, 'SKILL.md');
      expect(existsSync(path), `${path} must exist`).toBe(true);
      const fm = parseFrontmatter(readFileSync(path, 'utf8'));

      expect(fm.name, 'frontmatter: name is required').toBeTruthy();
      expect(fm.description, 'frontmatter: description is required').toBeTruthy();

      // kebab-case, lowercase
      expect(fm.name).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/);
      // directory name matches frontmatter name
      expect(fm.name).toBe(dir);

      // description must be meaningful, not a stub
      expect(String(fm.description).length).toBeGreaterThan(40);
    });
  }

  it('skill names are unique', () => {
    const names = skillDirs().map(dir =>
      parseFrontmatter(readFileSync(join(SKILLS_DIR, dir, 'SKILL.md'), 'utf8')).name
    );
    expect(new Set(names).size).toBe(names.length);
  });
});
