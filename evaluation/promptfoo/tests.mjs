import { readFileSync } from 'node:fs';
export default async () => JSON.parse(readFileSync(new URL('../datasets/questions.json', import.meta.url))).map((x) => ({ description: x.id, vars: { question: x.q, item: JSON.stringify(x) } }));
