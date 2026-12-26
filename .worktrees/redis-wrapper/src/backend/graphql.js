import { buildSchema, graphql, parse, validate, Kind } from 'graphql';
import { formatGreeting } from './greeting.js';
import { greetingPreferences as preferences } from './repositories/memory.js';

const schema = buildSchema(`
  type User { username: String! }
  type Query {
    me: User!
    greeting(name: String, timeOfDay: String, nickname: String): String!
  }
  type Mutation {
    updateGreeting(name: String, timeOfDay: String, nickname: String): String!
  }
`);

const MAX_DEPTH = 5;
const MAX_FIELDS = 50;

function currentPreference(username) {
  return (username && preferences.get(username)) || {};
}

function computeGreeting(args, username) {
  const stored = currentPreference(username);
  const name = args.name ?? stored.name;
  const timeOfDay = args.timeOfDay ?? stored.timeOfDay;
  const nickname = args.nickname ?? stored.nickname;
  return formatGreeting(name, { timeOfDay, nickname });
}

const rootValue = {
  me: (args, { user }) => ({ username: user.username }),
  greeting: (args, { user }) => computeGreeting(args ?? {}, user?.username),
  updateGreeting: (args, { user }) => {
    if (!user?.username) throw new Error('Unauthenticated');
    const next = { ...currentPreference(user.username) };
    for (const key of ['name', 'timeOfDay', 'nickname']) {
      if (args?.[key] !== undefined) next[key] = args[key];
    }
    preferences.set(user.username, next);
    return computeGreeting({}, user.username);
  },
};

function measureQuery(document) {
  const fragments = new Map(
    document.definitions
      .filter((d) => d.kind === Kind.FRAGMENT_DEFINITION)
      .map((d) => [d.name.value, d]),
  );
  let fields = 0;
  let depth = 0;
  const seen = new Set();
  const expand = (selectionSet, level) => {
    if (!selectionSet || level > MAX_DEPTH + 1) return;
    depth = Math.max(depth, level);
    for (const sel of selectionSet.selections) {
      if (sel.kind === Kind.FIELD) {
        fields += 1;
        expand(sel.selectionSet, level + 1);
      } else if (sel.kind === Kind.INLINE_FRAGMENT) {
        expand(sel.selectionSet, level);
      } else if (sel.kind === Kind.FRAGMENT_SPREAD) {
        const key = sel.name.value;
        const fragment = fragments.get(key);
        if (fragment && !seen.has(key)) {
          seen.add(key);
          expand(fragment.selectionSet, level);
          seen.delete(key);
        }
      }
    }
  };
  for (const def of document.definitions) expand(def.selectionSet, 1);
  return { fields, depth };
}

export async function executeGraphQL({ query, variables, operationName, user }) {
  if (typeof query !== 'string' || !query.trim()) {
    return { status: 400, body: { errors: [{ message: 'Query required' }] } };
  }
  let document;
  try {
    document = parse(query);
  } catch (err) {
    return { status: 200, body: { errors: [{ message: err.message }] } };
  }
  const { fields, depth } = measureQuery(document);
  if (depth > MAX_DEPTH || fields > MAX_FIELDS) {
    return {
      status: 200,
      body: { errors: [{ message: `Query too complex (max depth ${MAX_DEPTH}, max fields ${MAX_FIELDS})` }] },
    };
  }
  const validationErrors = validate(schema, document);
  if (validationErrors.length) {
    return { status: 200, body: { errors: validationErrors.map((e) => ({ message: e.message })) } };
  }
  const result = await graphql({
    schema,
    rootValue,
    source: query,
    variableValues: variables && typeof variables === 'object' ? variables : undefined,
    operationName: typeof operationName === 'string' ? operationName : undefined,
    contextValue: { user },
  });
  return { status: 200, body: result };
}

export { schema };
