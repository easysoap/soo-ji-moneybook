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

  // Reads receipt captures with Gemini through Firebase AI Logic, protected by App Check.
  async function geminiSample(config) {
    const SDK_AI = 'https://www.gstatic.com/firebasejs/13.5.1/';
    const [core, check, ai] = await Promise.all(['app', 'app-check', 'ai'].map(n => import(SDK_AI + 'firebase-' + n + '.js')));
    const app = core.initializeApp(config, 'ai');
    check.initializeAppCheck(app, { provider: new check.ReCaptchaEnterpriseProvider(window.RECAPTCHA_SITE_KEY), isTokenAutoRefreshEnabled: true });
    const model = ai.getGenerativeModel(ai.getAI(app, { backend: new ai.GoogleAIBackend() }),
      { model: window.AI_MODEL, generationConfig: { responseMimeType: 'application/json' } });
    const part = blob => new Promise((ok, no) => {
      const r = new FileReader();
      r.onload = () => ok({ inlineData: { data: r.result.split(',')[1], mimeType: blob.type } });
      r.onerror = no; r.readAsDataURL(blob);
    });
    return {
      limits: async () => ({ images: true, webSearch: false }),
      json: async (prompt, options = {}) => {
        try {
          const res = await model.generateContent([prompt, ...await Promise.all((options.images || []).map(part))], { signal: options.signal });
          return JSON.parse(res.response.text());
        } catch (err) {
          console.error(err);
          if (/429|quota|exhausted/i.test(String(err && err.message))) throw Object.assign(new Error('quota'), { code: 'rate_limited' });
          throw err;
        }
      }
    };
  }

  window.claude = {
    use: async name => {
      const config = window.FIREBASE_CONFIG;
      if (name === 'db') return config ? firebaseDb(config) : localDb();
      if (name === 'sample' && config && window.RECAPTCHA_SITE_KEY) return geminiSample(config);
      return null;
    }
  };
})();
