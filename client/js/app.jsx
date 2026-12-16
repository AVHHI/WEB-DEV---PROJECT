function Layout() {
  const { user, logout } = useAuth();
  const nav = useNavigate();
  const [q, setQ] = useState('');
  const [unread, setUnread] = useState(0);
  const refresh = useCallback(() => api.get('/notifications/unread-count').then((r) => setUnread(r.data.unreadCount)).catch(() => {}), []);
  useEffect(() => { refresh(); const t = setInterval(refresh, 30000); window.addEventListener('dv-notes', refresh); return () => { clearInterval(t); window.removeEventListener('dv-notes', refresh); }; }, []);
  const links = [['/', '◈', 'Dashboard'], ['/documents', '🗂', 'Documents'], ['/folders', '📁', 'Folders'], ['/organize', '🏷', 'Categories & Tags'], ['/reminders', '⏰', 'Reminders'], ['/notifications', '🔔', 'Notifications'], ['/profile', '👤', 'Profile']];
  return (
    <div className="shell">
      <aside className="sidebar">
        <div className="brand"><i>▣</i>DocVault</div>
        <nav className="nav col" style={{ gap: 4 }}>
          {links.map(([to, ic, label]) => <NavLink key={to} to={to} end={to === '/'}><span>{ic}</span>{label}{to === '/notifications' && unread > 0 && <span className="badge-dot">{unread}</span>}</NavLink>)}
        </nav>
        <div className="muted small right" style={{ marginTop: 'auto', padding: 10, wordBreak: 'break-all' }}>{user.email}<br /><a style={{ cursor: 'pointer' }} onClick={logout}>Sign out</a></div>
      </aside>
      <main className="main">
        <form className="topbar" onSubmit={(e) => { e.preventDefault(); if (q.trim()) nav('/search?q=' + encodeURIComponent(q.trim())); }}>
          <div className="searchbox"><span>⌕</span><input placeholder="Search names, tags and text inside documents…" value={q} onChange={(e) => setQ(e.target.value)} /></div>
        </form>
        <Outlet />
      </main>
    </div>
  );
}

function Protected() {
  const { user, loading } = useAuth();
  if (loading) return <div className="boot">Loading…</div>;
  return user ? <Layout /> : <Navigate to="/login" replace />;
}

function App() {
  return (
    <ToastProvider><AuthProvider><HashRouter>
      <Routes>
        <Route path="/login" element={<AuthPage mode="login" />} />
        <Route path="/register" element={<AuthPage mode="register" />} />
        <Route element={<Protected />}>
          <Route path="/" element={<DashboardPage />} />
          <Route path="/documents" element={<DocumentsPage />} />
          <Route path="/documents/:id" element={<DocumentDetailPage />} />
          <Route path="/folders" element={<FoldersPage />} />
          <Route path="/organize" element={<OrganizePage />} />
          <Route path="/reminders" element={<RemindersPage />} />
          <Route path="/notifications" element={<NotificationsPage />} />
          <Route path="/search" element={<SearchPage />} />
          <Route path="/profile" element={<ProfilePage />} />
        </Route>
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </HashRouter></AuthProvider></ToastProvider>
  );
}

ReactDOM.createRoot(document.getElementById('root')).render(<App />);
