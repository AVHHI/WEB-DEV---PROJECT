/* ---------- Auth ---------- */
function AuthPage({ mode }) {
  const { authenticate, user } = useAuth();
  const nav = useNavigate();
  const notify = useToast();
  const [f, setF] = useState({ name: '', email: '', password: '' });
  const [busy, setBusy] = useState(false);
  const reg = mode === 'register';
  useEffect(() => { if (user) nav('/'); }, [user]);
  const submit = async (e) => {
    e.preventDefault(); setBusy(true);
    try { const { data } = await api.post(reg ? '/auth/register' : '/auth/login', f); authenticate(data); nav('/'); }
    catch (er) { notify(errMsg(er), 'error'); } finally { setBusy(false); }
  };
  return (
    <div className="auth"><form className="glass col" onSubmit={submit}>
      <div className="brand" style={{ padding: 0 }}><i>▣</i>DocVault</div>
      <div><h1>{reg ? 'Create your vault' : 'Welcome back'}</h1><span className="muted">{reg ? 'Store, search and organise every document.' : 'Sign in to access your documents.'}</span></div>
      {reg && <Field label="Name"><input required minLength={2} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} autoComplete="name" /></Field>}
      <Field label="Email"><input required type="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} autoComplete="email" /></Field>
      <Field label="Password"><input required type="password" minLength={reg ? 8 : 1} value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} autoComplete={reg ? 'new-password' : 'current-password'} /></Field>
      {reg && <span className="muted small">At least 8 characters with a letter and a number.</span>}
      <button className="btn primary" disabled={busy}>{busy ? 'Please wait…' : reg ? 'Create account' : 'Sign in'}</button>
      <span className="muted small">{reg ? 'Already registered? ' : 'New here? '}<Link to={reg ? '/login' : '/register'}>{reg ? 'Sign in' : 'Create an account'}</Link></span>
    </form></div>
  );
}

/* ---------- Dashboard ---------- */
const typeLabel = (t) => ({ 'application/pdf': 'PDF', 'image/png': 'PNG', 'image/jpeg': 'JPEG', 'image/webp': 'WEBP', 'text/plain': 'TXT' }[t] || 'DOCX');
function DashboardPage() {
  const { user } = useAuth();
  const [s, setS] = useState(null);
  useEffect(() => { api.get('/dashboard/stats').then((r) => setS(r.data)); }, []);
  if (!s) return <Spinner />;
  const t = s.totals;
  const maxT = Math.max(1, ...s.byType.map((x) => x.count));
  const maxC = Math.max(1, ...s.byCategory.map((x) => x.count));
  const maxM = Math.max(1, ...s.byMonth.map((x) => x.count));
  return (
    <>
      <div className="page-title"><h1>Hello, {user.name.split(' ')[0]}</h1><span className="muted">Here is the state of your vault</span></div>
      <div className="grid g-stats">
        {[['Documents', t.documents], ['Storage used', fmtSize(t.storageBytes)], ['Favourites', t.favourites], ['Expiring in 30d', t.expiringSoon], ['Pending reminders', t.upcomingReminders], ['Unread alerts', t.unreadNotifications]].map(([l, v]) => (
          <div key={l} className="glass stat"><div className="l">{l}</div><div className="v">{v}</div></div>))}
      </div>
      <div className="grid g-2" style={{ marginTop: 16 }}>
        <div className="glass"><h3>By file type</h3>{s.byType.length === 0 && <Empty>Nothing yet</Empty>}{s.byType.map((x) => <div className="bar" key={x._id}><span>{typeLabel(x._id)}</span><div className="t"><div style={{ width: (x.count / maxT) * 100 + '%' }} /></div><span className="mono">{x.count}</span></div>)}</div>
        <div className="glass"><h3>By category</h3>{s.byCategory.length === 0 && <Empty>Nothing yet</Empty>}{s.byCategory.map((x, i) => <div className="bar" key={i}><span style={{ color: x.color }}>● {x.name}</span><div className="t"><div style={{ width: (x.count / maxC) * 100 + '%', background: x.color }} /></div><span className="mono">{x.count}</span></div>)}</div>
        <div className="glass"><h3>Uploads, last 6 months</h3><div className="months">{s.byMonth.map((m, i) => <div key={i}><span className="mono">{m.count}</span><i style={{ height: (m.count / maxM) * 100 + '%' }} />{m.label}</div>)}</div></div>
        <div className="glass"><h3>Expiring soon</h3>{s.expiringDocs.length === 0 ? <Empty>Nothing expiring in the next 30 days</Empty> : s.expiringDocs.map((d) => <div className="list-item" key={d._id}><Link className="grow doc-name" to={`/documents/${d._id}`}>{d.originalName}</Link><span className={'chip ' + (new Date(d.expiryDate) < new Date() ? 'bad' : 'warn')}>{fmtDate(d.expiryDate)}</span></div>)}</div>
      </div>
      <div className="page-title" style={{ marginTop: 28 }}><h2>Recent uploads</h2><Link to="/documents" className="right">View all →</Link></div>
      {s.recent.length === 0 ? <Empty>Your vault is empty. <Link to="/documents">Upload a document</Link></Empty> : <div className="grid g-docs">{s.recent.map((d) => <DocCard key={d._id} doc={d} onChanged={() => api.get('/dashboard/stats').then((r) => setS(r.data))} />)}</div>}
    </>
  );
}

/* ---------- Folders ---------- */
function FoldersPage() {
  const notify = useToast();
  const nav = useNavigate();
  const { folders, unfiled, reload } = useLookups();
  const [f, setF] = useState({ name: '', parentId: '' });
  const [edit, setEdit] = useState(null);
  const [del, setDel] = useState(null);
  const create = async (e) => { e.preventDefault(); try { await api.post('/folders', { name: f.name, parentId: f.parentId || null }); setF({ name: '', parentId: '' }); reload(); notify('Folder created', 'success'); } catch (er) { notify(errMsg(er), 'error'); } };
  const rename = async () => { try { await api.put(`/folders/${edit._id}`, { name: edit.name, parentId: edit.parentId || null }); setEdit(null); reload(); } catch (er) { notify(errMsg(er), 'error'); } };
  const remove = async (id) => { try { const r = await api.delete(`/folders/${id}`); notify(r.data.message, 'success'); reload(); } catch (er) { notify(errMsg(er), 'error'); } };
  return (
    <>
      <div className="page-title"><h1>Folders</h1></div>
      <form className="glass row" onSubmit={create} style={{ marginBottom: 18 }}>
        <div className="grow"><input required placeholder="New folder name" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} maxLength={80} /></div>
        <div style={{ width: 240 }}><FolderSelect folders={folders} value={f.parentId} onChange={(v) => setF({ ...f, parentId: v })} rootLabel="Top level" /></div>
        <button className="btn primary">＋ Create</button>
      </form>
      <div className="glass">
        <div className="list-item"><span>📂</span><a className="grow" style={{ cursor: 'pointer' }} onClick={() => nav('/documents?folder=root')}>Unfiled documents</a><span className="chip">{unfiled || 0}</span></div>
        {folders.length === 0 && <Empty>No folders yet</Empty>}
        {folderOptions(folders).map((x) => (
          <div className="list-item" key={x._id} style={{ paddingLeft: 6 + x.depth * 28 }}>
            <span>{x.depth ? '↳' : ''}📁</span>
            <a className="grow" style={{ cursor: 'pointer' }} onClick={() => nav('/documents?folder=' + x._id)}>{x.name}</a>
            <span className="chip">{x.documentCount} docs</span>
            <button className="btn sm" onClick={() => setEdit({ _id: x._id, name: x.name, parentId: x.parentId || '' })}>Edit</button>
            <button className="btn sm danger" onClick={() => setDel(x)}>Delete</button>
          </div>))}
      </div>
      {edit && <Modal title="Edit folder" onClose={() => setEdit(null)}>
        <Field label="Name"><input value={edit.name} onChange={(e) => setEdit({ ...edit, name: e.target.value })} /></Field>
        <Field label="Parent"><FolderSelect folders={folders} exclude={edit._id} value={edit.parentId} onChange={(v) => setEdit({ ...edit, parentId: v })} rootLabel="Top level" /></Field>
        <button className="btn primary" onClick={rename}>Save</button></Modal>}
      {del && <Confirm title="Delete folder?" text={`"${del.name}" will be removed. Its documents are kept and moved to Unfiled.`} onYes={() => remove(del._id)} onClose={() => setDel(null)} />}
    </>
  );
}

/* ---------- Categories & Tags ---------- */
function OrganizePage() {
  const notify = useToast();
  const nav = useNavigate();
  const { categories, tags, reload } = useLookups();
  const [c, setC] = useState({ name: '', color: '#22d3ee' });
  const [t, setT] = useState('');
  const [editC, setEditC] = useState(null);
  const [editT, setEditT] = useState(null);
  const run = async (fn, ok) => { try { await fn(); if (ok) notify(ok, 'success'); reload(); } catch (e) { notify(errMsg(e), 'error'); } };
  return (
    <>
      <div className="page-title"><h1>Categories &amp; Tags</h1></div>
      <div className="grid g-2">
        <div className="glass col"><h3>Categories</h3>
          <form className="row" onSubmit={(e) => { e.preventDefault(); run(async () => { await api.post('/categories', c); setC({ ...c, name: '' }); }, 'Category added'); }}>
            <div className="grow"><input required placeholder="Category name" value={c.name} maxLength={60} onChange={(e) => setC({ ...c, name: e.target.value })} /></div>
            <input type="color" value={c.color} onChange={(e) => setC({ ...c, color: e.target.value })} /><button className="btn primary">Add</button></form>
          {categories.length === 0 && <Empty>No categories yet</Empty>}
          {categories.map((x) => <div className="list-item" key={x._id}>
            {editC && editC._id === x._id ? <>
              <input value={editC.name} onChange={(e) => setEditC({ ...editC, name: e.target.value })} /><input type="color" value={editC.color} onChange={(e) => setEditC({ ...editC, color: e.target.value })} />
              <button className="btn sm primary" onClick={() => run(async () => { await api.put(`/categories/${x._id}`, editC); setEditC(null); })}>Save</button></> : <>
              <span style={{ color: x.color }}>●</span><a className="grow" style={{ cursor: 'pointer' }} onClick={() => nav('/documents?category=' + x._id)}>{x.name}</a><span className="chip">{x.documentCount}</span>
              <button className="btn sm" onClick={() => setEditC({ _id: x._id, name: x.name, color: x.color })}>Edit</button>
              <button className="btn sm danger" onClick={() => run(() => api.delete(`/categories/${x._id}`), 'Category deleted')}>✕</button></>}
          </div>)}
        </div>
        <div className="glass col"><h3>Tags</h3>
          <form className="row" onSubmit={(e) => { e.preventDefault(); run(async () => { await api.post('/tags', { name: t }); setT(''); }, 'Tag added'); }}>
            <div className="grow"><input required placeholder="New tag" value={t} maxLength={40} onChange={(e) => setT(e.target.value)} /></div><button className="btn primary">Add</button></form>
          {tags.length === 0 && <Empty>No tags yet</Empty>}
          {tags.map((x) => <div className="list-item" key={x._id}>
            {editT && editT._id === x._id ? <>
              <input value={editT.name} onChange={(e) => setEditT({ ...editT, name: e.target.value })} />
              <button className="btn sm primary" onClick={() => run(async () => { await api.put(`/tags/${x._id}`, { name: editT.name }); setEditT(null); })}>Save</button></> : <>
              <span className="chip cy">#</span><a className="grow" style={{ cursor: 'pointer' }} onClick={() => nav('/documents?tag=' + x._id)}>{x.name}</a><span className="chip">{x.documentCount}</span>
              <button className="btn sm" onClick={() => setEditT({ _id: x._id, name: x.name })}>Edit</button>
              <button className="btn sm danger" onClick={() => run(() => api.delete(`/tags/${x._id}`), 'Tag deleted')}>✕</button></>}
          </div>)}
        </div>
      </div>
    </>
  );
}

/* ---------- Reminders ---------- */
function RemindersPage() {
  const notify = useToast();
  const [list, setList] = useState(null);
  const [docs, setDocs] = useState([]);
  const [f, setF] = useState({ title: '', note: '', remindAt: '', documentId: '' });
  const load = () => api.get('/reminders').then((r) => setList(r.data.reminders));
  useEffect(() => { load(); api.get('/documents', { params: { limit: 60, sort: 'name' } }).then((r) => setDocs(r.data.documents)); }, []);
  const add = async (e) => {
    e.preventDefault();
    try { await api.post('/reminders', { ...f, remindAt: new Date(f.remindAt).toISOString(), documentId: f.documentId || null }); setF({ title: '', note: '', remindAt: '', documentId: '' }); notify('Reminder created', 'success'); load(); } catch (er) { notify(errMsg(er), 'error'); }
  };
  return (
    <>
      <div className="page-title"><h1>Reminders</h1></div>
      <form className="glass grid g-stats" onSubmit={add} style={{ marginBottom: 18, alignItems: 'end' }}>
        <Field label="Title"><input required maxLength={120} value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} /></Field>
        <Field label="When"><input required type="datetime-local" value={f.remindAt} onChange={(e) => setF({ ...f, remindAt: e.target.value })} /></Field>
        <Field label="Document (optional)"><select value={f.documentId} onChange={(e) => setF({ ...f, documentId: e.target.value })}><option value="">None</option>{docs.map((d) => <option key={d._id} value={d._id}>{d.originalName}</option>)}</select></Field>
        <Field label="Note"><input maxLength={500} value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} /></Field>
        <button className="btn primary">＋ Add reminder</button>
      </form>
      <div className="glass">
        {!list ? <Spinner /> : list.length === 0 ? <Empty>No reminders yet</Empty> : list.map((r) => (
          <div className="list-item" key={r._id}>
            <span className={'chip ' + (r.notified ? 'ok' : 'warn')}>{r.notified ? 'sent' : 'upcoming'}</span>
            <div className="grow"><strong>{r.title}</strong><div className="muted small">{fmtDateTime(r.remindAt)}{r.documentId && <> · <Link to={`/documents/${r.documentId._id}`}>{r.documentId.originalName}</Link></>}{r.note && ' · ' + r.note}</div></div>
            <button className="btn sm danger" onClick={() => api.delete(`/reminders/${r._id}`).then(load)}>Delete</button>
          </div>))}
      </div>
    </>
  );
}

/* ---------- Notifications ---------- */
function NotificationsPage() {
  const nav = useNavigate();
  const [d, setD] = useState(null);
  const load = () => api.get('/notifications').then((r) => { setD(r.data); window.dispatchEvent(new Event('dv-notes')); });
  useEffect(() => { load(); }, []);
  const open = async (n) => { if (!n.read) await api.patch(`/notifications/${n._id}/read`); if (n.documentId) nav(`/documents/${n.documentId}`); else load(); };
  const icon = { reminder: '⏰', expiry: '⏳', ocr: '🔎', system: '✦' };
  return (
    <>
      <div className="page-title"><h1>Notifications</h1>
        <div className="row right"><button className="btn sm" onClick={() => api.patch('/notifications/read-all').then(load)}>Mark all read</button><button className="btn sm danger" onClick={() => api.delete('/notifications').then(load)}>Clear all</button></div></div>
      <div className="glass">
        {!d ? <Spinner /> : d.notifications.length === 0 ? <Empty>You're all caught up</Empty> : d.notifications.map((n) => (
          <div key={n._id} className={'list-item' + (n.read ? '' : ' unread')}>
            <span style={{ fontSize: '1.3rem' }}>{icon[n.type]}</span>
            <div className="grow" style={{ cursor: 'pointer' }} onClick={() => open(n)}><strong>{n.title}</strong><div className="muted small">{n.message}</div></div>
            <span className="muted small">{fmtDateTime(n.createdAt)}</span>
            <button className="btn sm icon" onClick={() => api.delete(`/notifications/${n._id}`).then(load)}>✕</button>
          </div>))}
      </div>
    </>
  );
}

/* ---------- Search ---------- */
function Highlight({ text, q }) {
  const i = text.toLowerCase().indexOf(q.toLowerCase());
  if (i < 0) return text;
  return <>{text.slice(0, i)}<mark>{text.slice(i, i + q.length)}</mark>{text.slice(i + q.length)}</>;
}
function SearchPage() {
  const [params] = useSearchParams();
  const q = params.get('q') || '';
  const [res, setRes] = useState(null);
  useEffect(() => { setRes(null); if (q.length >= 2) api.get('/search', { params: { q } }).then((r) => setRes(r.data)).catch(() => setRes({ results: [] })); else setRes({ results: [] }); }, [q]);
  return (
    <>
      <div className="page-title"><h1>Search</h1><span className="muted">“{q}”{res ? ` · ${res.results.length} result(s)` : ''}</span></div>
      {!res ? <Spinner /> : res.results.length === 0 ? <Empty>{q.length < 2 ? 'Type at least 2 characters.' : 'No documents matched. Search covers names, tags, categories and extracted text.'}</Empty> : (
        <div className="col">{res.results.map((d) => (
          <div className="glass hover" key={d._id}><div className="doc-top"><FileIcon type={d.fileType} /><div className="grow"><Link className="doc-name" to={`/documents/${d._id}`}>{d.originalName}</Link><span className="muted small">{fmtSize(d.fileSize)} · {fmtDate(d.createdAt)}{d.folder ? ' · 📁 ' + d.folder.name : ''}</span></div><OcrChip s={d.ocrStatus} /></div>
            {d.snippet && <div className="snip"><Highlight text={d.snippet} q={q} /></div>}
            {d.tags.length > 0 && <div className="tags" style={{ marginTop: 8 }}>{d.tags.map((t) => <span key={t._id} className="chip cy">#{t.name}</span>)}</div>}</div>))}</div>)}
    </>
  );
}

/* ---------- Profile ---------- */
function ProfilePage() {
  const { user, setUser, logout } = useAuth();
  const notify = useToast();
  const [f, setF] = useState({ name: user.name, currentPassword: '', newPassword: '' });
  const save = async (e) => {
    e.preventDefault();
    try { const { data } = await api.put('/users/me', { name: f.name, ...(f.newPassword ? { currentPassword: f.currentPassword, newPassword: f.newPassword } : {}) }); setUser(data.user); setF({ ...f, currentPassword: '', newPassword: '' }); notify('Profile updated', 'success'); } catch (er) { notify(errMsg(er), 'error'); }
  };
  return (
    <>
      <div className="page-title"><h1>Profile</h1></div>
      <form className="glass col" style={{ maxWidth: 520 }} onSubmit={save}>
        <Field label="Email"><input value={user.email} disabled /></Field>
        <Field label="Name"><input value={f.name} minLength={2} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
        <h3 style={{ marginTop: 10 }}>Change password</h3>
        <Field label="Current password"><input type="password" value={f.currentPassword} onChange={(e) => setF({ ...f, currentPassword: e.target.value })} autoComplete="current-password" /></Field>
        <Field label="New password"><input type="password" value={f.newPassword} onChange={(e) => setF({ ...f, newPassword: e.target.value })} autoComplete="new-password" /></Field>
        <div className="row"><button className="btn primary">Save</button><button type="button" className="btn danger right" onClick={logout}>Sign out</button></div>
      </form>
    </>
  );
}
