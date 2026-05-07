const info = 'https://api.hyperliquid.xyz/info';
async function post(body) {
  const res = await fetch(info, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  if (!res.ok) throw new Error(`${body.type} HTTP ${res.status}`);
  return res.json();
}
const meta = await post({ type: 'outcomeMeta' });
if (!Array.isArray(meta.outcomes) || meta.outcomes.length === 0) throw new Error('No HIP-4 outcomes returned');
const side = meta.outcomes[0].outcome * 10;
const coin = `#${side}`;
const book = await post({ type: 'l2Book', coin });
if (!Array.isArray(book.levels)) throw new Error(`No l2Book levels for ${coin}`);
console.log(`ok: ${meta.outcomes.length} outcomes, ${coin} book loaded`);
