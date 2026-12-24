import { HttpError, errorResponse, jsonResponse, requireAdminAccess } from './_lib/firebase-auth.js';
import {
  createLotPage,
  listSubdivisions,
  parseLotRequest,
  parsePageId,
  parseSubdivision,
  resolveNotionKey,
  updateLotSubdivision
} from './_lib/notion-lot.js';

const MAX_BODY_BYTES = 16 * 1024;

/**
 * The lot's Notion page (the Notion key only lives on the server):
 * - "create" (default): make the page for a new project
 * - "subdivisions": the Subdivision choices already in Notion
 * - "update-subdivision": change a lot page's Subdivision
 */
export async function handleNotionLotPost(request, { fetchImpl = fetch } = {}) {
  try {
    await requireAdminAccess(request, fetchImpl, { rateLimit: 20 });

    const apiKey = resolveNotionKey();
    if (!apiKey) {
      throw new HttpError(503, 'Notion is not set up on the server yet (NOTION_API_KEY is missing in Vercel).');
    }

    const rawBody = await request.text();
    if (Buffer.byteLength(rawBody, 'utf8') > MAX_BODY_BYTES) {
      throw new HttpError(413, 'The request is too large.');
    }

    let payload;
    try {
      payload = JSON.parse(rawBody);
    } catch {
      throw new HttpError(400, 'The request was not readable.');
    }

    if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
      throw new HttpError(400, 'The request was not readable.');
    }

    const ctx = { apiKey, fetchImpl };
    const action = payload.action || 'create';
    if (action === 'subdivisions') {
      return jsonResponse({ subdivisions: await listSubdivisions(ctx) });
    }
    if (action === 'update-subdivision') {
      const result = await updateLotSubdivision({
        pageId: parsePageId(payload.pageId),
        subdivision: parseSubdivision(payload.subdivision)
      }, ctx);
      return jsonResponse(result);
    }
    if (action !== 'create') throw new HttpError(400, 'Unknown request.');

    const result = await createLotPage(parseLotRequest(payload), ctx);
    return jsonResponse(result);
  } catch (error) {
    return errorResponse(error);
  }
}

export async function POST(request) {
  return handleNotionLotPost(request);
}

export function GET() {
  return jsonResponse({ error: 'Method not allowed.' }, 405);
}

export const maxDuration = 60;
