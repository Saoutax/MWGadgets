import { lstat, mkdir, mkdtemp, rename, rm, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import type { Artifact } from './bundle';

const removeOptions = { recursive: true, force: true, maxRetries: 5, retryDelay: 100 } as const;
const retryCodes = new Set(['EPERM', 'EBUSY', 'EACCES', 'ENOTEMPTY']);
const codeOf = (error: unknown): string | undefined =>
    typeof error === 'object' && error !== null && 'code' in error && typeof error.code === 'string'
        ? error.code
        : undefined;

const directoryExists = async (path: string): Promise<boolean> => {
    try {
        if (!(await lstat(path)).isDirectory()) {
            throw new Error(`Not a regular directory: ${path}`);
        }
        return true;
    } catch (error) {
        if (codeOf(error) === 'ENOENT') {
            return false;
        }
        throw error;
    }
};

const move = async (from: string, to: string): Promise<void> => {
    // Windows 上扫描器或编辑器暂时占用目录时，rename 可能短暂失败。
    for (let attempt = 1; ; attempt += 1) {
        try {
            await rename(from, to);
            return;
        } catch (error) {
            if (attempt >= 5 || !retryCodes.has(codeOf(error) ?? '')) {
                throw error;
            }
            await delay(attempt * 100);
        }
    }
};

const removeIfPossible = async (path: string): Promise<void> => {
    try {
        await rm(path, removeOptions);
    } catch (error) {
        console.warn(`Could not remove temporary build directory ${path}:`, error);
    }
};

const replaceDirectory = async (staging: string, dist: string, backup: string): Promise<void> => {
    const hadDist = await directoryExists(dist);
    const hadBackup = await directoryExists(backup);
    if (hadDist) {
        if (hadBackup) {
            await rm(backup, removeOptions);
        }
        await move(dist, backup);
    }
    try {
        await move(staging, dist);
    } catch (error) {
        if (hadDist || hadBackup) {
            try {
                await move(backup, dist);
            } catch (rollbackError) {
                throw new AggregateError(
                    [error, rollbackError],
                    `Could not replace dist/ or restore the previous files. The backup is at ${backup}`,
                    { cause: rollbackError },
                );
            }
        }
        throw error;
    }
    await removeIfPossible(backup);
};

const validatePublishPlan = (artifacts: readonly Artifact[]): void => {
    if (!artifacts.length) {
        throw new Error('Cannot replace dist/ with an empty output.');
    }
    const names = new Set<string>();
    for (const { name } of artifacts) {
        if (!/^[A-Za-z][\w-]*\.min\.(?:js(?:\.map)?|css)$/.test(name)) {
            throw new Error(`Invalid artifact name: ${name}`);
        }
        const key = name.toLowerCase();
        if (names.has(key)) {
            throw new Error(`Duplicate artifact name across gadgets: ${name}`);
        }
        names.add(key);
    }
};

const publishArtifacts = async (dist: string, artifacts: readonly Artifact[]): Promise<void> => {
    validatePublishPlan(artifacts);
    const root = dirname(dist);
    const lock = join(root, '.dist-lock');
    try {
        await mkdir(lock);
    } catch (error) {
        if (codeOf(error) === 'EEXIST') {
            throw new Error(
                `Another build is replacing dist/, or a stale lock remains at ${lock}`,
                { cause: error },
            );
        }
        throw error;
    }

    try {
        const staging = await mkdtemp(join(root, '.dist-staging-'));
        try {
            for (const { name, content } of artifacts) {
                await writeFile(join(staging, name), content);
            }
            await replaceDirectory(staging, dist, join(root, '.dist-backup'));
        } finally {
            await removeIfPossible(staging);
        }
    } finally {
        await removeIfPossible(lock);
    }
};

export { publishArtifacts, replaceDirectory };
