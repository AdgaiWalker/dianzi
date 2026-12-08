#!/usr/bin/env node
/**
 * Automated Framework Neutrality Gate for DIANZI.
 *
 * Scans all active tracked/source files across the repository (paths + contents)
 * and fails non-zero if any hardcoded scenario/domain keyword is present.
 *
 * Usage:
 *   node scripts/check-framework-neutrality.mjs [--root <dir>]
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DEFAULT_ROOT = path.resolve(__dirname, "..");

const FORBIDDEN_CJK_TOKENS = [
  "黑河",
  "食堂",
  "宿舍",
  "选课",
  "教务",
  "社团",
  "校园",
  "新生报到",
  "避坑",
  "学号",
  "学生认证",
  "盘根",
  "指南针",
  "张同学",
  "生活流",
];

const FORBIDDEN_ASCII_TOKENS = [
  "xyzidea",
  "frontlife",
  "frontai",
  "pangen",
  "northstar",
  "heihe",
  "campus",
  "compass",
];

const IGNORED_DIRS = new Set([
  ".git",
  "node_modules",
  "dist",
  "build",
  "coverage",
  ".turbo",
  ".next",
  ".vercel",
  ".vite",
]);

const IGNORED_REL_PATHS = new Set([
  "pnpm-lock.yaml",
  "scripts/check-framework-neutrality.mjs",
]);

const BINARY_EXTENSIONS = new Set([
  ".png",
  ".jpg",
  ".jpeg",
  ".gif",
  ".webp",
  ".ico",
  ".bmp",
  ".avif",
  ".woff",
  ".woff2",
  ".ttf",
  ".otf",
  ".eot",
  ".mp4",
  ".mov",
  ".webm",
  ".mp3",
  ".wav",
  ".pdf",
  ".zip",
  ".gz",
  ".tar",
  ".tgz",
]);

function parseArgs(argv) {
  let rootDir = DEFAULT_ROOT;
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === "--root" && argv[i + 1]) {
      rootDir = path.resolve(argv[i + 1]);
      i += 1;
    }
  }
  return { rootDir };
}

function findTokenMatches(text) {
  const hits = [];
  for (const token of FORBIDDEN_CJK_TOKENS) {
    if (text.includes(token)) {
      hits.push(token);
    }
  }
  const lower = text.toLowerCase();
  for (const token of FORBIDDEN_ASCII_TOKENS) {
    if (lower.includes(token)) {
      hits.push(token);
    }
  }
  return hits;
}

function walkFiles(targetPath, rootDir, collected = []) {
  const stat = fs.statSync(targetPath);
  if (stat.isFile()) {
    const relPath = path.relative(rootDir, targetPath).split(path.sep).join("/") || path.basename(targetPath);
    if (!IGNORED_REL_PATHS.has(relPath)) {
      const ext = path.extname(targetPath).toLowerCase();
      if (!BINARY_EXTENSIONS.has(ext)) {
        collected.push({ fullPath: targetPath, relPath });
      }
    }
    return collected;
  }
  const entries = fs.readdirSync(targetPath, { withFileTypes: true });
  for (const entry of entries) {
    if (entry.name === ".DS_Store") continue;
    const fullPath = path.join(targetPath, entry.name);
    const relPath = path.relative(rootDir, fullPath).split(path.sep).join("/");

    if (entry.isDirectory()) {
      if (IGNORED_DIRS.has(entry.name)) continue;
      walkFiles(fullPath, rootDir, collected);
    } else if (entry.isFile()) {
      if (IGNORED_REL_PATHS.has(relPath)) continue;
      const ext = path.extname(entry.name).toLowerCase();
      if (BINARY_EXTENSIONS.has(ext)) continue;
      collected.push({ fullPath, relPath });
    }
  }
  return collected;
}

function main() {
  const { rootDir } = parseArgs(process.argv.slice(2));
  const files = walkFiles(rootDir, rootDir);
  const violations = [];

  for (const { fullPath, relPath } of files) {
    const pathHits = findTokenMatches(relPath);
    if (pathHits.length > 0) {
      violations.push({
        relPath,
        line: 0,
        tokens: pathHits,
        preview: `[filename/path contains forbidden scenario token]`,
      });
    }

    let content;
    try {
      const buf = fs.readFileSync(fullPath);
      if (buf.includes(0)) continue; // skip binary buffers
      content = buf.toString("utf8");
    } catch (err) {
      console.error(`[neutrality-gate] Failed to read ${relPath}:`, err);
      process.exit(1);
    }

    const lines = content.split(/\r?\n/);
    for (let idx = 0; idx < lines.length; idx += 1) {
      const lineText = lines[idx];
      const lineHits = findTokenMatches(lineText);
      if (lineHits.length > 0) {
        violations.push({
          relPath,
          line: idx + 1,
          tokens: lineHits,
          preview: lineText.trim().slice(0, 140),
        });
      }
    }
  }

  if (violations.length > 0) {
    console.error(
      `[neutrality-gate] FAIL — found ${violations.length} forbidden scenario keyword hit(s) across ${files.length} scanned files:\n`,
    );
    for (const v of violations) {
      const loc = v.line > 0 ? `${v.relPath}:${v.line}` : v.relPath;
      console.error(`  ${loc}  [${v.tokens.join(", ")}]  ${v.preview}`);
    }
    console.error(
      `\nRemove all scenario-specific keywords so DIANZI stays a 100% scenario-agnostic framework.`,
    );
    process.exit(1);
  }

  console.log(
    `[neutrality-gate] PASS — scanned ${files.length} files; 0 forbidden scenario keywords found.`,
  );
}

main();
