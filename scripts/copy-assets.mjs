import { cpSync } from 'node:fs';
for (const dir of ['nodes/AdPloria', 'nodes/AdPloriaTrigger', 'credentials']) {
    for (const f of ['adploria.svg', 'adploria.dark.svg']) cpSync(`${dir}/${f}`, `dist/${dir}/${f}`);
}
