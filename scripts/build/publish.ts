/**
 * 把暂存目录整体换入 dist/，换不进去就回滚。
 */

import { rename, rm, stat } from 'node:fs/promises';
import { RENAME_ATTEMPTS, RENAME_RETRY_DELAY_MS, RM_OPTIONS } from './constants';

/**
 * 判断路径是否存在。
 *
 * @param path 待检查的路径
 * @returns 存在为 true
 */
const pathExists = async (path: string): Promise<boolean> => {
    try {
        await stat(path);
        return true;
    } catch (error) {
        if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
            return false;
        }
        throw error;
    }
};

/**
 * 判断 rename 的失败是不是「过一会儿就好」的那种。
 *
 * @param error 捕获到的错误
 * @returns 值得重试为 true
 */
const isTransientRenameError = (error: unknown): boolean => {
    const code = (error as NodeJS.ErrnoException | undefined)?.code;
    return code === 'EPERM' || code === 'EBUSY' || code === 'EACCES' || code === 'ENOTEMPTY';
};

/**
 * 带重试的 rename。
 *
 * dist/ 的交换全靠它，而这一步在 Windows 上实测会偶发 EPERM —— 目录刚被写了一堆文件，
 * 句柄或杀软还没松手。产物本身没问题，退避重试几次就过去了，不该让构建跟着抽风。
 *
 * @param from 源路径
 * @param to 目标路径
 */
const renameWithRetry = async (from: string, to: string): Promise<void> => {
    for (let attempt = 1; ; attempt++) {
        try {
            await rename(from, to);
            return;
        } catch (error) {
            if (attempt >= RENAME_ATTEMPTS || !isTransientRenameError(error)) {
                throw error;
            }
            await new Promise((resolve) => setTimeout(resolve, RENAME_RETRY_DELAY_MS * attempt));
        }
    }
};

type Paths = { staging: string; dist: string; backup: string };

const publish = async ({ staging, dist, backup }: Paths): Promise<void> => {
    // 上次交换中断时，备份可能是唯一一份完整产物。
    if (!(await pathExists(dist)) && (await pathExists(backup))) {
        await renameWithRetry(backup, dist);
    }
    await rm(backup, RM_OPTIONS);
    const hadDist = await pathExists(dist);
    if (hadDist) {
        await renameWithRetry(dist, backup);
    }

    try {
        await renameWithRetry(staging, dist);
    } catch (error) {
        if (hadDist) {
            try {
                await renameWithRetry(backup, dist);
            } catch (rollbackError) {
                throw new AggregateError([error, rollbackError], `交换和回滚失败，原产物保留在 ${backup}`);
            }
        }
        throw error;
    }

    try {
        await rm(backup, RM_OPTIONS);
    } catch (error) {
        console.warn(`dist/ 已更新，但无法清理备份 ${backup}：`, error);
    }
};

export { publish };
