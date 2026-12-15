import { readdir } from 'node:fs/promises';
import { join } from 'node:path';

type Gadget = {
    name: string;
    entry: string;
    kind: 'script' | 'style';
};

type ResolvedGadgets = { gadgets: Gadget[]; problems: string[] };

const entryNames = new Set(['index.ts', 'index.tsx', 'index.scss']);

const discoverGadgets = async (root: string): Promise<ResolvedGadgets> => {
    const names = (await readdir(root, { withFileTypes: true }))
        .filter((item) => item.isDirectory())
        .map((item) => item.name)
        .sort();
    const gadgets: Gadget[] = [];
    const problems: string[] = [];
    const seen = new Set<string>();

    for (const name of names) {
        const key = name.toLowerCase();
        if (seen.has(key)) {
            problems.push(`${name}: 工具名称不能只靠大小写区分`);
        }
        seen.add(key);

        const dir = join(root, name);
        const entries = (await readdir(dir, { withFileTypes: true }))
            .filter((item) => item.isFile() && entryNames.has(item.name))
            .map((item) => item.name)
            .sort();
        const [entry] = entries;
        if (!entry || entries.length !== 1) {
            problems.push(
                `${name}: 需要且只能有一个入口（index.ts、index.tsx 或 index.scss），找到 ${entries.join('、') || '0 个'}`,
            );
            continue;
        }
        gadgets.push({ name, entry: join(dir, entry), kind: entry === 'index.scss' ? 'style' : 'script' });
    }
    return { gadgets, problems };
};

const expectedArtifacts = ({ name, kind }: Gadget): string[] =>
    kind === 'style' ? [`${name}.min.css`] : [`${name}.min.js`, `${name}.min.js.map`];

export { discoverGadgets, expectedArtifacts, type Gadget, type ResolvedGadgets };
