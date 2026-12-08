const { test } = require('node:test');
const assert = require('node:assert/strict');
const { AdPloria } = require('../dist/nodes/AdPloria/AdPloria.node.js');
const { AdPloriaTrigger } = require('../dist/nodes/AdPloriaTrigger/AdPloriaTrigger.node.js');
const { clean, splitList } = require('../dist/nodes/AdPloria/GenericFunctions.js');
const pkg = require('../package.json');
const fs = require('node:fs');

/** A stand-in for n8n's execution context with an in-memory fake of the AdPloria API. */
function fakeContext(params, routes) {
    const calls = [];
    return {
        calls,
        getInputData: () => [{ json: {} }],
        getNodeParameter: (name, _i, fallback) => (name in params ? params[name] : fallback),
        getCredentials: async () => ({ apiKey: 'adp_live_x', baseUrl: 'https://api.test' }),
        getNode: () => ({ id: 'n1', name: 'AdPloria' }),
        getExecutionId: () => 'e1',
        continueOnFail: () => false,
        helpers: {
            httpRequestWithAuthentication: async (_cred, options) => {
                calls.push(options);
                const handler = routes[`${options.method} ${options.url.replace('https://api.test', '')}`];
                if (!handler) throw new Error(`unexpected ${options.method} ${options.url}`);
                return handler(options);
            },
        },
    };
}

test('package metadata points at built files that exist after the build', () => {
    for (const file of [...pkg.n8n.nodes, ...pkg.n8n.credentials]) assert.ok(fs.existsSync(`${__dirname}/../${file}`), file);
    assert.ok(fs.existsSync(`${__dirname}/../dist/nodes/AdPloria/adploria.svg`));
});

test('helpers drop empty values and split lists', () => {
    assert.deepEqual(clean({ a: 1, b: '', c: [], d: undefined, e: 0, f: false }), { a: 1, e: 0, f: false });
    assert.deepEqual(splitList('https://a.co/1.png, https://a.co/2.png\nhttps://a.co/3.png'), ['https://a.co/1.png', 'https://a.co/2.png', 'https://a.co/3.png']);
});

test('Generate Image starts the task with an idempotency key, waits, and returns the finished assets', async () => {
    let polls = 0;
    const ctx = fakeContext(
        { resource: 'media', operation: 'generateImage', prompt: 'a red sneaker', referenceImages: '', wait: true, timeout: 1, options: { aspectRatio: '1:1', count: 1 } },
        {
            'POST /api/v1/media': () => ({ taskId: 't1', taskIds: ['t1'], creditsCharged: 4, balance: 96 }),
            'GET /api/v1/media/t1': () => (++polls < 2 ? { id: 't1', status: 'running' } : { id: 't1', status: 'done', assets: [{ url: 'https://cdn/x.png' }] }),
        }
    );
    // Poll quickly in the test.
    const realSetTimeout = global.setTimeout;
    global.setTimeout = (fn) => realSetTimeout(fn, 1);
    try {
        const [[item]] = await new AdPloria().execute.call(ctx);
        assert.equal(item.json.status, 'done');
        assert.equal(item.json.assets[0].url, 'https://cdn/x.png');
        assert.equal(item.json.creditsCharged, 4);
    } finally {
        global.setTimeout = realSetTimeout;
    }
    const start = ctx.calls[0];
    assert.equal(start.body.type, 'text_to_image');
    assert.equal(start.body.aspectRatio, '1:1');
    assert.match(start.headers['Idempotency-Key'], /^n8n-e1-n1-0$/);
});

test('Create Post sends one channel with its text and the media links', async () => {
    const ctx = fakeContext(
        { resource: 'post', operation: 'create', type: 'schedule', date: '2026-12-10T09:00:00Z', text: 'Hello', platform: 'x', integrationIds: 'i1, i2', mediaUrls: 'https://cdn/x.png' },
        { 'POST /api/v1/social/posts': () => ({ posts: [{ id: 'p1' }] }) }
    );
    const [[item]] = await new AdPloria().execute.call(ctx);
    assert.deepEqual(item.json, { posts: [{ id: 'p1' }] });
    assert.deepEqual(ctx.calls[0].body, {
        type: 'schedule',
        date: '2026-12-10T09:00:00Z',
        channels: [{ platform: 'x', text: 'Hello', integrationIds: ['i1', 'i2'] }],
        mediaUrls: ['https://cdn/x.png'],
    });
});

test('the trigger registers a webhook on activate and rejects bad signatures', async () => {
    const trigger = new AdPloriaTrigger();
    const data = {};
    const calls = [];
    const hook = {
        getWorkflowStaticData: () => data,
        getNodeWebhookUrl: () => 'https://n8n.example.com/webhook/abc',
        getNodeParameter: () => ['media.completed'],
        getCredentials: async () => ({ apiKey: 'adp_live_x', baseUrl: 'https://api.test' }),
        getNode: () => ({ id: 't' }),
        helpers: { httpRequestWithAuthentication: async (_c, o) => { calls.push(o); return o.method === 'POST' ? { id: 'w1', secret: 'whsec_1' } : { webhooks: [{ id: 'w1' }] }; } },
    };
    assert.equal(await trigger.webhookMethods.default.checkExists.call(hook), false);
    await trigger.webhookMethods.default.create.call(hook);
    assert.deepEqual(calls[0].body, { url: 'https://n8n.example.com/webhook/abc', events: ['media.completed'] });
    assert.equal(data.secret, 'whsec_1');
    assert.equal(await trigger.webhookMethods.default.checkExists.call(hook), true);

    const { createHmac } = require('node:crypto');
    const body = JSON.stringify({ event: 'media.completed', data: { id: 't1' } });
    const mk = (sig) => ({
        getRequestObject: () => ({ rawBody: Buffer.from(body), body: JSON.parse(body), headers: { 'x-adploria-signature': sig } }),
        getWorkflowStaticData: () => data,
        getBodyData: () => JSON.parse(body),
        helpers: { returnJsonArray: (b) => [{ json: b }] },
    });
    const good = await trigger.webhook.call(mk(`sha256=${createHmac('sha256', 'whsec_1').update(body).digest('hex')}`));
    assert.equal(good.workflowData[0][0].json.data.id, 't1');
    const bad = await trigger.webhook.call(mk('sha256=deadbeef'));
    assert.equal(bad.workflowData, undefined);
});
