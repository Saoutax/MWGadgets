import { projectAt } from './project';

const [command = '', ...options] = process.argv.slice(2);
const project = projectAt();
try {
    switch (command) {
        case 'build': {
            if (options.length !== 0) {
                throw new Error('build 不接受额外参数');
            }
            const { buildProject } = await import('./build/build');
            const { gadgets, artifacts } = await buildProject(project);
            console.log(`构建完成：${gadgets} 个小工具，${artifacts} 个产物`);
            break;
        }
        case 'boundaries': {
            if (options.length !== 0) {
                throw new Error('boundaries 不接受额外参数');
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
                throw new Error('scopes 只接受 --check');
            }
            const { syncScopes } = await import('./checks/scopes');
            if (await syncScopes(project, options.includes('--check'))) {
                console.log('已更新 Conventional Commit scopes');
            }
            break;
        }
        default:
            throw new Error('用法：cli.ts <build | boundaries | scopes [--check]>');
    }
} catch (error) {
    console.error(error);
    process.exitCode = 1;
}
