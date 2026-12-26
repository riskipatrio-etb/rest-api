export function attachResponseHelpers(res) {
  res.status = (code) => { res.statusCode = code; return res; };
  res.json = (payload) => {
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify(payload));
    return res;
  };
}

export async function readJson(req, res) {
  const parsed = parseJson(await readBody(req));
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    res.status(400).json({ error: 'Invalid JSON' });
    return null;
  }
  return parsed;
}

async function readBody(req) {
  let body = '';
  for await (const chunk of req) body += chunk;
  return body;
}

function parseJson(body) {
  try {
    return JSON.parse(body || '{}');
  } catch {
    return null;
  }
}
