/* ---------- Document card ---------- */
function DocCard({ doc, onChanged }) {
  const notify = useToast();
  const [confirm, setConfirm] = useState(false);
  const fav = async () => { try { await api.patch(`/documents/${doc._id}/favourite`); onChanged(); } catch (e) { notify(errMsg(e), 'error'); } };
  const del = async () => { try { await api.delete(`/documents/${doc._id}`); notify('Document deleted', 'success'); onChanged(); } catch (e) { notify(errMsg(e), 'error'); } };
  const soon = doc.expiryDate && new Date(doc.expiryDate) < new Date(Date.now() + 30 * 864e5);
  return (
    <div className="glass hover col">
      <div className="doc-top">
        <FileIcon type={doc.fileType} />
        <div className="grow" style={{ minWidth: 0 }}>
          <Link className="doc-name" to={`/documents/${doc._id}`} title={doc.originalName}>{doc.originalName}</Link>
          <span className="muted small">{fmtSize(doc.fileSize)} · {fmtDate(doc.createdAt)}</span>
        </div>
        <button className={'fav' + (doc.isFavourite ? '' : ' off')} onClick={fav} title="Favourite">{doc.isFavourite ? '★' : '☆'}</button>
      </div>
      <div className="row" style={{ gap: 6 }}>
        <OcrChip s={doc.ocrStatus} />
        {doc.folder && <span className="chip">📁 {doc.folder.name}</span>}
        {doc.category && <span className="chip" style={{ color: doc.category.color, borderColor: doc.category.color + '66' }}>● {doc.category.name}</span>}
        {soon && <span className="chip warn">⏳ {fmtDate(doc.expiryDate)}</span>}
      </div>
      {doc.tags.length > 0 && <div className="tags">{doc.tags.map((t) => <span key={t._id} className="chip cy">#{t.name}</span>)}</div>}
      <div className="row">
        <Link className="btn sm" to={`/documents/${doc._id}`}>Open</Link>
        <button className="btn sm" onClick={() => saveDownload(doc).catch((e) => notify(errMsg(e), 'error'))}>Download</button>
        <button className="btn sm danger right" onClick={() => setConfirm(true)}>Delete</button>
      </div>
      {confirm && <Confirm title="Delete document?" text={`"${doc.originalName}", its extracted text, reminders and activity will be permanently removed.`} onYes={del} onClose={() => setConfirm(false)} />}
    </div>
  );
}

/* ---------- Upload ---------- */
function UploadPanel({ lookups, defaultFolder, onDone }) {
  const notify = useToast();
  const input = useRef();
  const [over, setOver] = useState(false);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);
  const [status, setStatus] = useState('');
  const [f, setF] = useState({ folderId: defaultFolder || '', categoryId: '', tags: '', expiryDate: '', runOcr: true });
  useEffect(() => setF((s) => ({ ...s, folderId: defaultFolder || '' })), [defaultFolder]);

  const upload = async (files) => {
    if (!files.length) return;
    setBusy(true);
    let ok = 0;
    for (const file of files) {
      try {
        setStatus(`Uploading ${file.name}…`); setProgress(0);
        const fd = new FormData();
        fd.append('folderId', f.folderId); fd.append('categoryId', f.categoryId); fd.append('tags', f.tags);
        fd.append('expiryDate', f.expiryDate); fd.append('runOcr', f.runOcr);
        fd.append('file', file); // file last so text fields are available to multer
        const { data } = await api.post('/documents', fd, { onUploadProgress: (e) => setProgress(Math.round((e.loaded / (e.total || file.size)) * 100)) });
        ok += 1;
        if (f.runOcr && file.type === 'application/pdf') {
          setStatus(`Extracting text from ${file.name} (PDF.js)…`);
          try {
            const text = await extractPdfText(await file.arrayBuffer());
            await api.put(`/ocr/${data.document._id}/text`, { text, engine: 'pdf.js' });
          } catch (e) { notify('PDF text extraction failed: ' + errMsg(e), 'error'); }
        }
      } catch (e) { notify(`${file.name}: ${errMsg(e)}`, 'error'); }
    }
    setBusy(false); setStatus(''); setProgress(0);
    if (input.current) input.current.value = '';
    if (ok) { notify(`${ok} file${ok > 1 ? 's' : ''} uploaded`, 'success'); onDone(); }
  };

  return (
    <div className="glass col">
      <div className={'drop' + (over ? ' over' : '')} onClick={() => !busy && input.current.click()}
        onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)}
        onDrop={(e) => { e.preventDefault(); setOver(false); if (!busy) upload([...e.dataTransfer.files]); }}>
        <div style={{ fontSize: '1.6rem' }}>⬆</div>
        <strong>Drop files here or click to browse</strong>
        <div className="muted small">PDF, PNG, JPG, WEBP, TXT, DOCX · max 15 MB each</div>
        <input ref={input} type="file" multiple hidden accept=".pdf,.png,.jpg,.jpeg,.webp,.txt,.docx" onChange={(e) => upload([...e.target.files])} />
      </div>
      {busy && <div className="col" style={{ gap: 6 }}><div className="progress"><div style={{ width: progress + '%' }} /></div><span className="muted small">{status}</span></div>}
      <div className="grid g-stats" style={{ gap: 12 }}>
        <Field label="Folder"><FolderSelect folders={lookups.folders} value={f.folderId} onChange={(v) => setF({ ...f, folderId: v })} rootLabel="Unfiled" /></Field>
        <Field label="Category"><select value={f.categoryId} onChange={(e) => setF({ ...f, categoryId: e.target.value })}><option value="">None</option>{lookups.categories.map((c) => <option key={c._id} value={c._id}>{c.name}</option>)}</select></Field>
        <Field label="Tags (comma separated)"><input value={f.tags} onChange={(e) => setF({ ...f, tags: e.target.value })} placeholder="invoice, 2026" /></Field>
        <Field label="Expiry date"><input type="date" value={f.expiryDate} onChange={(e) => setF({ ...f, expiryDate: e.target.value })} /></Field>
      </div>
      <label style={{ textTransform: 'none', letterSpacing: 0, fontSize: '.9rem' }}><input type="checkbox" checked={f.runOcr} onChange={(e) => setF({ ...f, runOcr: e.target.checked })} /> Extract text automatically (OCR for images, PDF.js for PDFs)</label>
    </div>
  );
}

/* ---------- PDF viewer (PDF.js) ---------- */
function PdfViewer({ buffer }) {
  const canvas = useRef();
  const [pdf, setPdf] = useState(null);
  const [page, setPage] = useState(1);
  const [scale, setScale] = useState(1.3);
  const [err, setErr] = useState('');
  useEffect(() => {
    let alive = true;
    pdfjsLib.getDocument({ data: new Uint8Array(buffer.slice(0)) }).promise.then((p) => { if (alive) setPdf(p); }).catch(() => setErr('Could not render this PDF'));
    return () => { alive = false; };
  }, [buffer]);
  useEffect(() => {
    if (!pdf) return undefined;
    let task; let alive = true;
    pdf.getPage(page).then((p) => {
      if (!alive) return;
      const vp = p.getViewport({ scale });
      const c = canvas.current; c.width = vp.width; c.height = vp.height;
      task = p.render({ canvasContext: c.getContext('2d'), viewport: vp });
      return task.promise;
    }).catch(() => {});
    return () => { alive = false; if (task) task.cancel(); };
  }, [pdf, page, scale]);
  if (err) return <span className="muted">{err}</span>;
  return (
    <div className="col" style={{ alignItems: 'center', width: '100%' }}>
      <div className="row">
        <button className="btn sm" disabled={page <= 1} onClick={() => setPage(page - 1)}>◀</button>
        <span className="mono small">{pdf ? `${page} / ${pdf.numPages}` : '…'}</span>
        <button className="btn sm" disabled={!pdf || page >= pdf.numPages} onClick={() => setPage(page + 1)}>▶</button>
        <button className="btn sm" onClick={() => setScale((s) => Math.max(0.6, s - 0.2))}>−</button>
        <button className="btn sm" onClick={() => setScale((s) => Math.min(3, s + 0.2))}>+</button>
      </div>
      <canvas ref={canvas} />
    </div>
  );
}

// Fetches the file through the authenticated API (no public URL) and previews it.
function PreviewPane({ doc, onBuffer }) {
  const [state, setState] = useState({ loading: true });
  useEffect(() => {
    let url; let alive = true;
    setState({ loading: true });
    fetchBlob(doc._id).then(async (blob) => {
      if (!alive) return;
      if (doc.fileType === 'application/pdf') { const buf = await blob.arrayBuffer(); if (onBuffer) onBuffer(buf); setState({ pdf: buf }); }
      else if (doc.fileType.startsWith('image/')) { url = URL.createObjectURL(blob); setState({ img: url }); }
      else if (doc.fileType === 'text/plain') setState({ text: await blob.text() });
      else setState({ none: true });
    }).catch((e) => alive && setState({ error: errMsg(e) }));
    return () => { alive = false; if (url) URL.revokeObjectURL(url); };
  }, [doc._id]);
  return (
    <div className="preview">
      {state.loading && <span className="spin"></span>}
      {state.error && <span className="muted">{state.error}</span>}
      {state.pdf && <PdfViewer buffer={state.pdf} />}
      {state.img && <img src={state.img} alt={doc.originalName} />}
      {state.text !== undefined && <pre className="mono">{state.text}</pre>}
      {state.none && <span className="muted">No inline preview for this file type. Use Download.</span>}
    </div>
  );
}

/* ---------- Documents list ---------- */
function DocumentsPage() {
  const [params, setParams] = useSearchParams();
  const lookups = useLookups();
  const [data, setData] = useState(null);
  const [showUpload, setShowUpload] = useState(false);
  const p = Object.fromEntries(params.entries());
  const set = (k, v) => { const n = new URLSearchParams(params); if (v) n.set(k, v); else n.delete(k); if (k !== 'page') n.delete('page'); setParams(n); };
  const load = useCallback(() => {
    const q = { ...p, limit: 12 };
    if (q.folder) { q.folderId = q.folder; delete q.folder; }
    if (q.category) { q.categoryId = q.category; delete q.category; }
    return api.get('/documents', { params: q }).then((r) => setData(r.data)).catch(() => setData({ documents: [], total: 0, pages: 1, page: 1 }));
  }, [params.toString()]);
  useEffect(() => { load(); }, [load]);
  // refresh while OCR is running
  useEffect(() => {
    if (!data || !data.documents.some((d) => ['pending', 'processing'].includes(d.ocrStatus))) return undefined;
    const t = setTimeout(load, 3000); return () => clearTimeout(t);
  }, [data]);
  const changed = () => { load(); lookups.reload(); };
  const folderName = p.folder === 'root' ? 'Unfiled' : (lookups.folders.find((f) => f._id === p.folder) || {}).name;

  return (
    <>
      <div className="page-title"><h1>{folderName ? '📁 ' + folderName : 'Documents'}</h1><span className="muted">{data ? data.total : '…'} files</span>
        <button className="btn primary right" onClick={() => setShowUpload(!showUpload)}>{showUpload ? 'Close' : '＋ Upload'}</button></div>
      {showUpload && <div style={{ marginBottom: 18 }}><UploadPanel lookups={lookups} defaultFolder={p.folder && p.folder !== 'root' ? p.folder : ''} onDone={changed} /></div>}
      <div className="glass row" style={{ marginBottom: 18, padding: 14 }}>
        <div style={{ width: 170 }}><select value={p.folder || ''} onChange={(e) => set('folder', e.target.value)}><option value="">All folders</option><option value="root">Unfiled</option>{folderOptions(lookups.folders).map((f) => <option key={f._id} value={f._id}>{'\u00a0\u00a0'.repeat(f.depth)}{f.name}</option>)}</select></div>
        <div style={{ width: 160 }}><select value={p.category || ''} onChange={(e) => set('category', e.target.value)}><option value="">All categories</option>{lookups.categories.map((c) => <option key={c._id} value={c._id}>{c.name}</option>)}</select></div>
        <div style={{ width: 150 }}><select value={p.tag || ''} onChange={(e) => set('tag', e.target.value)}><option value="">All tags</option>{lookups.tags.map((t) => <option key={t._id} value={t._id}>#{t.name}</option>)}</select></div>
        <div style={{ width: 130 }}><select value={p.type || ''} onChange={(e) => set('type', e.target.value)}><option value="">All types</option><option value="pdf">PDF</option><option value="image">Images</option><option value="text">Text</option></select></div>
        <div style={{ width: 140 }}><select value={p.sort || ''} onChange={(e) => set('sort', e.target.value)}><option value="">Newest</option><option value="oldest">Oldest</option><option value="name">Name</option><option value="size">Size</option><option value="expiry">Expiry</option></select></div>
        <label style={{ margin: 0, textTransform: 'none', letterSpacing: 0, fontSize: '.9rem' }}><input type="checkbox" checked={p.favourite === 'true'} onChange={(e) => set('favourite', e.target.checked ? 'true' : '')} /> ★ Favourites</label>
        <label style={{ margin: 0, textTransform: 'none', letterSpacing: 0, fontSize: '.9rem' }}><input type="checkbox" checked={p.expiring === 'true'} onChange={(e) => set('expiring', e.target.checked ? 'true' : '')} /> ⏳ Expiring</label>
        {params.toString() && <button className="btn sm" onClick={() => setParams({})}>Clear</button>}
      </div>
      {!data ? <Spinner /> : data.documents.length === 0 ? <Empty>No documents match. Upload your first file with the button above.</Empty> : (
        <div className="grid g-docs">{data.documents.map((d) => <DocCard key={d._id} doc={d} onChanged={changed} />)}</div>
      )}
      {data && data.pages > 1 && (
        <div className="pager">
          <button className="btn sm" disabled={data.page <= 1} onClick={() => set('page', String(data.page - 1))}>◀ Prev</button>
          <span className="mono small">{data.page} / {data.pages}</span>
          <button className="btn sm" disabled={data.page >= data.pages} onClick={() => set('page', String(data.page + 1))}>Next ▶</button>
        </div>
      )}
    </>
  );
}

/* ---------- Document detail ---------- */
function DocumentDetailPage() {
  const { id } = useParams();
  const nav = useNavigate();
  const notify = useToast();
  const lookups = useLookups();
  const [doc, setDoc] = useState(null);
  const [form, setForm] = useState({});
  const [ocr, setOcr] = useState(null);
  const [text, setText] = useState('');
  const [activity, setActivity] = useState([]);
  const [reminders, setReminders] = useState([]);
  const [rem, setRem] = useState({ title: '', remindAt: '' });
  const [pdfBuf, setPdfBuf] = useState(null);
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState('');

  const loadDoc = useCallback(async () => {
    const { data } = await api.get(`/documents/${id}`);
    setDoc(data.document);
    setForm({ originalName: data.document.originalName, folderId: data.document.folderId || '', categoryId: data.document.categoryId || '', tags: data.document.tags.map((t) => t.name).join(', '), expiryDate: toInputDate(data.document.expiryDate) });
  }, [id]);
  const loadOcr = useCallback(async () => { const { data } = await api.get(`/ocr/${id}`); setOcr(data); setText(data.text); return data; }, [id]);
  const loadSide = useCallback(async () => {
    const [a, r] = await Promise.all([api.get(`/documents/${id}/activity`), api.get('/reminders', { params: { documentId: id } })]);
    setActivity(a.data.activity); setReminders(r.data.reminders);
  }, [id]);
  useEffect(() => { Promise.all([loadDoc(), loadOcr(), loadSide()]).catch((e) => { notify(errMsg(e), 'error'); nav('/documents'); }); }, [id]);
  useEffect(() => { // poll while OCR is running
    if (!ocr || !['pending', 'processing'].includes(ocr.status)) return undefined;
    const t = setInterval(async () => { const d = await loadOcr().catch(() => null); if (d && !['pending', 'processing'].includes(d.status)) { loadSide(); loadDoc(); } }, 2500);
    return () => clearInterval(t);
  }, [ocr && ocr.status]);

  const save = async () => {
    setBusy('save');
    try {
      const { data } = await api.patch(`/documents/${id}`, { originalName: form.originalName, folderId: form.folderId || null, categoryId: form.categoryId || null, tags: form.tags, expiryDate: form.expiryDate || null });
      setDoc(data.document); notify('Saved', 'success'); loadSide(); lookups.reload();
    } catch (e) { notify(errMsg(e), 'error'); } finally { setBusy(''); }
  };
  const runOcr = async () => {
    setBusy('ocr');
    try {
      if (doc.fileType === 'application/pdf') {
        const buf = pdfBuf || await (await fetchBlob(id)).arrayBuffer();
        const t = await extractPdfText(buf);
        const { data } = await api.put(`/ocr/${id}/text`, { text: t, engine: 'pdf.js' });
        notify(data.message, data.status === 'completed' ? 'success' : 'error'); await loadOcr(); loadDoc(); loadSide();
      } else { await api.post(`/ocr/${id}/run`); notify('OCR started', 'success'); await loadOcr(); }
    } catch (e) { notify(errMsg(e), 'error'); } finally { setBusy(''); }
  };
  const saveText = async () => {
    try { await api.put(`/ocr/${id}/text`, { text, engine: 'manual' }); notify('Text saved', 'success'); loadOcr(); loadDoc(); } catch (e) { notify(errMsg(e), 'error'); }
  };
  const addReminder = async (e) => {
    e.preventDefault();
    try { await api.post('/reminders', { title: rem.title, remindAt: new Date(rem.remindAt).toISOString(), documentId: id }); setRem({ title: '', remindAt: '' }); notify('Reminder set', 'success'); loadSide(); } catch (er) { notify(errMsg(er), 'error'); }
  };
  const delRem = async (rid) => { await api.delete(`/reminders/${rid}`).catch(() => {}); loadSide(); };
  const del = async () => { try { await api.delete(`/documents/${id}`); notify('Document deleted', 'success'); nav('/documents'); } catch (e) { notify(errMsg(e), 'error'); } };
  const fav = async () => { const { data } = await api.patch(`/documents/${id}/favourite`); setDoc({ ...doc, isFavourite: data.isFavourite }); loadSide(); };

  if (!doc) return <Spinner />;
  return (
    <>
      <div className="page-title">
        <Link to="/documents" className="btn sm">← Back</Link><h1 style={{ wordBreak: 'break-all' }}>{doc.originalName}</h1>
        <button className={'fav' + (doc.isFavourite ? '' : ' off')} onClick={fav}>{doc.isFavourite ? '★' : '☆'}</button>
        <div className="row right"><button className="btn" onClick={() => saveDownload(doc).catch((e) => notify(errMsg(e), 'error'))}>⬇ Download</button><button className="btn danger" onClick={() => setConfirm(true)}>Delete</button></div>
      </div>
      <div className="grid split">
        <div className="col">
          <div className="glass"><PreviewPane doc={doc} onBuffer={setPdfBuf} /></div>
          <div className="glass col">
            <div className="row"><h3>Extracted text</h3>{ocr && <OcrChip s={ocr.status} />}{ocr && ocr.engine && <span className="chip">{ocr.engine}{ocr.confidence != null ? ` · ${Math.round(ocr.confidence)}%` : ''} · {ocr.wordCount} words</span>}
              <button className="btn sm right" disabled={busy === 'ocr' || (ocr && ['pending', 'processing'].includes(ocr.status))} onClick={runOcr}>{busy === 'ocr' ? 'Working…' : doc.fileType === 'application/pdf' ? 'Extract PDF text' : 'Run OCR'}</button></div>
            {ocr && ['pending', 'processing'].includes(ocr.status) && <div className="row muted"><span className="spin"></span> Recognising text… this can take a few seconds.</div>}
            <textarea className="mono" value={text} onChange={(e) => setText(e.target.value)} placeholder="No text extracted yet. You can also type or paste text here." />
            <div className="row"><button className="btn sm primary" onClick={saveText}>Save text</button><span className="muted small">Saved text is searchable across all your documents.</span></div>
          </div>
        </div>
        <div className="col">
          <div className="glass col">
            <h3>Details</h3>
            <Field label="Name"><input value={form.originalName} onChange={(e) => setForm({ ...form, originalName: e.target.value })} /></Field>
            <Field label="Folder"><FolderSelect folders={lookups.folders} value={form.folderId} onChange={(v) => setForm({ ...form, folderId: v })} rootLabel="Unfiled" /></Field>
            <Field label="Category"><select value={form.categoryId} onChange={(e) => setForm({ ...form, categoryId: e.target.value })}><option value="">None</option>{lookups.categories.map((c) => <option key={c._id} value={c._id}>{c.name}</option>)}</select></Field>
            <Field label="Tags"><input value={form.tags} onChange={(e) => setForm({ ...form, tags: e.target.value })} placeholder="comma, separated" /></Field>
            <Field label="Expiry date"><input type="date" value={form.expiryDate} onChange={(e) => setForm({ ...form, expiryDate: e.target.value })} /></Field>
            <button className="btn primary" disabled={busy === 'save'} onClick={save}>Save changes</button>
            <div className="muted small mono">{doc.fileType} · {fmtSize(doc.fileSize)} · added {fmtDate(doc.createdAt)}</div>
          </div>
          <div className="glass col">
            <h3>Reminders</h3>
            <form className="col" onSubmit={addReminder}>
              <input required placeholder="e.g. Renew passport" value={rem.title} onChange={(e) => setRem({ ...rem, title: e.target.value })} />
              <input required type="datetime-local" value={rem.remindAt} onChange={(e) => setRem({ ...rem, remindAt: e.target.value })} />
              <button className="btn sm">＋ Add reminder</button>
            </form>
            {reminders.map((r) => <div key={r._id} className="row small"><span className={'chip ' + (r.notified ? 'ok' : 'warn')}>{r.notified ? 'sent' : 'pending'}</span><span className="grow">{r.title}<br /><span className="muted">{fmtDateTime(r.remindAt)}</span></span><button className="btn sm icon danger" onClick={() => delRem(r._id)}>✕</button></div>)}
          </div>
          <div className="glass col">
            <h3>Activity</h3>
            {activity.length === 0 ? <span className="muted small">No activity yet.</span> : activity.slice(0, 12).map((a) => <div key={a._id} className="row small"><span className="chip cy">{a.action.replace('_', ' ')}</span><span className="muted right">{fmtDateTime(a.createdAt)}</span></div>)}
          </div>
        </div>
      </div>
      {confirm && <Confirm title="Delete document?" text="This permanently removes the file and everything attached to it." onYes={del} onClose={() => setConfirm(false)} />}
    </>
  );
}
