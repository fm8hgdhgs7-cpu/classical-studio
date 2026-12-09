/** Tiny pub/sub so stores can tell the sync engine about local changes without import cycles. */
type Fn = () => void;
const subs = new Set<Fn>();
export const onLocalChange = (fn: Fn) => { subs.add(fn); return () => subs.delete(fn); };
export const localChanged = () => subs.forEach((f) => f());
