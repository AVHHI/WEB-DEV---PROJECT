const { useState, useEffect, useRef, useCallback, useContext, createContext } = React;
const { HashRouter, Routes, Route, Link, NavLink, Navigate, Outlet, useNavigate, useParams, useSearchParams } = ReactRouterDOM;

/* ---------- Toasts ---------- */
const ToastCtx = createContext(() => {});
const useToast = () => useContext(ToastCtx);
function ToastProvider({ children }) {
  const [items, setItems] = useState([]);
  const notify = useCallback((message, type = 'info') => {
    const id = Math.random();
    setItems((s) => [...s, { id, message, type }]);
    setTimeout(() => setItems((s) => s.filter((x) => x.id !== id)), 4200);
  }, []);
  return (
    <ToastCtx.Provider value={notify}>
      {children}
      <div className="toasts">{items.map((t) => <div key={t.id} className={'toast ' + t.type}>{t.message}</div>)}</div>
    </ToastCtx.Provider>
  );
}

/* ---------- Auth ---------- */
const AuthCtx = createContext(null);
const useAuth = () => useContext(AuthCtx);
function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(!!localStorage.getItem(TOKEN_KEY));
  useEffect(() => {
    if (!localStorage.getItem(TOKEN_KEY)) return;
    api.get('/auth/me').then((r) => setUser(r.data.user)).catch(() => localStorage.removeItem(TOKEN_KEY)).finally(() => setLoading(false));
  }, []);
  const authenticate = (data) => { localStorage.setItem(TOKEN_KEY, data.token); setUser(data.user); };
  const logout = () => { localStorage.removeItem(TOKEN_KEY); setUser(null); };
  return <AuthCtx.Provider value={{ user, setUser, loading, authenticate, logout }}>{children}</AuthCtx.Provider>;
}

/* ---------- Small components ---------- */
const Spinner = () => <div className="empty"><span className="spin"></span></div>;
const Empty = ({ children }) => <div className="empty">{children}</div>;
function Modal({ title, children, onClose }) {
  return (
    <div className="modal-bg" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="glass modal col"><div className="row"><h2>{title}</h2><button className="btn sm icon right" onClick={onClose}>✕</button></div>{children}</div>
    </div>
  );
}
function Confirm({ title, text, onYes, onClose }) {
  return (
    <Modal title={title} onClose={onClose}>
      <p className="muted" style={{ margin: 0 }}>{text}</p>
      <div className="row"><button className="btn danger" onClick={() => { onYes(); onClose(); }}>Yes, delete</button><button className="btn" onClick={onClose}>Cancel</button></div>
    </Modal>
  );
}
function Field({ label, children }) { return <div><label>{label}</label>{children}</div>; }
const OcrChip = ({ s }) => {
  const m = { completed: ['ok', 'Text ready'], processing: ['cy', 'Reading…'], pending: ['warn', 'Queued'], failed: ['bad', 'No text'], skipped: ['', 'Not extracted'] }[s] || ['', s];
  return <span className={'chip ' + m[0]}>{m[1]}</span>;
};
const FileIcon = ({ type }) => { const k = kindOf(type); return <div className={'ficon ' + k}>{{ pdf: 'PDF', img: 'IMG', txt: 'TXT', doc: 'DOC' }[k]}</div>; };

// Loads a list (folders / categories / tags) once for filters and selects.
function useLookups() {
  const [data, setData] = useState({ folders: [], categories: [], tags: [] });
  const reload = useCallback(() =>
    Promise.all([api.get('/folders'), api.get('/categories'), api.get('/tags')]).then(([f, c, t]) =>
      setData({ folders: f.data.folders, categories: c.data.categories, tags: t.data.tags, unfiled: f.data.unfiledCount })), []);
  useEffect(() => { reload().catch(() => {}); }, [reload]);
  return { ...data, reload };
}
// Indent folders by depth for <select> lists
function folderOptions(folders) {
  const byParent = {};
  folders.forEach((f) => { (byParent[f.parentId || 'root'] = byParent[f.parentId || 'root'] || []).push(f); });
  const out = [];
  const walk = (pid, depth) => (byParent[pid] || []).forEach((f) => { out.push({ ...f, depth }); walk(f._id, depth + 1); });
  walk('root', 0);
  return out;
}
const FolderSelect = ({ folders, value, onChange, allowRoot = true, rootLabel = 'No folder', exclude }) => (
  <select value={value || ''} onChange={(e) => onChange(e.target.value)}>
    {allowRoot && <option value="">{rootLabel}</option>}
    {folderOptions(folders).filter((f) => f._id !== exclude).map((f) => <option key={f._id} value={f._id}>{'\u00a0\u00a0'.repeat(f.depth)}{f.depth ? '↳ ' : ''}{f.name}</option>)}
  </select>
);
