import { createHash, randomUUID } from 'node:crypto';
import { RequestError, applyAction, buildReport, initialState, reportMonth, validDate } from './cloud-ledger.mjs';

const DAY_MILLISECONDS = 86_400_000;
const MAX_RECEIPT_BYTES = 4 * 1024 * 1024;
const MAX_WORKSPACE_BYTES = 4 * 1024 * 1024;
const MAX_ATTEMPTS = 4;
const USER_PATH = '/api/money/user';
const OBSERVER_PATH = '/api/money/observer';
const RECEIPT_PATH = '/api/money/receipt';
const responseHeaders = {
    'Cache-Control': 'private, no-store',
    'Netlify-CDN-Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
};
const receiptSuffixes = {
    'application/pdf': ['pdf'],
    'image/png': ['png'],
    'image/jpeg': ['jpg', 'jpeg'],
    'image/webp': ['webp'],
};

function json(body, status = 200, headers = {}) {
    return Response.json(body, { status, headers: { ...responseHeaders, ...headers } });
}

function requestToday(requestedDate, now) {
    const current = now.toISOString().slice(0, 10);
    if (!validDate(requestedDate)) return current;
    const difference = Math.abs(Date.parse(requestedDate) - Date.parse(current));
    return difference <= DAY_MILLISECONDS ? requestedDate : current;
}

function effectiveToday(state, today) {
    const firstDay = state.settings.startMonth + '-01';
    return firstDay > today ? firstDay : today;
}

async function readBody(request, maxBytes, limitMessage) {
    if (Number(request.headers.get('Content-Length')) > maxBytes) {
        throw new RequestError(limitMessage, 413);
    }
    const bytes = await request.arrayBuffer();
    if (bytes.byteLength > maxBytes) throw new RequestError(limitMessage, 413);
    return bytes;
}

async function readFields(request) {
    const contentType = request.headers.get('Content-Type') || '';
    if (contentType.split(';')[0].trim().toLowerCase() !== 'application/json') {
        throw new RequestError('The request could not be completed.', 415);
    }
    const bytes = await readBody(request, 16 * 1024, 'The request could not be completed.');
    let fields;
    try {
        fields = JSON.parse(new TextDecoder().decode(bytes));
    } catch {
        throw new RequestError('The request could not be completed.');
    }
    if (!fields || typeof fields !== 'object' || Array.isArray(fields)) {
        throw new RequestError('The request could not be completed.');
    }
    return fields;
}

async function readReceipt(request) {
    const chooseFile = 'Choose a PDF or image up to 4 MB.';
    const fileSizeMessage = 'The receipt must be between 1 byte and 4 MB.';
    const contentType = request.headers.get('Content-Type') || '';
    if (!/^multipart\/form-data\s*;/i.test(contentType)) throw new RequestError(chooseFile, 415);
    const bytes = await readBody(request, MAX_RECEIPT_BYTES + 16 * 1024, fileSizeMessage);
    let form;
    try {
        form = await new Response(bytes, { headers: { 'Content-Type': contentType } }).formData();
    } catch {
        throw new RequestError(chooseFile);
    }
    const file = form.get('file');
    if (!(file instanceof File) || !file.name) throw new RequestError(chooseFile);
    if (file.size < 1 || file.size > MAX_RECEIPT_BYTES) throw new RequestError(fileSizeMessage, 413);
    const name = file.name.trim();
    if (!name || Array.from(name).length > 180) throw new RequestError('Use a file name within 180 characters.');

    const header = new Uint8Array(await file.slice(0, 12).arrayBuffer());
    const part = (start, end) => String.fromCharCode(...header.slice(start, end));
    let mime;
    if (part(0, 5) === '%PDF-') mime = 'application/pdf';
    else if (part(0, 8) === '\x89PNG\r\n\x1a\n') mime = 'image/png';
    else if (header[0] === 0xff && header[1] === 0xd8 && header[2] === 0xff) mime = 'image/jpeg';
    else if (part(0, 4) === 'RIFF' && part(8, 12) === 'WEBP') mime = 'image/webp';
    if (!mime) throw new RequestError('Choose a PDF, PNG, JPEG, or WebP receipt.');

    return {
        fields: { id: randomUUID().replaceAll('-', ''), transactionId: form.get('transactionId'), name, mime, size: file.size },
        binary: file,
    };
}

function proofKey(account, id) {
    return `${account}/receipt/${id}`;
}

function attachmentName(receipt) {
    const suffixes = receiptSuffixes[receipt.mime];
    const original = receipt.name.replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069/\\]/g, '_') || 'receipt';
    const reportedSuffix = original.includes('.') ? original.split('.').at(-1).toLowerCase() : '';
    const name = suffixes.includes(reportedSuffix) ? original : original + '.' + suffixes[0];
    const encoded = encodeURIComponent(name).replace(/['()*]/g, character => '%' + character.charCodeAt(0).toString(16).toUpperCase());
    return `attachment; filename="receipt.${suffixes[0]}"; filename*=UTF-8''${encoded}`;
}

async function openReceipt(store, account, ledgerKey, id) {
    const missing = 'That receipt could not be found.';
    if (!/^[a-f\d]{32}$/.test(id || '')) throw new RequestError(missing, 404);
    const state = await store.get(ledgerKey, { type: 'json', consistency: 'strong' });
    const receipt = state?.receipts.find(item => item.id === id);
    if (!receipt || !Object.hasOwn(receiptSuffixes, receipt.mime)) throw new RequestError(missing, 404);
    const binary = await store.get(proofKey(account, id), { type: 'arrayBuffer', consistency: 'strong' });
    if (!binary) throw new RequestError(missing, 404);
    return new Response(binary, {
        headers: {
            ...responseHeaders,
            'Content-Type': receipt.mime,
            'Content-Disposition': attachmentName(receipt),
            'Content-Security-Policy': "default-src 'none'; sandbox",
        },
    });
}

async function removeProof(store, key) {
    try {
        await store.delete(key);
    } catch {
        console.error('Money Map could not remove an unlinked receipt blob.');
    }
}

async function saveWorkspace(store, account, ledgerKey, action, fields, binary, targetMonth, today) {
    const attachment = binary ? proofKey(account, fields.id) : null;
    let storedAttachment = false;
    let storedLedger = false;
    let statusUnknown = false;
    try {
        for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt += 1) {
            const existing = await store.getWithMetadata(ledgerKey, { type: 'json', consistency: 'strong' });
            const state = existing?.data ?? initialState(today);
            const date = effectiveToday(state, today);
            const selected = reportMonth(targetMonth, state, date);
            applyAction(action, fields, state, selected, date);
            if (Buffer.byteLength(JSON.stringify(state), 'utf8') > MAX_WORKSPACE_BYTES) {
                throw new RequestError('This account has reached its storage limit.', 413);
            }

            if (attachment && !storedAttachment) {
                const write = await store.set(attachment, binary, { onlyIfNew: true });
                if (!write.modified) throw new RequestError('The request could not be completed.', 409);
                storedAttachment = true;
            }
            const condition = existing ? { onlyIfMatch: existing.etag } : { onlyIfNew: true };
            statusUnknown = true;
            const result = await store.setJSON(ledgerKey, state, condition);
            statusUnknown = false;
            if (!result.modified) continue;
            storedLedger = true;
            if (action === 'receipt/delete') await removeProof(store, proofKey(account, fields.id));
            return { state, report: buildReport(state, reportMonth(targetMonth, state, date), date), today: date };
        }
        throw new RequestError('Your changes conflicted with another update. Please try again.', 409);
    } catch (error) {
        // A failed network response can follow a successful write. Retain the receipt in that case.
        if (storedAttachment && !storedLedger && !statusUnknown) await removeProof(store, attachment);
        throw error;
    }
}

export function createWorkspaceHandler({ getUser, verifyRequestOrigin, createStore, now = () => new Date() }) {
    return async (request, context) => {
        try {
            const url = new URL(request.url);
            const path = url.pathname;
            if (![USER_PATH, OBSERVER_PATH, RECEIPT_PATH].includes(path)) {
                return json({ error: 'That action could not be found.' }, 404);
            }
            const user = await getUser(request, context);
            if (typeof user?.id !== 'string' || !user.id) {
                return json({ error: 'Sign in to access your account.' }, 401);
            }
            const method = request.method;
            if (path === OBSERVER_PATH && method !== 'GET') {
                return json({ error: 'The Observer view is read-only.' }, 405, { Allow: 'GET' });
            }
            if (method !== 'GET' && (path !== USER_PATH || method !== 'POST')) {
                return json({ error: 'That action could not be found.' }, 405, { Allow: path === USER_PATH ? 'GET, POST' : 'GET' });
            }
            if (method === 'POST') {
                try {
                    const result = await verifyRequestOrigin(request);
                    if (result === false || request.headers.get('X-Money-Dashboard-Request') !== '1') throw new Error();
                } catch {
                    return json({ error: 'The request could not be completed.' }, 403);
                }
            }

            const store = createStore(context);
            const account = 'accounts/' + createHash('sha256').update(user.id).digest('hex');
            const ledgerKey = account + '/ledger';
            if (path === RECEIPT_PATH) return await openReceipt(store, account, ledgerKey, url.searchParams.get('id'));
            const today = requestToday(url.searchParams.get('today'), now());
            const month = url.searchParams.get('month');
            if (method === 'GET') {
                const state = await store.get(ledgerKey, { type: 'json', consistency: 'strong' }) ?? initialState(today);
                const date = effectiveToday(state, today);
                return json({ state, report: buildReport(state, reportMonth(month, state, date), date), today: date });
            }
            const action = url.searchParams.get('action');
            const { fields, binary } = action === 'receipt/add'
                ? await readReceipt(request)
                : { fields: await readFields(request) };
            return json(await saveWorkspace(store, account, ledgerKey, action, fields, binary, month, today));
        } catch (error) {
            if (error instanceof RequestError) return json({ error: error.message }, error.status);
            console.error('Money Map workspace could not complete the request.');
            return json({ error: 'The dashboard could not access its saved data.' }, 503);
        }
    };
}
