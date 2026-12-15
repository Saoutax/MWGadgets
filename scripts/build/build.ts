import { loadGadgets } from '../gadgets';
import type { Project } from '../project';
import { type Artifact, bundleGadget } from './bundle';
import { publishArtifacts } from './publish';

interface BuildSummary {
    gadgets: number;
    artifacts: number;
}

const buildProject = async (project: Project): Promise<BuildSummary> => {
    const gadgets = await loadGadgets(project.gadgets);
    const artifacts: Artifact[] = [];
    const failures: Error[] = [];
    for (const gadget of gadgets) {
        try {
            artifacts.push(...(await bundleGadget(project, gadget)));
        } catch (error) {
            failures.push(new Error(gadget.name, { cause: error }));
        }
    }
    if (failures.length) {
        throw new AggregateError(
            failures,
            `Failed to build ${failures.length} of ${gadgets.length} gadgets. dist/ was not changed.`,
        );
    }
    await publishArtifacts(project.dist, artifacts);
    return { gadgets: gadgets.length, artifacts: artifacts.length };
};

export { buildProject, type BuildSummary };
