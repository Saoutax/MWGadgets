import { build, type InlineConfig } from 'vite';
import { libInjectCss } from 'vite-plugin-lib-inject-css';
import { expectedArtifacts, type Gadget } from '../gadgets';
import type { Project } from '../project';

interface Artifact {
    name: string;
    content: string | Uint8Array;
}
type BuildOptions = NonNullable<InlineConfig['build']>;

const validateArtifacts = (gadget: Gadget, artifacts: readonly Artifact[]): void => {
    const expected = expectedArtifacts(gadget);
    const names = new Set(artifacts.map(({ name }) => name));
    if (names.size !== artifacts.length) {
        throw new Error(`${gadget.name}: Duplicate artifact names.`);
    }
    if (names.size !== expected.length || expected.some(name => !names.has(name))) {
        throw new Error(
            `${gadget.name}: Expected ${expected.join(', ')}; got ${[...names].join(', ') || 'no files'}.`,
        );
    }
    if (artifacts.some(({ content }) => content.length === 0)) {
        throw new Error(`${gadget.name}: An artifact is empty.`);
    }
};

const outputMode = ({ entry, kind, name }: Gadget): BuildOptions =>
    kind === 'script'
        ? {
              lib: { entry, name, formats: ['iife'], fileName: () => `${name}.min.js` },
              cssCodeSplit: false,
              rolldownOptions: { output: { codeSplitting: false } },
          }
        : {
              cssCodeSplit: true,
              rolldownOptions: { input: entry, output: { assetFileNames: `${name}.min.[ext]` } },
          };

const bundleGadget = async (project: Project, gadget: Gadget): Promise<Artifact[]> => {
    const result = await build({
        root: project.root,
        configFile: false,
        plugins: gadget.kind === 'script' ? [libInjectCss()] : [],
        resolve: {
            alias: [
                { find: 'react/jsx-runtime', replacement: 'preact/jsx-runtime' },
                { find: 'react-dom/client', replacement: 'preact/compat/client' },
                { find: 'react-dom', replacement: 'preact/compat' },
                { find: 'react', replacement: 'preact/compat' },
                { find: '@', replacement: project.src },
            ],
        },
        build: {
            // 用最终路径生成 sourcemap，但不允许 Vite 写进 dist。
            outDir: project.dist,
            write: false,
            copyPublicDir: false,
            sourcemap: true,
            ...outputMode(gadget),
        },
    });

    const bundles = Array.isArray(result) ? result : [result];
    if (bundles.length !== 1 || !bundles[0] || !('output' in bundles[0])) {
        throw new Error(`${gadget.name}: Expected a single Vite output bundle.`);
    }
    const artifacts = bundles[0].output.map<Artifact>(output => ({
        name: output.fileName,
        content: output.type === 'asset' ? output.source : output.code,
    }));
    validateArtifacts(gadget, artifacts);
    return artifacts;
};

export { bundleGadget, validateArtifacts, type Artifact };
