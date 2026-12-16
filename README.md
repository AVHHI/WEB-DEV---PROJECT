# DocVault — Document Management System with OCR

React · Node.js · Express · MongoDB (Mongoose) · Multer · Tesseract.js · PDF.js · JWT · Bcrypt · Axios · React Router

One Express server serves both the REST API (`/api/*`) and the React client, so there is a single command to run everything.

```
docvault/
├── client/                    React app (no build step: React, React Router, Axios, PDF.js load from CDNs)
│   ├── index.html
│   ├── css/styles.css
│   └── js/ api.js · ui.jsx · documents.jsx · pages.jsx · app.jsx
└── server/
    ├── server.js              entry point (connect DB → listen → start reminder job)
    ├── .env.example
    ├── scripts/test-db.js     end-to-end database + API test
    ├── storage/uploads/       PRIVATE file storage (never served statically)
    └── src/
        ├── app.js             helmet, CORS, sanitising, routes, static client, error handler
        ├── config/            env.js, db.js
        ├── models/            9 Mongoose schemas
        ├── controllers/       auth, user, document, folder, category, tag, search, ocr, reminder, notification, dashboard
        ├── routes/index.js
        ├── middleware/        auth (JWT), upload (Multer + signature check), security, error
        └── services/          storage (local, swappable), ocr (Tesseract.js), reminderJob, activity
```

## 1. Prerequisites
* Node.js 18+ (20/22 recommended)
* MongoDB — either **local Community Server** or a free **MongoDB Atlas** cluster

## 2. MongoDB setup

### Option A — Local MongoDB
1. Install MongoDB Community Server (https://www.mongodb.com/try/download/community) and make sure the service is running (`mongod`).
2. In `server/.env` use: `MONGO_URI=mongodb://127.0.0.1:27017/docvault`
3. The `docvault` database and all collections/indexes are created automatically on first start.

### Option B — MongoDB Atlas
1. Create a free cluster at https://cloud.mongodb.com.
2. *Database Access* → add a database user (username + password).
3. *Network Access* → add your IP address (use `0.0.0.0/0` only for quick testing).
4. *Connect* → *Drivers* → copy the `mongodb+srv://…` string and put it in `server/.env`:
   `MONGO_URI=mongodb+srv://<user>:<password>@<cluster>.mongodb.net/docvault?retryWrites=true&w=majority`
   (URL-encode special characters in the password, e.g. `@` → `%40`.)

## 3. Run
```bash
cd server
npm install
cp .env.example .env        # Windows: copy .env.example .env
# edit .env → set MONGO_URI and a long random JWT_SECRET
#   node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
npm start                   # or: npm run dev
```
Open **http://localhost:5000**, create an account and upload a document.

## 4. Test the database layer
```bash
cd server
npm run test:db
```
Boots the real app against `<your db>_test` (dropped afterwards; override with `MONGO_URI_TEST`) and checks ~60 behaviours over HTTP: auth, all CRUD, uploads, duplicate/fake-file rejection, text search, OCR text storage, reminders → notifications, aggregation dashboard, cascading deletes, and that user B can never read/modify user A's data.

## 5. Collections
`users`, `documents`, `folders`, `categories`, `tags`, `reminders`, `notifications`, `extracted_text`, `document_activity` — each with its own schema in `server/src/models`, ObjectId references, validation, timestamps and indexes (per-user compound indexes, a weighted text index on `originalName` + `extractedText`, unique `userId+fileHash` for duplicate prevention, unique per-user names for folders/categories/tags).

## 6. How OCR works
| File | Where text is extracted |
|---|---|
| PNG / JPG / WEBP | **Server**, Tesseract.js (background job; status `pending → processing → completed/failed`). The first run downloads the language data (`OCR_LANG`, default `eng`), so it needs internet once. |
| PDF | **Browser**, PDF.js reads the text layer and posts it to `PUT /api/ocr/:id/text` |
| TXT | Server reads it directly |
| DOCX | Stored and previewable via download, no text extraction |

Limitation: scanned PDFs without a text layer return "No text found". Upload the pages as images for OCR.
Extracted text is saved in both `extracted_text` and `documents.extractedText` and is immediately searchable.

## 7. REST API (all routes except auth need `Authorization: Bearer <jwt>`)
| Area | Endpoints |
|---|---|
| Auth | `POST /api/auth/register` · `POST /api/auth/login` · `GET /api/auth/me` |
| Users | `GET/PUT /api/users/me` |
| Documents | `GET/POST /api/documents` (multipart field `file`) · `GET/PATCH/DELETE /api/documents/:id` · `PATCH /:id/favourite` · `GET /:id/file[?download=1]` · `GET /:id/activity` |
| Folders / Categories / Tags | `GET/POST /api/{folders,categories,tags}` · `PUT/DELETE /api/{…}/:id` |
| Search | `GET /api/search?q=` |
| OCR | `GET /api/ocr/:documentId` · `POST /:documentId/run` · `PUT /:documentId/text` |
| Reminders | `GET/POST /api/reminders` · `PUT/DELETE /api/reminders/:id` |
| Notifications | `GET /api/notifications` · `GET /unread-count` · `PATCH /:id/read` · `PATCH /read-all` · `DELETE /:id` · `DELETE /` |
| Dashboard | `GET /api/dashboard/stats` (MongoDB `$facet` aggregation) |

List filters for `GET /api/documents`: `folderId` (`root` = unfiled), `categoryId`, `tag`, `favourite=true`, `expiring=true`, `type=pdf|image|text`, `ocrStatus`, `sort=newest|oldest|name|size|expiry`, `page`, `limit`.

## 8. Security measures
* Passwords hashed with bcrypt (cost from `BCRYPT_ROUNDS`); JWT auth middleware on every private route; generic login error; rate-limited auth routes.
* **Every query is scoped by `userId`** and referenced folders/categories/documents are ownership-checked. Other users' resources return `404`.
* Uploads: extension + MIME whitelist, **magic-number verification**, size limit (`MAX_FILE_SIZE_MB`), random stored file names, per-user directories, SHA-256 duplicate detection, cleanup of rejected files.
* Files live in `server/storage/uploads` which is **not** a static directory. They're only streamed by `GET /api/documents/:id/file` after JWT + ownership checks, with `nosniff`, `no-store` and a sandbox CSP. The client previews through authenticated blobs, so no public URL ever exists. Storage paths are never returned by the API.
* Input validation in controllers + Mongoose validators, operator-injection stripping (`$…` / dotted keys), helmet headers, centralised error handler (no stack traces in production), secrets only from environment variables.

## 9. Notes
* **Cloud storage later:** `src/services/storage.js` is the only file touching the disk. Implement the same methods (`abs/createReadStream/read/remove/hash`) for S3/GCS and swap the export.
* **Production front-end:** the JSX is compiled in the browser by Babel (zero tooling, matches "no build step"). That's why the CSP allows `'unsafe-inline'/'unsafe-eval'` for scripts. For production, precompile the JSX (e.g. Vite) and remove those two CSP keywords in `src/app.js`.
* The in-memory rate limiter and the 60-second reminder job suit a single instance; use Redis/a queue when scaling out.
* Browser extraction of very large PDFs is capped at 200 pages.
