import assert from 'node:assert/strict';
import test from 'node:test';

import { GET, handleNotionLotPost } from '../api/notion-lot.js';
import { NOTION_IDS } from '../api/_lib/notion-lot.js';

const LOT_PAGE_ID = '11111111-2222-3333-4444-555555555555';

function makeAuthFetch({ uid = 'admin-uid', email = 'admin@example.com', isAdmin = true, onNotion }) {
  return async (url, options = {}) => {
    const href = String(url);
    if (href.includes('accounts:lookup')) {
      return Response.json({
        users: [{ localId: uid, email, emailVerified: true }]
      });
    }
    if (href.includes('/documents/admins/')) {
      return isAdmin ? Response.json({ name: 'admin-doc' }) : new Response('', { status: 404 });
    }
    if (href.includes('/documents/user_access/')) {
      return Response.json({ name: 'user-access-doc' });
    }
    if (href.startsWith('https://api.notion.com/v1/')) {
      if (!onNotion) throw new Error(`Unexpected Notion call: ${href}`);
      return onNotion(href, options);
    }
    throw new Error(`Unexpected fetch URL: ${href}`);
  };
}

function withNotionKey(key, fn) {
  const prev = process.env.NOTION_API_KEY;
  if (key === undefined) {
    delete process.env.NOTION_API_KEY;
  } else {
    process.env.NOTION_API_KEY = key;
  }
  return Promise.resolve()
    .then(fn)
    .finally(() => {
      if (prev === undefined) {
        delete process.env.NOTION_API_KEY;
      } else {
        process.env.NOTION_API_KEY = prev;
      }
    });
}

test('GET /api/notion-lot returns 405 Method Not Allowed', async () => {
  const response = GET();
  assert.equal(response.status, 405);
  const body = await response.json();
  assert.equal(body.error, 'Method not allowed.');
});

test('POST /api/notion-lot rejects unauthenticated requests with 401', async () => {
  const req = new Request('https://example.test/api/notion-lot', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ action: 'subdivisions' })
  });

  const response = await handleNotionLotPost(req, { fetchImpl: async () => { throw new Error('Should not fetch'); } });
  assert.equal(response.status, 401);
});

test('POST /api/notion-lot rejects non-admin invited users with 403 and never calls Notion', async () => {
  let notionCalled = false;
  await withNotionKey('secret-notion-key', async () => {
    const fetchImpl = makeAuthFetch({
      uid: 'invited-non-admin-uid',
      email: 'subcontractor@example.com',
      isAdmin: false,
      onNotion: () => {
        notionCalled = true;
        return Response.json({});
      }
    });

    const req = new Request('https://example.test/api/notion-lot', {
      method: 'POST',
      headers: {
        authorization: 'Bearer valid-non-admin-token',
        'content-type': 'application/json'
      },
      body: JSON.stringify({
        action: 'update-subdivision',
        pageId: LOT_PAGE_ID,
        subdivision: 'Hijacked Subdivision'
      })
    });

    const response = await handleNotionLotPost(req, { fetchImpl });
    assert.equal(response.status, 403);
    assert.equal(notionCalled, false);
  });
});

test('POST /api/notion-lot returns 503 when NOTION_API_KEY is missing', async () => {
  await withNotionKey(undefined, async () => {
    const fetchImpl = makeAuthFetch({ uid: 'admin-missing-key-uid', isAdmin: true });
    const req = new Request('https://example.test/api/notion-lot', {
      method: 'POST',
      headers: {
        authorization: 'Bearer admin-token',
        'content-type': 'application/json'
      },
      body: JSON.stringify({ action: 'subdivisions' })
    });

    const response = await handleNotionLotPost(req, { fetchImpl });
    assert.equal(response.status, 503);
  });
});

test('POST /api/notion-lot returns subdivisions list for admin', async () => {
  await withNotionKey('secret-notion-key', async () => {
    const fetchImpl = makeAuthFetch({
      uid: 'admin-subdivisions-uid',
      isAdmin: true,
      onNotion: (href) => {
        assert.equal(href, `https://api.notion.com/v1/data_sources/${NOTION_IDS.projectsDataSource}`);
        return Response.json({
          properties: {
            Subdivision: {
              select: { options: [{ name: 'Northwood Trail' }, { name: 'Oak Ridge' }] }
            }
          }
        });
      }
    });

    const req = new Request('https://example.test/api/notion-lot', {
      method: 'POST',
      headers: {
        authorization: 'Bearer admin-token',
        'content-type': 'application/json'
      },
      body: JSON.stringify({ action: 'subdivisions' })
    });

    const response = await handleNotionLotPost(req, { fetchImpl });
    assert.equal(response.status, 200);
    const body = await response.json();
    assert.deepEqual(body, { subdivisions: ['Northwood Trail', 'Oak Ridge'] });
  });
});

test('POST /api/notion-lot updates lot subdivision for admin', async () => {
  let patchedBody = null;
  await withNotionKey('secret-notion-key', async () => {
    const fetchImpl = makeAuthFetch({
      uid: 'admin-update-sub-uid',
      isAdmin: true,
      onNotion: (href, options) => {
        if (options.method === 'PATCH') {
          patchedBody = JSON.parse(options.body);
          return Response.json({ id: LOT_PAGE_ID });
        }
        assert.equal(href, `https://api.notion.com/v1/pages/${LOT_PAGE_ID}`);
        return Response.json({
          id: LOT_PAGE_ID,
          parent: { data_source_id: NOTION_IDS.projectsDataSource }
        });
      }
    });

    const req = new Request('https://example.test/api/notion-lot', {
      method: 'POST',
      headers: {
        authorization: 'Bearer admin-token',
        'content-type': 'application/json'
      },
      body: JSON.stringify({
        action: 'update-subdivision',
        pageId: LOT_PAGE_ID,
        subdivision: 'Northwood Trail'
      })
    });

    const response = await handleNotionLotPost(req, { fetchImpl });
    assert.equal(response.status, 200);
    const body = await response.json();
    assert.deepEqual(body, { pageId: LOT_PAGE_ID, subdivision: 'Northwood Trail' });
    assert.deepEqual(patchedBody, {
      properties: { Subdivision: { select: { name: 'Northwood Trail' } } }
    });
  });
});

test('POST /api/notion-lot rejects malformed, null, oversized, and unknown-action payloads', async () => {
  await withNotionKey('secret-notion-key', async () => {
    const fetchImpl = makeAuthFetch({ uid: 'admin-validation-uid', isAdmin: true });
    const makeReq = (rawBody) => new Request('https://example.test/api/notion-lot', {
      method: 'POST',
      headers: {
        authorization: 'Bearer admin-token',
        'content-type': 'application/json'
      },
      body: rawBody
    });

    const malformed = await handleNotionLotPost(makeReq('{bad json'), { fetchImpl });
    assert.equal(malformed.status, 400);

    const nullBody = await handleNotionLotPost(makeReq('null'), { fetchImpl });
    assert.equal(nullBody.status, 400);

    const unknownAction = await handleNotionLotPost(makeReq(JSON.stringify({ action: 'delete-everything' })), { fetchImpl });
    assert.equal(unknownAction.status, 400);

    const oversized = await handleNotionLotPost(makeReq(JSON.stringify({ name: 'a'.repeat(20000) })), { fetchImpl });
    assert.equal(oversized.status, 413);
  });
});
