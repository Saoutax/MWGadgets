import { lstat, mkdir, mkdtemp, rename, rm, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import type { Artifact } from './bundle';

const removeOptions = { recursive: true, force: true, maxRetries: 5, retryDelay: 100 } as const;
const retryCodes = new Set(['EPERM', 'EBUSY', 'EACCES', 'ENOTEMPTY']);
const codeOf = (error: unknown): string | undefined => (error as NodeJS.ErrnoException | undefined)?.code;

const directoryExists = async (path: string): Promise<boolean> => {
    try {
        if (!(await lstat(path)).isDirectory()) {
            throw new Error(`不是普通目录：${path}`);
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
        console.warn(`未能清理构建临时目录 ${path}：`, error);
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
                throw new AggregateError([error, rollbackError], `交换和回滚失败，旧产物保留在 ${backup}`);
            }
        }
        throw error;
    }
    await removeIfPossible(backup);
};

const validatePublishPlan = (artifacts: readonly Artifact[]): void => {
    if (!artifacts.length) {
        throw new Error('不能发布空的产物目录');
    }
    const names = new Set<string>();
    for (const { name } of artifacts) {
        if (!/^[A-Za-z][\w-]*\.min\.(?:js(?:\.map)?|css)$/.test(name)) {
            throw new Error(`无效的产物文件名：${name}`);
        }
        const key = name.toLowerCase();
        if (names.has(key)) {
            throw new Error(`不同小工具生成了同名产物：${name}`);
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
            throw new Error(`另一个构建正在替换 dist/，或留下了构建锁：${lock}`, { cause: error });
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
