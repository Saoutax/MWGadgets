import { inspect } from 'node:util';
import { projectAt } from './project';

const [command = '', ...options] = process.argv.slice(2);
const project = projectAt();
try {
    switch (command) {
        case 'build': {
            if (options.length !== 0) {
                throw new Error('build does not accept arguments.');
            }
            const started = performance.now();
            const { buildProject } = await import('./build/build');
            const { gadgets, artifacts } = await buildProject(project);
            const seconds = ((performance.now() - started) / 1000).toFixed(1);
            console.log(
                `Built ${gadgets} gadgets; wrote ${artifacts} files to dist/ (${seconds} s).`,
            );
            break;
        }
        case 'boundaries': {
            if (options.length !== 0) {
                throw new Error('boundaries does not accept arguments.');
            }
            const { checkBoundaries } = await import('./checks/boundaries');
            const errors = await checkBoundaries(project.src);
            if (errors.length) {
                throw new Error(errors.join('\n'));
            }
            break;
        }
        case 'scopes': {
            if (options.length && (options.length > 1 || options[0] !== '--check')) {
                throw new Error('scopes only accepts --check.');
            }
            const { syncScopes } = await import('./checks/scopes');
            if (await syncScopes(project, options.includes('--check'))) {
                console.log('Updated Conventional Commit scopes.');
            }
            break;
        }
        default:
            throw new Error('Usage: cli.ts <build | boundaries | scopes [--check]>');
    }
} catch (error) {
    console.error(inspect(error, { depth: 4, colors: process.stderr.isTTY }));
    process.exitCode = 1;
}
