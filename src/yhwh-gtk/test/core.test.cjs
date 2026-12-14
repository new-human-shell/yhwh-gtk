const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const { createReadStream, createWriteStream } = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn, spawnSync } = require('node:child_process');
const { once } = require('node:events');
const readline = require('node:readline');
const { root, elRoot } = require('../../tools/gtk/el.cjs');
const el = elRoot();
const { etc, share } = require(path.join(el, 'src/lib/paths.cjs'));
const { build } = require('../../tools/gtk/build.cjs');

test('the GTK bundle uses the shared template, assets, renderer and bridge', async () => {
  const ui = await build();
  const html = (await fs.readFile(etc('default', 'index.html'), 'utf8'))
    .replaceAll('../../share/yhwh/', './').replaceAll('../../var/tmp/yhwh/default/ui/renderer', './renderer');
  assert.equal(await fs.readFile(path.join(ui, 'index.html'), 'utf8'), html);
  for (const file of ['renderer.js', 'renderer.css', 'bridge.js', 'assets/brand.css', 'pdf.worker.min.mjs']) {
    assert.ok((await fs.stat(path.join(ui, file))).size > 0, file);
  }
  assert.equal(await build(), ui);
});

test('the pipe bridge shares desktop files, prefix configuration and terminal operations', { timeout: 15000 }, async t => {
  const temporary = await fs.mkdtemp(path.join(os.tmpdir(), 'sinammon-test-'));
  const cwd = path.join(temporary, 'workspace');
  const config = path.join(temporary, 'config');
  const installation = path.join(temporary, 'installation prefix');
  const env = { ...process.env, HOME: temporary, PREFIX: installation, PREFIX_FILE: path.join(temporary, 'prefixes'), YHWH_SHELL: 'bash', YHWH_NO_SHELL_RC: '0', YHWH_CONFIG_HOME: config, YHWH_USER_PREFIX: config,
    XDG_RUNTIME_DIR: temporary, YHWH_TAB_ANCHOR: '', SINAMMON_PROFILE: path.join(temporary, 'state'), YHWH_NODE: process.execPath };
  function yhwh(...args) {
    const result = spawnSync(path.join(el, 'bin/yhwh'), args, { cwd, env, encoding: 'utf8' });
    assert.equal(result.status, 0, result.stderr);
    return result.stdout.trimEnd();
  }
  const prefixFile = path.join(temporary, 'shell prefixes');
  await fs.writeFile(path.join(temporary, '.bashrc'), `PREFIX_FILE='${prefixFile}'\n`);
  const prefix = path.join(cwd, '.yhwh', 'etc');
  await fs.mkdir(prefix, { recursive: true });
  await fs.writeFile(path.join(prefix, 'profile'), 'yhwh_stylesheet=theme.css\nyhwh_font_size=21\n');
  await fs.writeFile(path.join(cwd, '.yhwh', 'theme.css'), 'body { color: red; }\n');
  const filename = path.join(cwd, 'notes.md');
  await fs.writeFile(filename, '# First\n');
  const makefile = path.join(cwd, 'Makefile');
  await fs.writeFile(makefile, 'all:\n\t@echo first\n');
  const image = path.join(cwd, 'image.png');
  await fs.copyFile(share('assets', 'icon.png'), image);
  const requests = path.join(temporary, 'requests');
  const responses = path.join(temporary, 'responses');
  assert.equal(spawnSync('mkfifo', [requests, responses], { stdio: 'inherit' }).status, 0);
  // Use Unix pipes like Gio.Subprocess, which launches the production backend.
  const child = spawn('bash', ['-c', 'exec "$3" "$4" --open=notes.md < "$1" > "$2"', 'sinammon-test', requests, responses,
    process.execPath, path.join(root, 'src/yhwh-gtk/app/backend.cjs')], {
    cwd, env, stdio: 'inherit',
  });
  const close = once(child, 'close');
  const writer = createWriteStream(requests);
  const reader = createReadStream(responses);
  t.after(async () => {
    writer.end();
    const stop = setTimeout(() => child.kill('SIGKILL'), 1000);
    try { await close; }
    finally { clearTimeout(stop); reader.destroy(); await fs.rm(temporary, { recursive: true, force: true }); }
  });
  const send = message => writer.write(JSON.stringify(message) + '\n');
  const input = readline.createInterface({ input: reader });
  const messages = [];
  const listeners = new Set();
  input.on('line', line => {
    const message = JSON.parse(line);
    messages.push(message);
    for (const listener of listeners) listener(message);
  });
  function waitFor(predicate) {
    const existing = messages.find(predicate);
    if (existing) return Promise.resolve(existing);
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => { listeners.delete(listener); reject(new Error('Timed out waiting for a GTK message.')); }, 3500);
      function listener(message) {
        if (!predicate(message)) return;
        clearTimeout(timer);
        listeners.delete(listener);
        resolve(message);
      }
      listeners.add(listener);
    });
  }
  let nextID = 0;
  async function call(channel, ...args) {
    const id = ++nextID;
    send({ type: 'call', id, args: [channel, ...args] });
    const response = await waitFor(message => message.type === 'reply' && message.id === id);
    if (response.error) throw new Error(response.error);
    return response.value;
  }
  await waitFor(message => message.type === 'ready');
  const boot = await call('bootstrap');
  assert.equal(boot.interface, 'sinammon');
  assert.equal(boot.workspaceCommandStreams, true);
  assert.equal(boot.initial.path, filename);
  const plugins = await call('plugins', '[]');
  for (const name of ['highlight-mode', 'workspace-commands', 'definitions', 'man'])
    assert.ok(plugins.some(plugin => path.basename(plugin.directory) === name && plugin.source), name);
  assert.equal(await fs.realpath(path.join(temporary, '.rc')), path.join(temporary, '.global/etc/rc'));
  const { startup } = await call('shell:settings', 'read');
  assert.equal(startup.filename, path.join(temporary, '.bashrc'));
  const personal = path.join(temporary, 'my commands');
  await call('shell:settings', 'save', { ...startup, prefix: '', prefixes: [], paths: [personal] });
  assert.ok((await fs.readFile(startup.filename, 'utf8')).includes(personal));
  const tab = await call('focus:new', 'tab', cwd);
  assert.equal(tab.config.values.font_size, '21');
  assert.equal(tab.config.css, 'body { color: red; }\n');
  assert.equal(await call('@-get', 'tab'), cwd);
  assert.equal((await call('shell:prefix', 'tab', 'layout')).prefix, installation);
  await call('focus:new', 'other', temporary);
  await call('focus:order', ['other', 'tab'], 'tab');
  assert.equal(yhwh('ps'), `window\ttab\t@\tcwd\n1\t1\t${temporary}\t${temporary}\n1\t2\t${cwd}\t${cwd}`);
  assert.equal(yhwh('get', 'at'), cwd);
  yhwh('set', 'at', '1', '2', temporary);
  assert.deepEqual((await waitFor(message => message.channel === 'anchor-changed')).value, { id: 'tab', anchor: temporary });
  assert.equal(await call('@-get', 'tab'), temporary);
  assert.equal((await call('shell:prefix', 'tab', 'logos')).bin, path.join(installation, 'bin'));
  assert.equal(yhwh('ps').split('\n')[2], `1\t2\t${temporary}\t${cwd}`);
  await call('focus:close', 'other');
  const namedPlace = path.join(cwd, 'New place');
  assert.deepEqual(await call('name:create', 'tab', { directory: cwd, kind: 'place', type: 'civ', name: 'New place' }),
    { path: namedPlace, directory: true });
  const definition = path.join(namedPlace, 'lib/bash/shaddai_fixture.sh');
  assert.deepEqual(await call('name:create', 'tab', { directory: namedPlace, kind: 'thing', type: 'all', name: 'shaddai_fixture' }),
    { path: definition, directory: false });
  await fs.writeFile(definition, 'export YHWH_FIXTURE=present\n');
  await waitFor(message => message.channel === 'terminal' && message.value.type === 'prompt' && message.value.id === 'tab');
  assert.equal((await call('shell:prefix', 'tab', 'layout')).path.split(':')[0], personal);
  assert.ok((await call('prefix:set', 'tab', namedPlace, true)).includes(namedPlace));
  assert.ok((await fs.readFile(prefixFile, 'utf8')).split('\n').includes(namedPlace));
  await call('terminal:run', 'tab', 'import shaddai_fixture; printf "<import-%s>\\n" "$YHWH_FIXTURE"');
  await waitFor(message => message.channel === 'terminal' && message.value.data?.includes('<import-present>'));
  assert.ok(!(await call('prefix:set', 'tab', namedPlace, false)).includes(namedPlace));
  await call('terminal:run', 'tab', 'if import shaddai_fixture 2>/dev/null; then printf "<prefix-%s>\\n" present; else printf "<prefix-%s>\\n" removed; fi');
  await waitFor(message => message.channel === 'terminal' && message.value.data?.includes('<prefix-removed>'));

  async function runBigShell(transcript, source) {
    // WebKit's JSON message turns the two unused optional arguments into null.
    const id = await call('terminal:run', 'tab', source, undefined, undefined, transcript);
    const done = await waitFor(message => message.channel === 'terminal' &&
      message.value.type === 'workspace-live-done' && message.value.transcript === transcript);
    assert.equal(done.value.id, id);
    assert.equal(done.value.error, undefined);
    const output = messages.filter(message => message.channel === 'terminal' &&
      message.value.type === 'workspace-live-output' && message.value.transcript === transcript);
    assert.ok(output.every(message => message.value.id === id));
    return { id, text: output.map(message => message.value.data).join('') };
  }
  const first = await runBigShell('glass-first', 'glass="same     shell"\ncd -- "New place"\nprintf "<%s:%s>\\n" "$glass" "$PWD"');
  assert.ok(first.text.includes(`<same     shell:${namedPlace}>`), first.text);
  send({ type: 'terminal', args: ['write', { id: first.id, data: 'glass+=":tty"; printf "<tty-%s>\\n" done\r' }] });
  await waitFor(message => message.channel === 'terminal' && message.value.data?.includes('<tty-done>'));
  const second = await runBigShell('glass-second', 'printf "<%s>\\n" "$glass"');
  assert.equal(second.id, first.id);
  assert.ok(second.text.includes('<same     shell:tty>'), second.text);

  const note = await call('file:read', filename);
  await fs.writeFile(filename, '# Elsewhere\n');
  await assert.rejects(call('file:save', filename, '# Mine\n', note.modified), /changed/i);
  const source = await call('file:read', makefile);
  assert.equal(source.kind, 'text');
  assert.equal(source.content, 'all:\n\t@echo first\n');
  await call('file:save', makefile, 'all:\n\t@echo second\n', source.modified);
  assert.equal(await fs.readFile(makefile, 'utf8'), 'all:\n\t@echo second\n');
  await assert.rejects(call('not-a-command'), /Unknown operation/);
  assert.equal((await call('file:read', image)).kind, 'binary');
  const external = call('file:external', image);
  const handoff = await waitFor(message => message.type === 'native' && message.operation === 'openPath');
  assert.deepEqual(handoff.args, [image]);
  send({ type: 'nativeReply', id: handoff.id, value: true });
  await external;
  const media = call('file:read', image, { previewMedia: true });
  const request = await waitFor(message => message.type === 'native' && message.operation === 'media');
  assert.deepEqual(request.args, [image, 'image/png']);
  send({ type: 'nativeReply', id: request.id, value: 'sinammon://app/media/test-image' });
  assert.equal((await media).url, 'sinammon://app/media/test-image');
  const video = call('song:video', 'spread-sheet-music');
  const stream = await waitFor(message => message.type === 'native' && message.operation === 'media' && message.id !== request.id);
  assert.deepEqual(stream.args, [share('assets', 'songs', 'spread-sheet-music.mp4'), 'video/mp4']);
  send({ type: 'nativeReply', id: stream.id, value: 'sinammon://app/media/test-video' });
  assert.equal(await video, 'sinammon://app/media/test-video');
  await assert.rejects(call('song:video', 'exodus'), /no bundled video/);
  send({ type: 'open', args: ['--open=notes.md', '--tab=tab'], cwd });
  assert.deepEqual((await waitFor(message => message.type === 'event' && message.channel === 'open')).value,
    { path: filename, tab: 'tab', theme: null, profiles: false });
  const reloadId = ++nextID;
  send({ type: 'reload', id: reloadId, args: ['tab', filename] });
  const reload = await waitFor(message => message.type === 'reply' && message.id === reloadId);
  assert.equal(reload.error, undefined);
  assert.equal((await call('bootstrap')).initial.path, filename);
  await call('focus:new', 'tab', cwd);
  await call('terminal:run', 'tab', 'sleep 30 & task=$!; printf "<quit-guard-%s>\\n" started; wait "$task"');
  await waitFor(message => message.channel === 'terminal' && message.value.data?.includes('<quit-guard-started>'));
  const quitting = call('window:close');
  const confirmation = await waitFor(message => message.type === 'native' && message.operation === 'confirmQuit');
  send({ type: 'nativeReply', id: confirmation.id, value: false });
  await quitting;
  assert.ok(!messages.some(message => message.type === 'close'));
  await call('focus:close', 'tab');
  send({ type: 'quit' });
  assert.equal((await waitFor(message => message.type === 'event' && message.channel === 'command')).value, 'quit');
  await call('window:close');
  await waitFor(message => message.type === 'close');
  writer.end();
  assert.deepEqual(await close, [0, null]);
  assert.equal(yhwh('ps'), 'window\ttab\t@\tcwd');
});

test('the installer registers the checkout launcher and preserves an existing entry', async t => {
  const data = await fs.mkdtemp(path.join(os.tmpdir(), 'sinammon-desktop-'));
  t.after(() => fs.rm(data, { recursive: true, force: true }));
  const run = () => spawnSync(process.execPath, [path.join(root, 'src/tools/gtk/install.cjs')], {
    env: { ...process.env, XDG_DATA_HOME: data }, stdio: 'ignore',
  });
  for (let attempt = 0; attempt < 2; attempt++) {
    const result = run();
    assert.equal(result.status, 0, result.stderr);
  }
  const entry = path.join(data, 'applications/com.thedynamiclinker.Sinammon.desktop');
  assert.match(await fs.readFile(entry, 'utf8'), /^Name=YHWH GTK$/m);
  await fs.writeFile(entry, 'locally modified');
  assert.equal(run().status, 1);
  assert.equal(await fs.readFile(entry, 'utf8'), 'locally modified');
});
