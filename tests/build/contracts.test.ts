import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdir, mkdtemp, readFile, readdir, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { test, type TestContext } from 'node:test';
import { buildGadget, validateArtifacts } from '../../scripts/build/buildGadget';
import { publish } from '../../scripts/build/publish';
import { checkBoundaries } from '../../scripts/check-boundaries';
import { discoverGadgets, type Gadget } from '../../scripts/gadgets';

const temporaryDirectory = async (t: TestContext): Promise<string> => {
    const root = await mkdtemp(join(tmpdir(), 'mwgadgets-test-'));
    t.after(async () => rm(root, { recursive: true, force: true }));
    return root;
};

await test('discovers only a single index entry per gadget', async (t) => {
    const root = await temporaryDirectory(t);
    for (const [name, files] of [
        ['Script', ['index.tsx', 'style.scss']],
        ['Style', ['index.scss']],
        ['Ambiguous', ['index.ts', 'index.scss']],
        ['Legacy', ['Legacy.ts', 'index.css']],
    ] as const) {
        await mkdir(join(root, name));
        await Promise.all(files.map((file) => writeFile(join(root, name, file), '')));
    }
    const { gadgets, problems } = await discoverGadgets(root);
    assert.deepEqual(
        gadgets.map(({ name, kind }) => [name, kind]),
        [
            ['Script', 'script'],
            ['Style', 'style'],
        ],
    );
    assert.deepEqual(
        problems.map((problem) => problem.split(':')[0]),
        ['Ambiguous', 'Legacy'],
    );
});

await test('rejects missing, unexpected, empty and duplicate artifacts', () => {
    const gadget: Gadget = { name: 'Demo', entry: 'index.ts', kind: 'script' };
    const js = { name: 'Demo.min.js', content: 'script' };
    const map = { name: 'Demo.min.js.map', content: '{}' };
    assert.doesNotThrow(() => validateArtifacts(gadget, [js, map]));
    assert.throws(() => validateArtifacts(gadget, [js]), /min\.js\.map/);
    assert.throws(() => validateArtifacts(gadget, [js, js]), /重名/);
    assert.throws(() => validateArtifacts(gadget, [js, { ...map, content: '' }]), /为空/);
    assert.throws(() => validateArtifacts(gadget, [js, map, { name: 'unexpected.css', content: 'css' }]), /unexpected/);
});

await test('builds a plain script, a Preact gadget with inline CSS, and a standalone stylesheet', async () => {
    const { gadgets } = await discoverGadgets(resolve('src/gadgets'));
    const staging = resolve('.dist-staging');
    for (const name of ['CleanPreload', 'DailyEditStats', 'DisambigLinks']) {
        const gadget = gadgets.find((item) => item.name === name);
        assert.ok(gadget);
        const result = await buildGadget(gadget, staging);
        assert.ok(result.ok, String(result.error));
        const output = result.files.find((file) => file.name.endsWith(gadget.kind === 'style' ? '.css' : '.js'));
        assert.ok(output);
        if (gadget.kind === 'style') {
            assert.match(String(output.content), /mw-disambig/);
        } else {
            assert.match(String(output.content), /function\(/);
            assert.match(String(output.content), /sourceMappingURL=/);
            const map = result.files.find((file) => file.name.endsWith('.map'));
            assert.ok(map);
            const parsed: { sources: string[] } = JSON.parse(String(map.content));
            assert.ok(parsed.sources.includes(`../src/gadgets/${name}/index.ts`));
            if (name === 'DailyEditStats') {
                assert.match(String(output.content), /createElement\(.style./);
                assert.match(String(output.content), /des-root/);
            }
        }
    }
});

await test('publishing replaces the whole dist and drops retired artifacts', async (t) => {
    const root = await temporaryDirectory(t);
    const paths = { dist: join(root, 'dist'), backup: join(root, 'backup'), staging: join(root, 'staging') };
    await mkdir(paths.dist);
    await mkdir(paths.staging);
    await writeFile(join(paths.dist, 'retired.js'), 'old');
    await writeFile(join(paths.staging, 'current.js'), 'new');

    await publish(paths);

    assert.deepEqual(await readdir(paths.dist), ['current.js']);
    assert.equal(await readFile(join(paths.dist, 'current.js'), 'utf8'), 'new');
    assert.deepEqual(await readdir(root), ['dist']);
});

await test('a failed swap rolls back to the complete previous dist', async (t) => {
    const root = await temporaryDirectory(t);
    const paths = { dist: join(root, 'dist'), backup: join(root, 'backup'), staging: join(root, 'missing') };
    await mkdir(paths.dist);
    await writeFile(join(paths.dist, 'old.js'), 'old');

    await assert.rejects(publish(paths), { code: 'ENOENT' });

    assert.equal(await readFile(join(paths.dist, 'old.js'), 'utf8'), 'old');
    assert.deepEqual(await readdir(root), ['dist']);
});

await test('a failed gadget build leaves the published dist untouched', async (t) => {
    const root = await temporaryDirectory(t);
    const gadget = join(root, 'src', 'gadgets', 'Broken');
    await mkdir(gadget, { recursive: true });
    await mkdir(join(root, 'dist'));
    await symlink(resolve('node_modules'), join(root, 'node_modules'), 'junction');
    await writeFile(join(root, 'tsconfig.json'), JSON.stringify({ files: ['input.ts'] }));
    await writeFile(join(root, 'input.ts'), 'export {};');
    await writeFile(join(root, 'dist', 'before.js'), 'unchanged');
    await writeFile(join(gadget, 'index.scss'), '.broken {');

    const result = spawnSync(
        process.execPath,
        ['--import', import.meta.resolve('tsx'), resolve('scripts/build/index.ts')],
        {
            cwd: root,
            encoding: 'utf8',
        },
    );

    assert.equal(result.status, 1, result.stdout + result.stderr);
    assert.match(result.stdout, /Broken.*失败/);
    assert.deepEqual(await readdir(join(root, 'dist')), ['before.js']);
    assert.equal(await readFile(join(root, 'dist', 'before.js'), 'utf8'), 'unchanged');
});

await test('gadget boundaries catch aliases and relative imports without blocking local helpers', async (t) => {
    const root = await temporaryDirectory(t);
    await mkdir(join(root, 'gadgets', 'One'), { recursive: true });
    await mkdir(join(root, 'gadgets', 'Two'), { recursive: true });
    await mkdir(join(root, 'shared'));
    await writeFile(
        join(root, 'gadgets', 'One', 'index.ts'),
        "import './local'; import '../../shared/api'; import '../Two/index';",
    );
    await writeFile(join(root, 'shared', 'api.ts'), "export { fn } from '@/gadgets/One/local';");
    const problems = await checkBoundaries(root);
    assert.equal(problems.length, 2);
    assert.ok(problems.some((problem) => problem.endsWith('../Two/index')));
    assert.ok(problems.some((problem) => problem.endsWith('@/gadgets/One/local')));
});
