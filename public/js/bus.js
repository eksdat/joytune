// Barramento de eventos: a lógica avisa o que mudou, a interface decide como mostrar.
// Nenhum módulo de lógica importa código de interface.
const handlers = new Map();

export function on(evt, fn) {
  if (!handlers.has(evt)) handlers.set(evt, new Set());
  handlers.get(evt).add(fn);
  return () => handlers.get(evt).delete(fn);
}

export function emit(evt, data) {
  const set = handlers.get(evt); if (!set) return;
  for (const fn of set) { try { fn(data); } catch (e) { console.error(e); } }
}

/** Mensagem curta para a pessoa, com uma ação opcional (ex.: Desfazer). */
export const say = (text, label, fn) => emit('notify', { text, label, fn });
/** Avisa que uma parte do estado mudou: 'all', 'transport', 'harmony', 'mixer', 'map', 'pad', 'recs'. */
export const changed = what => emit('change', what);
