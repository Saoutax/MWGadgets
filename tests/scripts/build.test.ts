import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { buildProject } from '../../scripts/build/build';
import { bundleGadget, validateArtifacts } from '../../scripts/build/bundle';
import { type Gadget, loadGadgets } from '../../scripts/gadgets';
import { projectAt } from '../../scripts/project';
import { temporaryDirectory } from './fixture';

test('rejects missing, unexpected, empty and duplicate artifacts', () => {
    const gadget: Gadget = { name: 'Demo', entry: 'index.ts', kind: 'script' };
    const js = { name: 'Demo.min.js', content: 'script' };
    const map = { name: 'Demo.min.js.map', content: '{}' };
    expect(() => validateArtifacts(gadget, [js, map])).not.toThrow();
    expect(() => validateArtifacts(gadget, [js])).toThrow(/min\.js\.map/);
    expect(() => validateArtifacts(gadget, [js, js])).toThrow(/Duplicate artifact names/);
    expect(() => validateArtifacts(gadget, [js, { ...map, content: '' }])).toThrow(
        /artifact is empty/,
    );
    expect(() =>
        validateArtifacts(gadget, [js, map, { name: 'unexpected.css', content: 'css' }]),
    ).toThrow(/unexpected/);
});

const loadTestGadget = async (name: string) => {
    const project = projectAt();
    const gadget = (await loadGadgets(project.gadgets)).find(item => item.name === name);
    if (!gadget) {
        throw new Error(`Missing test gadget ${name}`);
    }
    return { project, gadget };
};

test('builds DisambigLinks with its expected style output', async () => {
    const { project, gadget } = await loadTestGadget('DisambigLinks');
    const artifacts = await bundleGadget(project, gadget);
    expect(artifacts.map(({ name: file }) => file)).toEqual(['DisambigLinks.min.css']);
    expect(String(artifacts[0]?.content)).toMatch(/mw-disambig/);
});

test.each(['CleanPreload', 'DailyEditStats'])(
    'builds %s with its expected runtime output',
    async name => {
        const { project, gadget } = await loadTestGadget(name);
        const artifacts = await bundleGadget(project, gadget);

        const js = String(artifacts.find(({ name: file }) => file.endsWith('.js'))?.content);
        expect(js).toMatch(/function\(/);
        expect(js).toContain(`sourceMappingURL=${name}.min.js.map`);
        const map = artifacts.find(({ name: file }) => file.endsWith('.map'));
        const parsed: { sources: string[] } = JSON.parse(String(map?.content));
        expect(parsed.sources).toContain(`../src/gadgets/${name}/index.ts`);
    },
);

test('inlines styles into DailyEditStats bundle', async () => {
    const { project, gadget } = await loadTestGadget('DailyEditStats');
    const artifacts = await bundleGadget(project, gadget);
    const js = String(artifacts.find(({ name: file }) => file.endsWith('.js'))?.content);
    expect(js).toMatch(/createElement\(.style./);
    expect(js).toContain('des-root');
});

test('a failed gadget prevents publication even if another gadget built successfully', async () => {
    const project = projectAt(await temporaryDirectory());
    for (const [name, source] of [
        ['Broken', 'const = ;'],
        ['Working', 'console.log("working");'],
    ] as const) {
        const dir = join(project.gadgets, name);
        await mkdir(dir, { recursive: true });
        await writeFile(join(dir, 'index.ts'), source);
    }
    await mkdir(project.dist);
    await writeFile(join(project.dist, 'Before.min.js'), 'unchanged');

    await expect(buildProject(project)).rejects.toThrow(/Failed to build 1 of 2 gadgets/);
    expect(await readdir(project.dist)).toEqual(['Before.min.js']);
    expect(await readFile(join(project.dist, 'Before.min.js'), 'utf8')).toBe('unchanged');
    expect((await readdir(project.root)).toSorted()).toEqual(['dist', 'src']);
});
