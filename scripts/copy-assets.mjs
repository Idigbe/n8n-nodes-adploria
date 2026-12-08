import { cpSync } from 'node:fs';
for (const dir of ['AdPloria', 'AdPloriaTrigger']) cpSync(`nodes/${dir}/adploria.svg`, `dist/nodes/${dir}/adploria.svg`);
