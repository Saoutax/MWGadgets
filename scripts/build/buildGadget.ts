import { build } from 'vite';
import { expectedArtifacts, type Gadget } from '../gadgets';
import { createLogCapture } from './logger';
import type { BuildResult, CapturedLog } from './types';
import { createConfig } from './viteConfig';

type OutputFile = { name: string; content: string | Uint8Array };
type GadgetBuild = BuildResult & { files: OutputFile[] };

const validateArtifacts = (gadget: Gadget, files: readonly OutputFile[]): void => {
    const expected = expectedArtifacts(gadget);
    const names = new Set(files.map(({ name }) => name));
    if (names.size !== files.length) {
        throw new Error(`${gadget.name}: 产物重名`);
    }
    if (names.size !== expected.length || expected.some((name) => !names.has(name))) {
        throw new Error(`${gadget.name}: 期望 ${expected.join('、')}，实际得到 ${[...names].join('、') || '0 个文件'}`);
    }
    if (files.some(({ content }) => content.length === 0)) {
        throw new Error(`${gadget.name}: 产物为空`);
    }
};

const buildGadget = async (gadget: Gadget, outDir: string): Promise<GadgetBuild> => {
    const log: CapturedLog[] = [];
    const startedAt = performance.now();

    try {
        const result = await build(createConfig(gadget, outDir, createLogCapture(log)));
        const bundles = Array.isArray(result) ? result : [result];
        const outputFiles = bundles.flatMap((bundle) => ('output' in bundle ? bundle.output : []));
        const files = outputFiles.map<OutputFile>((output) => ({
            name: output.fileName,
            content: output.type === 'asset' ? output.source : output.code,
        }));
        validateArtifacts(gadget, files);

        const artifacts = files.map(({ name, content }) => ({
            name,
            bytes: typeof content === 'string' ? Buffer.byteLength(content) : content.byteLength,
        }));
        return { gadget, ok: true, artifacts, files, durationMs: performance.now() - startedAt, log };
    } catch (error) {
        return { gadget, ok: false, error, artifacts: [], files: [], durationMs: performance.now() - startedAt, log };
    }
};

export { buildGadget, validateArtifacts, type OutputFile };
