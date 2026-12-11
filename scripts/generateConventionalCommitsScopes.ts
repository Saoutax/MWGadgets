import { Buffer } from 'node:buffer';
import { readdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import process from 'node:process';
import { Octokit } from 'octokit';

const octokit = new Octokit({
    auth: process.env.GITHUB_TOKEN,
});

const SRC = resolve('src/gadgets');

/** 目标分支：Actions 下跟随触发它的 ref，本地运行可用 TARGET_BRANCH 指定，默认 main。 */
const TARGET_BRANCH = process.env.TARGET_BRANCH || process.env.GITHUB_REF_NAME || 'main';

const getScopes = async () => {
    const entries = await readdir(SRC, { withFileTypes: true });
    const scopes: string[] = [];

    for (const dir of entries.filter((d) => d.isDirectory())) {
        scopes.push(dir.name);
    }

    return scopes.sort();
};

const getData = async () => {
    const { data } = await octokit.request('GET /repos/{owner}/{repo}/contents/{path}', {
        owner: 'Saoutax',
        repo: 'MWGadgets',
        path: '.vscode/settings.json',
        ref: TARGET_BRANCH,
    });

    if (Array.isArray(data) || data.type !== 'file') {
        throw new Error('Expected file type but got different type.');
    }

    const decoded = Buffer.from(data.content, 'base64').toString('utf-8');

    return {
        settings: JSON.parse(decoded),
        sha: data.sha,
    };
};

void (async () => {
    const { settings, sha } = await getData();
    const scopes = await getScopes();

    const oldScopes = settings['conventionalCommits.scopes'] || [];
    const scopesEqual =
        Array.isArray(oldScopes) &&
        oldScopes.length === scopes.length &&
        oldScopes.every((scope, item) => scope === scopes[item]);

    if (scopesEqual) {
        console.log('No changes in scopes, skipping commit.');
        return;
    }

    settings['conventionalCommits.scopes'] = scopes;

    const content = Buffer.from(JSON.stringify(settings, null, 4), 'utf-8').toString('base64');

    await octokit.request('PUT /repos/{owner}/{repo}/contents/{path}', {
        owner: 'Saoutax',
        repo: 'MWGadgets',
        path: '.vscode/settings.json',
        message: 'chore: auto generate conventionalCommits.scopes',
        content,
        sha,
        branch: TARGET_BRANCH,
    });

    console.log('Updated conventionalCommits.scopes and committed.');
})();
