const GREETING_QUERY = `query Greeting($name: String, $timeOfDay: String) {
  greeting(name: $name, timeOfDay: $timeOfDay)
}`;

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, (ch) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  }[ch]));
}

export function renderGreetingResult(payload) {
  const message = payload?.errors?.[0]?.message;
  if (message) {
    return `<p class="greeting-error" role="alert">${escapeHtml(message)}</p>`;
  }
  const greeting = payload?.data?.greeting;
  if (typeof greeting !== 'string') {
    return '<p class="greeting-error" role="alert">Respons GraphQL tidak valid.</p>';
  }
  return `<p class="greeting-result">${escapeHtml(greeting)}</p>`;
}

export async function fetchGreeting({ token, name, timeOfDay }, fetchImpl = globalThis.fetch) {
  const res = await fetchImpl('/graphql', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify({ query: GREETING_QUERY, variables: { name, timeOfDay } }),
  });
  if (res.status === 401) {
    return { errors: [{ message: 'Unauthorized (401)' }] };
  }
  return res.json();
}
