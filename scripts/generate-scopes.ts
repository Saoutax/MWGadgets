import { readFile, writeFile } from 'node:fs/promises';
import { discoverGadgets } from './gadgets';

const settingsPath = '.vscode/settings.json';
const { gadgets, problems } = await discoverGadgets('src/gadgets');
if (problems.length || gadgets.length === 0) {
    throw new Error(problems.join('\n') || '未找到任何小工具');
}

const settings: Record<string, unknown> = JSON.parse(await readFile(settingsPath, 'utf8'));
const scopes = gadgets.map(({ name }) => name);
if (JSON.stringify(settings['conventionalCommits.scopes']) !== JSON.stringify(scopes)) {
    if (process.argv.includes('--check')) {
        throw new Error('Conventional Commit scopes 与入口不同步，请运行 pnpm scopes 并提交结果。');
    }
    settings['conventionalCommits.scopes'] = scopes;
    await writeFile(settingsPath, JSON.stringify(settings, null, 4) + '\n');
}
