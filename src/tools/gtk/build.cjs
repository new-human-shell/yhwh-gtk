const fs = require('node:fs/promises');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { createRequire } = require('node:module');
const { root, elRoot } = require('./el.cjs');

const interfaceDir = 'src/yhwh-gtk';
const target = 'safari16';
async function fingerprint(el, requireEl) {
  const hash = createHash('sha256');
  async function include(base, relative) {
    const filename = path.join(base, relative);
    if ((await fs.stat(filename)).isDirectory()) {
      for (const name of (await fs.readdir(filename)).sort()) await include(base, path.join(relative, name));
    } else {
      const stat = await fs.stat(filename, { bigint: true });
      hash.update(JSON.stringify([relative, String(stat.mtimeNs), String(stat.ctimeNs), String(stat.size)]));
    }
  }
  for (const relative of ['src/tools/gtk/build.cjs', interfaceDir + '/src']) await include(root, relative);
  hash.update(el);
  for (const relative of ['src/tools/viewer-assets.cjs', 'src/tools/web-template.cjs', 'src/package-lock.json',
    'src/lib', 'etc/default', 'share/yhwh', 'src/yhwh-default/src', 'include/user.jpg', 'include/root.jpg']) await include(el, relative);
  hash.update(requireEl('esbuild').version);
  hash.update(requireEl('pdfjs-dist/package.json').version);
  return hash.digest('hex').slice(0, 24);
}

async function build(cache = path.join(root, 'var/cache')) {
  const el = elRoot();
  const requireEl = createRequire(path.join(el, 'src/package.json'));
  const directory = path.join(cache, await fingerprint(el, requireEl));
  if (await fs.stat(directory).then(stat => stat.isDirectory(), error => {
    if (error.code !== 'ENOENT') throw error;
    return false;
  })) return directory;
  await fs.mkdir(cache, { recursive: true });
  const stage = await fs.mkdtemp(path.join(cache, '.build-'));
  const esbuild = requireEl('esbuild');
  const common = { absWorkingDir: el, bundle: true, target };
  try {
    await esbuild.build({ ...common, entryPoints: ['src/yhwh-default/src/renderer.js'], outdir: stage, splitting: true,
      format: 'esm', sourcemap: true, loader: { '.md': 'text', '.ttf': 'file', '.png': 'file', '.jpg': 'file' } });
    await esbuild.build({ ...common, entryPoints: [path.join(root, interfaceDir, 'src/bridge.js')], format: 'iife',
      alias: { '@yhwh/el-bridge': path.join(el, 'src/lib/bridge-contract.cjs') },
      globalName: 'SinammonBridge', outfile: path.join(stage, 'bridge.js') });
    await requireEl('./tools/viewer-assets.cjs')(stage);
    await requireEl('./tools/web-template.cjs')(stage, 'renderer');
    // Concurrent launches can race to publish the same complete generation.
    await fs.rename(stage, directory).catch(error => { if (!['ENOTEMPTY', 'EEXIST'].includes(error.code)) throw error; });
    return directory;
  } finally {
    await fs.rm(stage, { recursive: true, force: true });
  }
}
module.exports = { build };
if (require.main === module) build().then(ui => console.log('Built YHWH GTK shared UI: ' + ui)).catch(error => {
  console.error(error.message); process.exitCode = 1;
});
