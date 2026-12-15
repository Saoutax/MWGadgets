import { readFile, writeFile } from 'node:fs/promises';
import { loadGadgets } from '../gadgets';
import type { Project } from '../project';

const isRecord = (value: unknown): value is Record<string, unknown> =>
    typeof value === 'object' && value !== null && !Array.isArray(value);

const syncScopes = async ({ gadgets, settings }: Project, check: boolean): Promise<boolean> => {
    const names = (await loadGadgets(gadgets)).map(({ name }) => name);
    const data: unknown = JSON.parse(await readFile(settings, 'utf8'));
    if (!isRecord(data)) {
        throw new Error(`Expected a JSON object in ${settings}`);
    }
    const key = 'conventionalCommits.scopes';
    if (JSON.stringify(data[key]) === JSON.stringify(names)) {
        return false;
    }
    if (check) {
        throw new Error(
            'Conventional Commit scopes are out of sync. Run pnpm scopes and commit the result.',
        );
    }
    const next = { ...data, [key]: names };
    await writeFile(settings, `${JSON.stringify(next, null, 4)}\n`);
    return true;
};

export { syncScopes };
