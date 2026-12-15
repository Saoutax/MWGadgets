import { readdir, readFile } from 'node:fs/promises';
import { dirname, isAbsolute, relative, resolve, sep } from 'node:path';
import { preProcessFile } from 'typescript';

const layer = (path: string, root: string): string | undefined => {
    const parts = relative(root, path).split(sep);
    return parts[0] === 'gadgets' ? parts[1] : undefined;
};

const crossesBoundary = (filename: string, specifier: string, root: string): boolean => {
    let target: string;
    if (specifier.startsWith('@/')) {
        target = resolve(root, specifier.slice(2));
    } else if (specifier.startsWith('.') || isAbsolute(specifier)) {
        target = resolve(dirname(filename), specifier);
    } else {
        return false;
    }

    const dependency = layer(target, root);
    return dependency !== undefined && layer(filename, root) !== dependency;
};

const checkBoundaries = async (root: string): Promise<string[]> => {
    const paths = (await readdir(root, { recursive: true }))
        .toSorted()
        .filter(file => /\.tsx?$/.test(file));
    const problems: string[] = [];

    for (const file of paths) {
        const filename = resolve(root, file);
        const source = await readFile(filename, 'utf8');
        for (const { fileName } of preProcessFile(source, true, true).importedFiles) {
            if (crossesBoundary(filename, fileName, root)) {
                problems.push(
                    `${file}: Cannot import a private module from another gadget: ${fileName}`,
                );
            }
        }
    }

    return problems;
};

export { checkBoundaries, crossesBoundary };
