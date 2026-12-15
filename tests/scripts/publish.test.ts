import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { publishArtifacts, replaceDirectory } from '../../scripts/build/publish';
import { temporaryDirectory } from './fixture';

const artifact = { name: 'Current.min.js', content: 'new' } as const;

test('publishing replaces the whole dist and drops retired artifacts', async () => {
    const root = await temporaryDirectory();
    const dist = join(root, 'dist');
    await mkdir(dist);
    await writeFile(join(dist, 'Retired.min.js'), 'old');
    await publishArtifacts(dist, [artifact]);

    expect(await readdir(dist)).toEqual([artifact.name]);
    expect(await readFile(join(dist, artifact.name), 'utf8')).toBe(artifact.content);
    expect(await readdir(root)).toEqual(['dist']);
});

test('a failed swap rolls back to the complete previous dist', async () => {
    const root = await temporaryDirectory();
    const dist = join(root, 'dist');
    await mkdir(dist);
    await writeFile(join(dist, 'Old.min.js'), 'old');

    await expect(
        replaceDirectory(join(root, 'missing'), dist, join(root, '.dist-backup')),
    ).rejects.toMatchObject({
        code: 'ENOENT',
    });
    expect(await readFile(join(dist, 'Old.min.js'), 'utf8')).toBe('old');
    expect(await readdir(root)).toEqual(['dist']);
});

test('the only complete backup survives a failed swap after interruption', async () => {
    const root = await temporaryDirectory();
    const dist = join(root, 'dist');
    const backup = join(root, '.dist-backup');
    await mkdir(backup);
    await writeFile(join(backup, 'Old.min.js'), 'old');

    await expect(replaceDirectory(join(root, 'missing'), dist, backup)).rejects.toMatchObject({
        code: 'ENOENT',
    });
    expect(await readFile(join(dist, 'Old.min.js'), 'utf8')).toBe('old');
    expect(await readdir(root)).toEqual(['dist']);
});

test('a held publish lock leaves the existing dist untouched', async () => {
    const root = await temporaryDirectory();
    const dist = join(root, 'dist');
    await mkdir(dist);
    await writeFile(join(dist, 'Old.min.js'), 'old');
    await mkdir(join(root, '.dist-lock'));

    await expect(publishArtifacts(dist, [artifact])).rejects.toThrow('stale lock');
    expect(await readdir(dist)).toEqual(['Old.min.js']);
    expect((await readdir(root)).toSorted()).toEqual(['.dist-lock', 'dist']);
});

test('rejects unsafe, duplicate and empty publish plans before touching dist', async () => {
    const root = await temporaryDirectory();
    const dist = join(root, 'dist');
    await expect(publishArtifacts(dist, [])).rejects.toThrow(/empty output/);
    await expect(
        publishArtifacts(dist, [{ ...artifact, name: '../Current.min.js' }]),
    ).rejects.toThrow(/Invalid artifact name/);
    await expect(
        publishArtifacts(dist, [artifact, { ...artifact, name: artifact.name.toLowerCase() }]),
    ).rejects.toThrow(/Duplicate artifact name/);
    expect(await readdir(root)).toEqual([]);
});
