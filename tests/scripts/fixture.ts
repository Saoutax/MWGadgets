import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { onTestFinished } from 'vitest';

const temporaryDirectory = async (): Promise<string> => {
    const root = await mkdtemp(join(tmpdir(), 'mwgadgets-test-'));
    onTestFinished(async () => rm(root, { recursive: true, force: true }));
    return root;
};

export { temporaryDirectory };
