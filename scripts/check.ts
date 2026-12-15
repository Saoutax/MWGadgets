import { resolve } from 'node:path';
import { checkBoundaries } from './check-boundaries';

const problems = await checkBoundaries(resolve('src'));
if (problems.length) {
    throw new Error(problems.join('\n'));
}
