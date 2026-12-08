import { loadData, LCE, bundle } from '../scripts/lib/load-data.mjs';
export const data = loadData();
export const engine = LCE.create(bundle(data));
export { LCE };
