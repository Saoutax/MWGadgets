import { readFile, writeFile } from 'node:fs/promises';
import { loadGadgets } from '../gadgets';
import type { Project } from '../project';

const syncScopes = async ({ gadgets, settings }: Project, check: boolean): Promise<boolean> => {
    const names = (await loadGadgets(gadgets)).map(({ name }) => name);
    const data: unknown = JSON.parse(await readFile(settings, 'utf8'));
    if (typeof data !== 'object' || data === null || Array.isArray(data)) {
        throw new Error(`编辑器配置应是 JSON 对象：${settings}`);
    }
    const key = 'conventionalCommits.scopes';
    if (JSON.stringify((data as Record<string, unknown>)[key]) === JSON.stringify(names)) {
        return false;
    }
    if (check) {
        throw new Error('Conventional Commit scopes 与入口不同步，请运行 pnpm scopes 并提交结果。');
    }
    const next = { ...data, [key]: names };
    await writeFile(settings, JSON.stringify(next, null, 4) + '\n');
    return true;
};

export { syncScopes };
