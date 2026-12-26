// Gives the page a Firestore-style `db`: real Firestore when configured, this device's storage otherwise.
(() => {
  const SDK = 'https://www.gstatic.com/firebasejs/10.12.5/';
  const load = f => new Promise((ok, no) => {
    const s = document.createElement('script'); s.src = SDK + f; s.onload = ok; s.onerror = no; document.head.append(s);
  });

  function localDb() {
    const KEY = 'ledger-db';
    let data = JSON.parse(localStorage.getItem(KEY) || '{}');
    const subs = [];
    const snap = path => ({ id: path.split('/').pop(), exists: path in data, data: () => data[path] });
    const fire = () => subs.forEach(f => f());
    const save = () => { localStorage.setItem(KEY, JSON.stringify(data)); fire(); };
    const doc = path => ({
      id: path.split('/').pop(),
      get: async () => snap(path),
      set: async (v, o) => { data[path] = o && o.merge ? { ...data[path], ...v } : { ...v }; save(); },
      delete: async () => { delete data[path]; save(); },
      onSnapshot: f => { const run = () => f(snap(path)); subs.push(run); run(); }
    });
    return {
      doc,
      collection: name => ({
        doc: id => doc(name + '/' + (id || Date.now().toString(36) + Math.random().toString(36).slice(2, 8))),
        onSnapshot: f => {
          const run = () => f({ docs: Object.keys(data).filter(k => k.startsWith(name + '/')).map(snap) });
          subs.push(run); run();
        }
      })
    };
  }

  async function firebaseDb(config) {
    await load('firebase-app-compat.js');
    await Promise.all([load('firebase-auth-compat.js'), load('firebase-firestore-compat.js')]);
    firebase.initializeApp(config);
    const auth = firebase.auth();
    const gate = document.createElement('div');
    gate.style.cssText = 'position:fixed;inset:0;z-index:50;background:#fff;display:none;flex-direction:column;align-items:center;justify-content:center;gap:20px;text-align:center;padding:24px';
    gate.innerHTML = '<img src="icon-192.png" width="112" height="112" alt="" style="border-radius:28px"><button type="button" style="min-height:52px;padding:0 28px;border-radius:26px;border:0;background:#000;color:#fff;font:600 16px inherit">Google로 로그인</button>';
    document.body.append(gate);
    gate.querySelector('button').onclick = () => auth.signInWithPopup(new firebase.auth.GoogleAuthProvider());
    await new Promise(ok => auth.onAuthStateChanged(user => {
      gate.style.display = user ? 'none' : 'flex';
      if (user) ok();
    }));
    const out = document.getElementById('logout');
    out.hidden = false; out.onclick = () => auth.signOut().then(() => location.reload());
    return firebase.firestore();
  }

  window.claude = {
    use: async name => name !== 'db' ? null : (window.FIREBASE_CONFIG ? firebaseDb(window.FIREBASE_CONFIG) : localDb())
  };
})();
