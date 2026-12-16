// Axios instance: attaches the JWT and routes 401s back to login.
const TOKEN_KEY = 'docvault_token';
const api = axios.create({ baseURL: '/api', timeout: 60000 });
api.interceptors.request.use((cfg) => {
  const t = localStorage.getItem(TOKEN_KEY);
  if (t) cfg.headers.Authorization = 'Bearer ' + t;
  return cfg;
});
api.interceptors.response.use((r) => r, (err) => {
  const url = (err.config && err.config.url) || '';
  if (err.response && err.response.status === 401 && !url.startsWith('/auth/login') && !url.startsWith('/auth/register')) {
    localStorage.removeItem(TOKEN_KEY);
    if (!location.hash.startsWith('#/login')) location.hash = '#/login';
  }
  return Promise.reject(err);
});
const errMsg = (e) => (e.response && e.response.data && e.response.data.message) || e.message || 'Something went wrong';

const fmtSize = (b = 0) => (b < 1024 ? b + ' B' : b < 1048576 ? (b / 1024).toFixed(1) + ' KB' : b < 1073741824 ? (b / 1048576).toFixed(1) + ' MB' : (b / 1073741824).toFixed(2) + ' GB');
const fmtDate = (d) => (d ? new Date(d).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }) : '—');
const fmtDateTime = (d) => (d ? new Date(d).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '—');
const toInputDate = (d) => (d ? new Date(d).toISOString().slice(0, 10) : '');
const toInputDateTime = (d) => { if (!d) return ''; const x = new Date(d); x.setMinutes(x.getMinutes() - x.getTimezoneOffset()); return x.toISOString().slice(0, 16); };
const kindOf = (t = '') => (t === 'application/pdf' ? 'pdf' : t.startsWith('image/') ? 'img' : t === 'text/plain' ? 'txt' : 'doc');

// PDF.js helpers (browser-side text extraction + preview)
pdfjsLib.GlobalWorkerOptions.workerSrc = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
async function extractPdfText(arrayBuffer, maxPages = 200) {
  const pdf = await pdfjsLib.getDocument({ data: new Uint8Array(arrayBuffer.slice(0)) }).promise;
  const out = [];
  for (let i = 1; i <= Math.min(pdf.numPages, maxPages); i += 1) {
    const page = await pdf.getPage(i);
    const tc = await page.getTextContent();
    out.push(tc.items.map((x) => x.str).join(' '));
  }
  return out.join('\n\n').trim();
}
async function fetchBlob(id, download = false) {
  const r = await api.get(`/documents/${id}/file`, { params: download ? { download: 1 } : {}, responseType: 'blob' });
  return r.data;
}
async function saveDownload(doc) {
  const blob = await fetchBlob(doc._id, true);
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = doc.originalName; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}
