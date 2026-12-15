import { readdir, readFile } from 'node:fs/promises';
import { dirname, isAbsolute, relative, resolve, sep } from 'node:path';
import { type Expression, parseSync, Visitor } from 'oxc-parser';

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

const moduleSpecifiers = (filename: string, source: string): Set<string> => {
    const parsed = parseSync(filename, source);
    if (parsed.errors.length) {
        throw new Error(`${filename}: ${parsed.errors.map(error => error.message).join('; ')}`);
    }

    const specifiers = new Set<string>();
    const add = (node: Expression | null | undefined): void => {
        if (node?.type === 'Literal' && typeof node.value === 'string') {
            specifiers.add(node.value);
        } else if (node?.type === 'TemplateLiteral' && node.expressions.length === 0) {
            const value = node.quasis[0]?.value.cooked;
            if (typeof value === 'string') {
                specifiers.add(value);
            }
        }
    };

    new Visitor({
        ImportDeclaration: node => add(node.source),
        ExportNamedDeclaration: node => add(node.source),
        ExportAllDeclaration: node => add(node.source),
        ImportExpression: node => add(node.source),
        TSImportType: node => add(node.source),
        TSExternalModuleReference: node => add(node.expression),
        CallExpression: ({ callee, arguments: args }) => {
            const [specifier] = args;
            if (
                callee.type === 'Identifier' &&
                callee.name === 'require' &&
                specifier?.type !== 'SpreadElement'
            ) {
                add(specifier);
            }
        },
    }).visit(parsed.program);
    return specifiers;
};

const checkBoundaries = async (root: string): Promise<string[]> => {
    const paths = (await readdir(root, { recursive: true }))
        .toSorted()
        .filter(file => /\.tsx?$/.test(file));
    const problems: string[] = [];

    for (const file of paths) {
        const filename = resolve(root, file);
        const source = await readFile(filename, 'utf8');
        for (const fileName of moduleSpecifiers(filename, source)) {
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
