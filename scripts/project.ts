import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

interface Project {
    root: string;
    src: string;
    gadgets: string;
    dist: string;
    settings: string;
}

const projectAt = (root = fileURLToPath(new URL('../', import.meta.url))): Project => ({
    root,
    src: join(root, 'src'),
    gadgets: join(root, 'src', 'gadgets'),
    dist: join(root, 'dist'),
    settings: join(root, '.vscode', 'settings.json'),
});

export { projectAt, type Project };
