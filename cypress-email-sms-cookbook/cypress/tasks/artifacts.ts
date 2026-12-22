// Write a JSON file under cypress/results/ (uploaded by CI next to screenshots and videos).
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";

export function artifactTasks(projectRoot: string) {
  const root = resolve(projectRoot, "cypress", "results");
  return {
    "artifacts:write"({ file, data }: { file: string; data: unknown }) {
      const target = resolve(join(root, file));
      if (!target.startsWith(root)) throw new Error(`Refusing to write outside ${root}`);
      mkdirSync(dirname(target), { recursive: true });
      writeFileSync(target, JSON.stringify(data, null, 2));
      return target;
    },
  };
}
