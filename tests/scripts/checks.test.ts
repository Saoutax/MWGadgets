import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { expect, test } from 'vitest';
import { checkBoundaries } from '../../scripts/checks/boundaries';
import { syncScopes } from '../../scripts/checks/scopes';
import { discoverGadgets, loadGadgets } from '../../scripts/gadgets';
import { projectAt } from '../../scripts/project';
import { temporaryDirectory } from './fixture';

test('discovers only a single index entry per gadget', async () => {
    const root = await temporaryDirectory();
    for (const [name, files] of [
        ['Script', ['index.tsx', 'style.scss']],
        ['Style', ['index.scss']],
        ['Ambiguous', ['index.ts', 'index.scss']],
        ['Legacy', ['Legacy.ts', 'index.css']],
        ['invalid name', ['index.ts']],
    ] as const) {
        await mkdir(join(root, name));
        await Promise.all(files.map(file => writeFile(join(root, name, file), '')));
    }
    const { gadgets, problems } = await discoverGadgets(root);
    expect(gadgets.map(({ name, kind }) => [name, kind])).toEqual([
        ['Script', 'script'],
        ['Style', 'style'],
    ]);
    expect(problems.map(problem => problem.split(':')[0])).toEqual([
        'Ambiguous',
        'Legacy',
        'invalid name',
    ]);
    await expect(loadGadgets(root)).rejects.toThrow(/Ambiguous/);
});

test('an empty gadget tree cannot cause dist to be cleared', async () => {
    await expect(loadGadgets(await temporaryDirectory())).rejects.toThrow('No gadgets found.');
});

test('scope check is read-only; updating preserves unrelated settings', async () => {
    const project = projectAt(await temporaryDirectory());
    for (const name of ['Two', 'One']) {
        const dir = join(project.gadgets, name);
        await mkdir(dir, { recursive: true });
        await writeFile(join(dir, 'index.ts'), '');
    }
    await mkdir(dirname(project.settings), { recursive: true });
    const before = '{"other":true,"conventionalCommits.scopes":["Old"]}';
    await writeFile(project.settings, before);

    await expect(syncScopes(project, true)).rejects.toThrow('out of sync');
    expect(await readFile(project.settings, 'utf8')).toBe(before);
    await expect(syncScopes(project, false)).resolves.toBe(true);
    expect(JSON.parse(await readFile(project.settings, 'utf8'))).toEqual({
        other: true,
        'conventionalCommits.scopes': ['One', 'Two'],
    });
    await expect(syncScopes(project, true)).resolves.toBe(false);
});

test('gadget boundaries catch aliases and relative imports without blocking local helpers', async () => {
    const root = await temporaryDirectory();
    await mkdir(join(root, 'gadgets', 'One'), { recursive: true });
    await mkdir(join(root, 'gadgets', 'Two'), { recursive: true });
    await mkdir(join(root, 'shared'));
    await writeFile(
        join(root, 'gadgets', 'One', 'index.ts'),
        "import './local'; import '../../shared/api'; import '../Two/index';",
    );
    await writeFile(join(root, 'shared', 'api.ts'), "export { fn } from '@/gadgets/One/local';");
    const problems = await checkBoundaries(root);
    expect(problems).toHaveLength(2);
    expect(problems.some(problem => problem.endsWith('../Two/index'))).toBe(true);
    expect(problems.some(problem => problem.endsWith('@/gadgets/One/local'))).toBe(true);
});

test('gadget boundaries cover literal dynamic imports, type imports and re-exports', async () => {
    const root = await temporaryDirectory();
    const one = join(root, 'gadgets', 'One');
    await mkdir(one, { recursive: true });
    await mkdir(join(root, 'gadgets', 'Two'));
    await writeFile(
        join(one, 'index.ts'),
        [
            "const load = () => import('../Two/dynamic');",
            "type Value = import('../Two/type').Value;",
            "export * from '../Two/reexport';",
            `const ignored = "import('../Two/not-a-module')";`,
        ].join('\n'),
    );

    expect((await checkBoundaries(root)).map(problem => problem.split(': ').at(-1))).toEqual([
        '../Two/dynamic',
        '../Two/type',
        '../Two/reexport',
    ]);
});
