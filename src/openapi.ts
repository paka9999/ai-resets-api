import { PROVIDER_IDS, SOURCE_IDS } from './resets.ts';

const text = { type: 'string' };
const time = { type: 'string', format: 'date-time' };
const maybe = (s: { type: string }) => ({ ...s, type: [s.type, 'null'] });
const many = (items: object) => ({ type: 'array', items });
/** 모든 칸이 늘 있는 모양 */
const shape = (properties: Record<string, object>) => ({ type: 'object', required: Object.keys(properties), properties });
const ref = (name: string) => ({ $ref: `#/components/schemas/${name}` });
const both = shape({ ko: text, en: text });
const provider = { type: 'string', enum: PROVIDER_IDS };
const query = (name: string, schema: object, description: string) => ({ name, in: 'query', required: false, schema, description });
const json = (schema: object, description: string) => ({ description, content: { 'application/json': { schema } } });
const get = (summary: string, parameters: object[], ok: object) => ({
  get: { summary, parameters, responses: { 200: json(ok, 'OK'), 304: { description: 'Not modified (send If-None-Match)' }, 400: json(ref('Error'), 'A parameter is wrong'), 503: json(ref('Error'), 'No source could be reached yet') } },
});
const which = query('provider', text, `One or more, separated by commas: ${PROVIDER_IDS.join(', ')}`);

export const openapi = {
  openapi: '3.1.0',
  info: { title: 'AI resets API', version: '1.0.0', description: 'Early usage-limit resets and banked reset credits announced by AI companies, in one shape. Unofficial. Credit the sources listed in meta.sources wherever you show the data.' },
  paths: {
    '/v1/status': get('Last reset, announced-ahead resets and still usable banked resets for each AI', [which], shape({ data: many(ref('Status')), meta: ref('Meta') })),
    '/v1/resets': get('Every known reset, newest first', [
      which, query('type', { type: 'string', enum: ['regular', 'banked'] }, 'banked: a credit you apply yourself'), query('status', { type: 'string', enum: ['announced', 'scheduled'] }, 'scheduled: promised, not confirmed yet'),
      query('since', text, 'ISO 8601. Only what was announced at or after this'), query('limit', { type: 'integer', minimum: 1, maximum: 200, default: 50 }, 'How many to return'), query('offset', { type: 'integer', minimum: 0, default: 0 }, 'How many to skip'),
    ], shape({ data: many(ref('Reset')), pagination: shape({ total: { type: 'integer' }, limit: { type: 'integer' }, offset: { type: 'integer' }, hasMore: { type: 'boolean' } }), meta: ref('Meta') })),
  },
  components: {
    schemas: {
      Reset: shape({
        id: text, provider, type: { type: 'string', enum: ['regular', 'banked'] }, status: { type: 'string', enum: ['announced', 'scheduled'] }, announcedAt: time, scheduledFor: maybe(time), scope: maybe(text), coverage: maybe(text),
        deadlines: many(ref('Deadline')), conditions: many(text), title: both, note: { ...maybe(text), description: 'A summary written by the source. Null when the source only has the words of the post: follow url instead.' }, url: maybe(text), verification: { type: 'string', enum: ['curated', 'provisional', 'upstream'] }, source: { type: 'string', enum: SOURCE_IDS },
      }),
      Deadline: shape({ scope: maybe(text), until: time, conditions: many(text) }),
      Status: shape({ provider, name: both, lastReset: { anyOf: [ref('Reset'), { type: 'null' }] }, scheduled: many(ref('Reset')), usable: many(ref('Reset')) }),
      Meta: shape({ version: text, sources: many(shape({ name: { type: 'string', enum: SOURCE_IDS }, url: text, license: maybe(text), covers: many(provider), gives: many({ type: 'string', enum: ['announced', 'scheduled'] }), ok: { type: 'boolean' }, updatedAt: maybe(time) })) }),
      Error: shape({ error: { type: 'object', required: ['code', 'message'], properties: { code: text, message: text, parameter: text } } }),
    },
  },
};
