const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { root } = require('./el.cjs');

const entries = [
  'bin/yhwh-gtk',
  'share/man/man1/yhwh-gtk.1',
  'share/applications/com.thedynamiclinker.Sinammon.desktop',
  'share/icons/hicolor/scalable/apps/yhwh-gtk.svg',
];
const sources = [...entries, 'src/tools/gtk', 'src/yhwh-gtk/app', 'src/yhwh-gtk/src'];
const exists = filename => fs.existsSync(filename) || fs.lstatSync(filename, { throwIfNoEntry: false }) !== undefined;
const ownLink = (file, target) => fs.lstatSync(file, { throwIfNoEntry: false })?.isSymbolicLink() && fs.readlinkSync(file) === target;

function install(prefix, remove) {
  const runtime = path.join(prefix, 'lib/yhwh-gtk');
  const marker = path.join(runtime, '.yhwh-gtk-install');
  const links = entries.map(entry => {
    const filename = path.join(prefix, entry);
    return [filename, path.relative(path.dirname(filename), path.join(runtime, entry))];
  });
  const managed = fs.existsSync(marker) && !fs.lstatSync(runtime).isSymbolicLink();
  if (remove) {
    for (const [filename, target] of links) {
      if (ownLink(filename, target)) fs.unlinkSync(filename);
    }
    if (managed) fs.rmSync(runtime, { recursive: true });
    return;
  }
  if (exists(runtime) && !managed) throw new Error('A different file already exists at ' + runtime);
  for (const [filename, target] of links) {
    if (exists(filename) && !ownLink(filename, target)) throw new Error('A different file already exists at ' + filename);
  }

  fs.mkdirSync(path.dirname(runtime), { recursive: true });
  const staging = fs.mkdtempSync(path.join(path.dirname(runtime), '.yhwh-gtk-'));
  const payload = path.join(staging, 'payload');
  const previous = path.join(staging, 'previous');
  try {
    for (const entry of sources) {
      const destination = path.join(payload, entry);
      fs.mkdirSync(path.dirname(destination), { recursive: true });
      fs.cpSync(path.join(root, entry), destination, { recursive: true });
    }
    fs.writeFileSync(path.join(payload, path.basename(marker)), 'yhwh-gtk\n');
    if (managed) fs.renameSync(runtime, previous);
    try {
      fs.renameSync(payload, runtime);
    } catch (error) {
      if (managed) fs.renameSync(previous, runtime);
      throw error;
    }
    for (const [filename, target] of links) {
      if (ownLink(filename, target)) continue;
      fs.mkdirSync(path.dirname(filename), { recursive: true });
      fs.symlinkSync(target, filename);
    }
  } finally {
    fs.rmSync(staging, { recursive: true, force: true });
  }
}

try {
  const prefix = path.resolve(process.argv[3] || path.join(os.homedir(), '.global'));
  install(prefix, process.argv[2] === 'uninstall');
} catch (error) {
  console.error('YHWH GTK installation: ' + error.message);
  process.exitCode = 1;
}
