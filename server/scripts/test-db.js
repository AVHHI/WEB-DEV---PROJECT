/**
 * End-to-end integration test: boots the real Express app against a REAL MongoDB
 * (a separate "<db>_test" database that is dropped afterwards) and exercises every
 * collection and route over HTTP, including authorization between two users.
 *
 *   npm run test:db
 */
const path = require('path');
const os = require('os');
const fs = require('fs');
require('dotenv').config({ path: path.join(__dirname, '../.env') });

const base = process.env.MONGO_URI_TEST || (process.env.MONGO_URI || 'mongodb://127.0.0.1:27017/docvault').replace(/\/([^/?]+)(\?|$)/, '/$1_test$2');
process.env.MONGO_URI = base;
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test_secret_test_secret_test_secret_123';
process.env.UPLOAD_DIR = path.join(os.tmpdir(), 'docvault-test-uploads-' + Date.now());
process.env.BCRYPT_ROUNDS = '4';

const mongoose = require('mongoose');
const config = require('../src/config/env');
const { connectDB, disconnectDB } = require('../src/config/db');
const app = require('../src/app');
const models = require('../src/models');
const reminderJob = require('../src/services/reminderJob');

let passed = 0; let failed = 0;
const ok = (cond, name) => { if (cond) { passed += 1; console.log('  ✔', name); } else { failed += 1; console.log('  ✘', name); } };
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');

(async () => {
  console.log('Connecting to', base.replace(/\/\/.*@/, '//***@'));
  await connectDB(base);
  await mongoose.connection.dropDatabase();
  await mongoose.syncIndexes();
  const server = app.listen(0);
  const url = `http://127.0.0.1:${server.address().port}/api`;
  const call = async (method, p, { token, body, form } = {}) => {
    const headers = {}; if (token) headers.Authorization = 'Bearer ' + token;
    let payload; if (form) payload = form; else if (body) { headers['Content-Type'] = 'application/json'; payload = JSON.stringify(body); }
    const r = await fetch(url + p, { method, headers, body: payload });
    const ct = r.headers.get('content-type') || '';
    return { status: r.status, data: ct.includes('json') ? await r.json() : await r.text() };
  };
  const upload = (token, name, buf, type, fields = {}) => {
    const form = new FormData();
    Object.entries(fields).forEach(([k, v]) => form.append(k, v));
    form.append('file', new Blob([buf], { type }), name);
    return call('POST', '/documents', { token, form });
  };

  try {
    console.log('\nAuth');
    let r = await call('POST', '/auth/register', { body: { name: 'Alice', email: 'alice@test.dev', password: 'Passw0rdOK' } });
    ok(r.status === 201 && r.data.token, 'register'); const A = r.data.token;
    r = await call('POST', '/auth/register', { body: { name: 'Alice', email: 'alice@test.dev', password: 'Passw0rdOK' } });
    ok(r.status === 409, 'duplicate email rejected');
    r = await call('POST', '/auth/register', { body: { name: 'Bob', email: 'bob@test.dev', password: 'short' } });
    ok(r.status === 400, 'weak password rejected');
    r = await call('POST', '/auth/register', { body: { name: 'Bob', email: 'bob@test.dev', password: 'Passw0rdOK' } }); const B = r.data.token;
    const stored = await models.User.findOne({ email: 'alice@test.dev' }).select('+password');
    ok(stored.password.startsWith('$2') && stored.password !== 'Passw0rdOK', 'password stored as bcrypt hash');
    r = await call('POST', '/auth/login', { body: { email: 'alice@test.dev', password: 'wrong' } }); ok(r.status === 401, 'wrong password -> 401');
    r = await call('POST', '/auth/login', { body: { email: { $ne: null }, password: 'x' } }); ok(r.status === 401 || r.status === 400, 'NoSQL operator injection blocked');
    r = await call('GET', '/documents'); ok(r.status === 401, 'no token -> 401');
    r = await call('GET', '/auth/me', { token: A }); ok(r.data.user.email === 'alice@test.dev', 'GET /auth/me');

    console.log('\nFolders / categories / tags');
    r = await call('POST', '/folders', { token: A, body: { name: 'Invoices' } }); const folder = r.data.folder; ok(r.status === 201, 'create folder');
    r = await call('POST', '/folders', { token: A, body: { name: '2026', parentId: folder._id } }); const sub = r.data.folder; ok(r.status === 201, 'create sub-folder');
    r = await call('PUT', `/folders/${folder._id}`, { token: A, body: { parentId: sub._id } }); ok(r.status === 400, 'folder cycle rejected');
    r = await call('DELETE', `/folders/${folder._id}`, { token: A }); ok(r.status === 409, 'cannot delete folder with children');
    r = await call('POST', '/categories', { token: A, body: { name: 'Finance', color: '#ff00aa' } }); const cat = r.data.category; ok(r.status === 201, 'create category');
    r = await call('POST', '/categories', { token: A, body: { name: 'Finance' } }); ok(r.status === 409, 'duplicate category -> 409');
    r = await call('POST', '/tags', { token: A, body: { name: 'Urgent' } }); ok(r.status === 201 && r.data.tag.name === 'urgent', 'create tag (lower-cased)');

    console.log('\nDocuments');
    r = await upload(A, 'note.txt', Buffer.from('Invoice number 4471 for ACME Corporation, total due 1200 USD'), 'text/plain',
      { folderId: sub._id, categoryId: cat._id, tags: 'invoice, urgent', expiryDate: new Date(Date.now() + 3 * 864e5).toISOString().slice(0, 10) });
    ok(r.status === 201, 'upload txt'); const doc = r.data.document;
    ok(!doc.filePath && !doc.storedFileName && !doc.fileHash, 'storage internals not exposed');
    ok(doc.tags.length === 2 && doc.category && doc.folder, 'tags/category/folder linked');
    r = await upload(A, 'note-copy.txt', Buffer.from('Invoice number 4471 for ACME Corporation, total due 1200 USD'), 'text/plain'); ok(r.status === 409, 'duplicate content rejected');
    r = await upload(A, 'evil.pdf', Buffer.from('MZ not a pdf at all'), 'application/pdf'); ok(r.status === 415, 'fake PDF (bad magic bytes) rejected');
    r = await upload(A, 'run.exe', Buffer.from('MZ'), 'application/octet-stream'); ok(r.status === 415, 'disallowed type rejected');
    r = await upload(A, 'pic.png', PNG, 'image/png', { runOcr: 'false' }); ok(r.status === 201 && r.data.document.ocrStatus === 'skipped', 'upload png (OCR off)'); const png = r.data.document;
    await new Promise((s) => setTimeout(s, 800)); // background text read
    r = await call('GET', `/ocr/${doc._id}`, { token: A }); ok(r.data.status === 'completed' && r.data.text.includes('ACME'), 'plain-text extraction stored (documents + extracted_text)');
    ok((await models.ExtractedText.countDocuments({ documentId: doc._id })) === 1, 'extracted_text collection row exists');
    r = await call('PUT', `/ocr/${png._id}/text`, { token: A, body: { text: 'Scanned receipt Contoso 99.50', engine: 'pdf.js' } }); ok(r.data.status === 'completed', 'save client-extracted text');

    console.log('\nList / search / update');
    r = await call('GET', `/documents?folderId=${sub._id}&favourite=false`, { token: A }); ok(r.data.total === 1, 'filter by folder');
    r = await call('GET', `/documents?tag=${doc.tags[0]._id}`, { token: A }); ok(r.data.total === 1, 'filter by tag');
    r = await call('GET', '/documents?expiring=true', { token: A }); ok(r.data.total === 1, 'filter expiring');
    r = await call('GET', '/search?q=ACME', { token: A }); ok(r.data.results.length === 1 && r.data.results[0].snippet, 'search text + snippet');
    r = await call('GET', '/search?q=finance', { token: A }); ok(r.data.results.length === 1, 'search by category name');
    r = await call('GET', '/search?q=Contoso', { token: A }); ok(r.data.results.some((x) => x._id === png._id), 'search saved text');
    r = await call('PATCH', `/documents/${doc._id}`, { token: A, body: { originalName: 'invoice-4471.txt', folderId: null } }); ok(r.data.document.originalName === 'invoice-4471.txt' && r.data.document.folder === null, 'rename + move');
    r = await call('PATCH', `/documents/${doc._id}/favourite`, { token: A }); ok(r.data.isFavourite === true, 'toggle favourite');
    r = await call('GET', `/documents/${doc._id}/file`, { token: A }); ok(r.status === 200 && String(r.data).includes('ACME'), 'authenticated file download');
    r = await call('GET', `/documents/${doc._id}/activity`, { token: A }); ok(r.data.activity.length >= 3, 'activity log written');

    console.log('\nAuthorization (user B vs user A data)');
    for (const [m, p] of [['GET', `/documents/${doc._id}`], ['GET', `/documents/${doc._id}/file`], ['PATCH', `/documents/${doc._id}`], ['DELETE', `/documents/${doc._id}`], ['GET', `/ocr/${doc._id}`], ['PUT', `/folders/${folder._id}`], ['DELETE', `/categories/${cat._id}`]]) {
      r = await call(m, p, { token: B, body: {} }); ok(r.status === 404, `${m} ${p.split('/')[1]} of another user -> 404`);
    }
    r = await call('GET', '/documents', { token: B }); ok(r.data.total === 0, 'user B sees no documents');
    r = await call('GET', '/search?q=ACME', { token: B }); ok(r.data.results.length === 0, 'user B search leaks nothing');
    r = await upload(B, 'x.txt', Buffer.from('hello'), 'text/plain', { folderId: folder._id }); ok(r.status === 404, "cannot file into another user's folder");
    const bUser = await models.User.findOne({ email: 'bob@test.dev' });
    const bDir = path.join(config.uploadDir, String(bUser._id));
    ok(!fs.existsSync(bDir) || fs.readdirSync(bDir).length === 0, 'rejected upload cleaned from disk');

    console.log('\nReminders / notifications / dashboard');
    r = await call('POST', '/reminders', { token: A, body: { title: 'Pay invoice', remindAt: new Date(Date.now() - 1000).toISOString(), documentId: doc._id } }); ok(r.status === 201, 'create reminder');
    await reminderJob.tick();
    r = await call('GET', '/notifications', { token: A });
    ok(r.data.notifications.some((n) => n.type === 'reminder'), 'due reminder became notification');
    ok(r.data.notifications.some((n) => n.type === 'expiry'), 'expiry notification generated');
    const before = r.data.total; await reminderJob.tick(); r = await call('GET', '/notifications', { token: A }); ok(r.data.total === before, 'notifications are de-duplicated');
    r = await call('PATCH', '/notifications/read-all', { token: A }); ok(r.data.updated >= 2, 'mark all read');
    r = await call('GET', '/dashboard/stats', { token: A });
    ok(r.data.totals.documents === 2 && r.data.byType.length === 2 && r.data.byCategory.length >= 1 && r.data.byMonth.length === 6, 'dashboard aggregation');

    console.log('\nDeletes / cascades');
    r = await call('DELETE', `/tags/${doc.tags[0]._id}`, { token: A }); ok(r.status === 200, 'delete tag');
    ok((await models.Document.findById(doc._id)).tags.length === 1, 'tag pulled from document');
    r = await call('DELETE', `/categories/${cat._id}`, { token: A }); ok((await models.Document.findById(doc._id)).categoryId === null, 'category cleared on document');
    r = await call('DELETE', `/folders/${sub._id}`, { token: A }); ok(r.status === 200, 'delete leaf folder');
    r = await call('DELETE', `/documents/${doc._id}`, { token: A }); ok(r.status === 200, 'delete document');
    ok(!(await models.ExtractedText.exists({ documentId: doc._id })) && !(await models.Reminder.exists({ documentId: doc._id })), 'extracted text + reminders removed');
    ok(fs.readdirSync(path.join(config.uploadDir, String(stored._id))).length === 1, 'file removed from private storage (only the PNG remains)');
  } catch (e) {
    failed += 1; console.error('\nTEST CRASHED:', e);
  } finally {
    server.close();
    await mongoose.connection.dropDatabase().catch(() => {});
    fs.rmSync(config.uploadDir, { recursive: true, force: true });
    await disconnectDB();
    console.log(`\n${passed} passed, ${failed} failed`);
    process.exit(failed ? 1 : 0);
  }
})();
