export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (request.method === 'GET' && url.pathname === '/api/hip4/markets') {
      return json(await getOutcomeMarkets(env));
    }

    if (request.method === 'GET' && url.pathname === '/api/hip4/book') {
      return json(await getOrderbook(env, String(url.searchParams.get('coin') || '')));
    }

    return env.ASSETS.fetch(request);
  }
};

async function hyperInfo(env, body) {
  const endpoint = env.HYPERLIQUID_INFO_URL || 'https://api.hyperliquid.xyz/info';
  const res = await fetch(endpoint, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body)
  });
  if (!res.ok) throw new Error(`hyperliquid_info_http_${res.status}`);
  return res.json();
}

async function getOutcomeMarkets(env) {
  try {
    const data = await hyperInfo(env, { type: 'outcomeMeta' });
    const outcomes = Array.isArray(data?.outcomes) ? data.outcomes.map(normalizeOutcome) : [];
    const questions = Array.isArray(data?.questions) ? data.questions.map(q => ({
      question: q.question,
      name: q.name,
      description: q.description,
      spec: parseDescription(q.description),
      fallbackOutcome: q.fallbackOutcome,
      namedOutcomes: q.namedOutcomes || [],
      settledNamedOutcomes: q.settledNamedOutcomes || [],
    })) : [];
    return { ok: true, source: 'hyperliquid_outcomeMeta', ts: new Date().toISOString(), outcomes, questions };
  } catch (error) {
    return { ok: false, error: error.message || 'outcome_meta_failed' };
  }
}

async function getOrderbook(env, coin) {
  if (!/^#\d+$/.test(coin)) return { ok: false, error: 'invalid_outcome_coin', hint: 'Use HIP-4 coin format like #50.' };
  try {
    const book = await hyperInfo(env, { type: 'l2Book', coin });
    const levels = Array.isArray(book?.levels) ? book.levels : [];
    const normalize = row => ({ px: Number(row?.px), sz: Number(row?.sz), n: Number(row?.n || 0) });
    return {
      ok: true,
      source: 'hyperliquid_l2Book',
      coin,
      time: book?.time || null,
      bids: (levels[0] || []).map(normalize).filter(x => Number.isFinite(x.px)),
      asks: (levels[1] || []).map(normalize).filter(x => Number.isFinite(x.px)),
    };
  } catch (error) {
    return { ok: false, error: error.message || 'l2_book_failed', coin };
  }
}

function normalizeOutcome(o) {
  const outcome = Number(o.outcome);
  const sides = Array.isArray(o.sideSpecs) ? o.sideSpecs.map((s, side) => ({
    side,
    name: s?.name || (side === 0 ? 'Yes' : 'No'),
    encoding: Number.isFinite(outcome) ? 10 * outcome + side : null,
    assetId: Number.isFinite(outcome) ? 100000000 + (10 * outcome + side) : null,
    spotCoin: Number.isFinite(outcome) ? '#' + (10 * outcome + side) : null,
    tokenName: Number.isFinite(outcome) ? '+' + (10 * outcome + side) : null,
  })) : [];
  return { outcome, name: o.name, description: o.description, spec: parseDescription(o.description), sides };
}

function parseDescription(description) {
  const raw = String(description || '');
  const spec = { raw };
  for (const part of raw.split('|')) {
    const idx = part.indexOf(':');
    if (idx <= 0) continue;
    spec[part.slice(0, idx)] = part.slice(idx + 1);
  }
  if (spec.expiry && /^\d{8}-\d{4}$/.test(spec.expiry)) {
    const y = spec.expiry.slice(0, 4), m = spec.expiry.slice(4, 6), d = spec.expiry.slice(6, 8);
    const hh = spec.expiry.slice(9, 11), mm = spec.expiry.slice(11, 13);
    spec.expiryIso = `${y}-${m}-${d}T${hh}:${mm}:00.000Z`;
  }
  if (spec.priceThresholds) spec.priceThresholds = spec.priceThresholds.split(',').map(Number).filter(Number.isFinite);
  if (spec.targetPrice != null) spec.targetPrice = Number(spec.targetPrice);
  return spec;
}

function json(data, status = 200) {
  return new Response(JSON.stringify(data, null, 2), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
      'access-control-allow-origin': '*'
    }
  });
}
