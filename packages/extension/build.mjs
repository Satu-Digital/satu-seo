// Builds the extension into dist/ (load it in chrome://extensions with "Load unpacked").
// `node build.mjs --serve` builds a dev harness into dist-dev/ and serves it on http://localhost:5317,
// running the real panel UI against fixture files in dev/fixtures/.
// `node build.mjs --zip` also writes release/satu-seo-<version>.zip for the Chrome Web Store.
import { cpSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { crc32, deflateRawSync } from "node:zlib";
import { fileURLToPath } from "node:url";
import * as esbuild from "esbuild";

const root = fileURLToPath(new URL(".", import.meta.url));
const serve = process.argv.includes("--serve");
const out = `${root}${serve ? "dist-dev" : "dist"}`;

rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
cpSync(`${root}static`, out, { recursive: true });

const common = {
  bundle: true,
  format: "esm",
  target: "chrome116",
  logLevel: "info",
  legalComments: "none",
  // Keep the shipped code readable: Chrome Web Store reviewers ask for unminified code.
  minify: false,
};

if (serve) {
  rmSync(`${out}/manifest.json`);
  cpSync(`${root}dev/fixtures`, `${out}/fixtures`, { recursive: true });
  const ctx = await esbuild.context({ ...common, entryPoints: { panel: `${root}src/entry-dev.ts` }, outdir: out, sourcemap: true });
  await ctx.watch();
  const { port } = await ctx.serve({ servedir: out, port: 5317, host: "127.0.0.1" });
  console.log(`Dev harness: http://127.0.0.1:${port}/panel.html?scenario=blog`);
} else {
  await esbuild.build({
    ...common,
    entryPoints: { panel: `${root}src/entry-panel.ts`, background: `${root}src/background.ts` },
    outdir: out,
  });
  console.log(`Built extension into ${out}`);
  if (process.argv.includes("--zip")) {
    const { version } = JSON.parse(readFileSync(`${out}/manifest.json`, "utf8"));
    mkdirSync(`${root}release`, { recursive: true });
    const file = `${root}release/satu-seo-${version}.zip`;
    writeFileSync(file, zip(out));
    console.log(`Packed ${file}`);
  }
}

/** A minimal zip writer (deflate, no dependencies). Entries are sorted so the archive is reproducible. */
function zip(dir) {
  const files = [];
  const walk = (rel) => {
    for (const name of readdirSync(`${dir}/${rel}`).sort()) {
      const path = rel ? `${rel}/${name}` : name;
      if (statSync(`${dir}/${path}`).isDirectory()) walk(path);
      else files.push(path);
    }
  };
  walk("");
  const local = [];
  const central = [];
  let offset = 0;
  for (const path of files) {
    const data = readFileSync(`${dir}/${path}`);
    const packed = deflateRawSync(data, { level: 9 });
    const name = Buffer.from(path, "utf8");
    const crc = crc32(data);
    // Fixed timestamp (1980-01-01) keeps the output identical between builds.
    const header = Buffer.alloc(30);
    header.writeUInt32LE(0x04034b50, 0);
    header.writeUInt16LE(20, 4);
    header.writeUInt16LE(0x0800, 6); // UTF-8 names
    header.writeUInt16LE(8, 8); // deflate
    header.writeUInt16LE(0, 10);
    header.writeUInt16LE(0x21, 12);
    header.writeUInt32LE(crc, 14);
    header.writeUInt32LE(packed.length, 18);
    header.writeUInt32LE(data.length, 22);
    header.writeUInt16LE(name.length, 26);
    local.push(header, name, packed);
    const entry = Buffer.alloc(46);
    entry.writeUInt32LE(0x02014b50, 0);
    entry.writeUInt16LE(20, 4);
    entry.writeUInt16LE(20, 6);
    entry.writeUInt16LE(0x0800, 8);
    entry.writeUInt16LE(8, 10);
    entry.writeUInt16LE(0, 12);
    entry.writeUInt16LE(0x21, 14);
    entry.writeUInt32LE(crc, 16);
    entry.writeUInt32LE(packed.length, 20);
    entry.writeUInt32LE(data.length, 24);
    entry.writeUInt16LE(name.length, 28);
    entry.writeUInt32LE(offset, 42);
    central.push(entry, name);
    offset += header.length + name.length + packed.length;
  }
  const centralSize = central.reduce((n, b) => n + b.length, 0);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(files.length, 8);
  end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(centralSize, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...local, ...central, end]);
}
