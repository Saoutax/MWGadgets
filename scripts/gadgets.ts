import { readdir } from 'node:fs/promises';
import { join } from 'node:path';

interface Gadget {
    name: string;
    entry: string;
    kind: 'script' | 'style';
}

interface ResolvedGadgets {
    gadgets: Gadget[];
    problems: string[];
}

const entryNames = new Set(['index.ts', 'index.tsx', 'index.scss']);

const discoverGadgets = async (root: string): Promise<ResolvedGadgets> => {
    const names = (await readdir(root, { withFileTypes: true }))
        .filter(item => item.isDirectory())
        .map(item => item.name)
        .toSorted();
    const gadgets: Gadget[] = [];
    const problems: string[] = [];
    const seen = new Set<string>();

    for (const name of names) {
        if (!/^[A-Za-z][\w-]*$/.test(name)) {
            problems.push(
                `${name}: Gadget names must start with a letter and contain only letters, digits, underscores, or hyphens.`,
            );
            continue;
        }
        const key = name.toLowerCase();
        if (seen.has(key)) {
            problems.push(`${name}: Gadget names must not differ only by case.`);
        }
        seen.add(key);

        const dir = join(root, name);
        const entries = (await readdir(dir, { withFileTypes: true }))
            .filter(item => item.isFile() && entryNames.has(item.name))
            .map(item => item.name)
            .toSorted();
        const [entry] = entries;
        if (!entry || entries.length !== 1) {
            problems.push(
                `${name}: Expected exactly one entry (index.ts, index.tsx, or index.scss); found ${entries.join(', ') || 'none'}.`,
            );
            continue;
        }
        gadgets.push({
            name,
            entry: join(dir, entry),
            kind: entry === 'index.scss' ? 'style' : 'script',
        });
    }
    return { gadgets, problems };
};

const loadGadgets = async (root: string): Promise<Gadget[]> => {
    const { gadgets, problems } = await discoverGadgets(root);
    if (problems.length) {
        throw new Error(problems.join('\n'));
    }
    if (!gadgets.length) {
        throw new Error('No gadgets found.');
    }
    return gadgets;
};

const expectedArtifacts = ({ name, kind }: Gadget): string[] =>
    kind === 'style' ? [`${name}.min.css`] : [`${name}.min.js`, `${name}.min.js.map`];

export { discoverGadgets, expectedArtifacts, loadGadgets, type Gadget, type ResolvedGadgets };
