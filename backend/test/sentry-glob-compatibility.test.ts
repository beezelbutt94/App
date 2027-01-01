import { mkdtemp, mkdir, writeFile, rm } from "node:fs/promises";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { pathToFileURL } from "node:url";
import { expect, it } from "vitest";

// The Sentry bundler uses glob's Ignore class directly. A major override must
// preserve ordinary file discovery AND the in-memory sourcemap upload filter.
const require = createRequire(import.meta.url);
const root = dirname(require.resolve("@sentry/bundler-plugins/package.json"));

type GlobFiles = (patterns: string[], options: { ignore: string[] }) => Promise<string[]>;
type UploadFilter = (options: { sourcemaps: { assets: string[]; ignore: string[] } }) => (filePath: string) => boolean;

it("keeps Sentry's local asset discovery and upload filter compatible", async () => {
  const dir = await mkdtemp(join(tmpdir(), "koshiyam-sentry-glob-"));
  try {
    const bundle = join(dir, "bundle");
    await mkdir(bundle);
    const main = join(bundle, "main.js");
    const ignored = join(bundle, "ignored.js");
    const map = join(bundle, "main.js.map");
    await Promise.all([writeFile(main, "// fixture"), writeFile(ignored, "// fixture"), writeFile(map, "{}")]);
    const assets = [`${bundle.replaceAll("\\", "/")}/*.js`];
    const ignore = [ignored.replaceAll("\\", "/")];
    const { globFiles } = await import(pathToFileURL(join(root, "build/esm/core/glob.js")).href) as { globFiles: GlobFiles };
    const { createUploadFilter } = await import(pathToFileURL(join(root, "build/esm/core/upload-filter.js")).href) as { createUploadFilter: UploadFilter };
    const result = await globFiles(assets, { ignore });
    expect(result.map((file) => file.replaceAll("\\", "/"))).toEqual([main.replaceAll("\\", "/")]);
    const filter = createUploadFilter({ sourcemaps: { assets, ignore } });
    expect(filter(main)).toBe(true);
    expect(filter(ignored)).toBe(false);
    expect(filter(map)).toBe(false);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
