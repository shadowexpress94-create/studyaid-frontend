import { useState, useEffect, useRef } from 'react';
import { onAuthStateChanged, signOut } from 'firebase/auth';
import { collection, addDoc, query, where, orderBy, onSnapshot, serverTimestamp, doc, getDoc, setDoc } from 'firebase/firestore';
import { increment } from 'firebase/firestore';
import { auth, db } from './firebase';
import AuthPage from './AuthPage';
import OnboardingPage from './OnboardingPage';
import SettingsPage from './SettingsPage';
import UploadPage from './UploadPage';
import ReactMarkdown from 'react-markdown';

// Backend address. Set VITE_API_URL in Vercel to change it.
const API_URL = (import.meta.env.VITE_API_URL || 'https://studyaid-backend.onrender.com').replace(/\/+$/, '');

const SUBJECTS = [
  { label: 'Sciences', emoji: '🧪' },
  { label: 'Mathematics', emoji: '📐' },
  { label: 'CS', emoji: '💻' },
  { label: 'Humanities', emoji: '📚' },
  { label: 'Economics', emoji: '📊' },
  { label: 'Other', emoji: '🌐' },
];

const SHADOW_PREP_URL = 'https://shadow-prep.vercel.app';

// Details sent by Shadow Prep's "Learn this on StudyAid" button.
function readHandoff() {
  const p = new URLSearchParams(window.location.search);
  if (p.get('from') !== 'shadowprep' || !p.get('topic')) return null;
  return {
    cid: p.get('cid') || '',
    course: (p.get('course') || '').slice(0, 120),
    topic: p.get('topic').slice(0, 120),
    score: p.get('score') || '',
    missed: p.getAll('missed').slice(0, 3).map((q) => q.slice(0, 200)),
  };
}

function handoffQuestion({ course, topic, score, missed }) {
  let q = `Teach me "${topic}" from my course ${course}. I just scored ${score}% on a practice quiz.`;
  if (missed.length) q += ` I got these wrong:\n- ${missed.join('\n- ')}`;
  q += '\nExplain the idea simply, show a worked example, then tell me the common mistakes.';
  return q;
}

export default function App() {
  const [handoff] = useState(readHandoff);
  const asked = useRef(false);
  const [user, setUser] = useState(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [userProfile, setUserProfile] = useState(null);
  const [showOnboarding, setShowOnboarding] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [activeTab, setActiveTab] = useState('type');
  const [question, setQuestion] = useState('');
  const [answer, setAnswer] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [activeSubject, setActiveSubject] = useState('Sciences');
  const [history, setHistory] = useState([]);
  const [showHistory, setShowHistory] = useState(false);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (currentUser) => {
      setUser(currentUser);
      if (currentUser) {
        const snap = await getDoc(doc(db, 'users', currentUser.uid));
        if (!snap.exists() || !snap.data().onboardingComplete) {
          setShowOnboarding(true);
        } else {
          setUserProfile(snap.data());
        }
      }
      setAuthLoading(false);
    });
    return unsubscribe;
  }, []);

  useEffect(() => {
    if (!user) return;
    const q = query(
      collection(db, 'sessions'),
      where('userId', '==', user.uid),
      orderBy('createdAt', 'desc')
    );
    const unsubscribe = onSnapshot(q, (snapshot) => {
      setHistory(snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() })));
    });
    return unsubscribe;
  }, [user]);

  const getWeakTopics = () => {
    const counts = {};
    history.forEach(item => {
      if (item.subject) counts[item.subject] = (counts[item.subject] || 0) + 1;
    });
    return Object.entries(counts)
      .filter(([, count]) => count >= 3)
      .map(([subject]) => subject);
  };

  const saveSession = async ({ question, answer, subject, fileUpload = false, fileName = null }) => {
    await addDoc(collection(db, 'sessions'), {
      userId: user.uid,
      question,
      answer,
      subject,
      fileUpload,
      fileName,
      createdAt: serverTimestamp(),
    });

    const subjectRef = doc(db, 'users', user.uid, 'subjectCounts', subject);
    await setDoc(subjectRef, { count: increment(1) }, { merge: true });
  };

  const handleAsk = async (text = question, subject = activeSubject) => {
    if (!text.trim()) return;
    setLoading(true);
    setError('');
    setAnswer('');

    try {
      const send = () =>
        fetch('https://studyaid-backend.onrender.com/api/ask', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            question: text,
            persona: userProfile?.persona || '',
            weakTopics: getWeakTopics(),
            subject,
          }),
        });

      let res;
      try {
        res = await send();
        if (res.status >= 502) throw new Error('waking');
      } catch {
        // The free server may still be waking up, so wait and try once more.
        await new Promise((done) => setTimeout(done, 8000));
        res = await send();
      }

      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || `Server error (code ${res.status}). Please try again.`);
      setAnswer(data.answer);

      // A history problem should not hide an answer we already have.
      saveSession({ question: text, answer: data.answer, subject }).catch(console.error);
    } catch (err) {
      console.error(err);
      setError(err instanceof TypeError ? 'Could not reach the StudyAid server. Check your connection and try again.' : err.message);
    } finally {
      setLoading(false);
    }
  };

  // Arriving from Shadow Prep: once signed in, start teaching straight away.
  useEffect(() => {
    if (!handoff || asked.current || authLoading || !user || showOnboarding) return;
    asked.current = true;
    const text = handoffQuestion(handoff);
    setQuestion(text);
    setActiveSubject('Other');
    // Clear the address so a refresh does not ask again.
    window.history.replaceState(null, '', window.location.pathname);
    handleAsk(text, 'Other');
  }, [handoff, authLoading, user, showOnboarding]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleOnboardingComplete = async () => {
    const snap = await getDoc(doc(db, 'users', user.uid));
    setUserProfile(snap.data());
    setShowOnboarding(false);
  };

  if (authLoading) return (
    <div className="min-h-screen bg-black flex items-center justify-center text-white/40">Loading…</div>
  );
  if (!user) return <AuthPage />;
  if (showOnboarding) return <OnboardingPage user={user} onComplete={handleOnboardingComplete} />;
  if (showSettings) return <SettingsPage user={user} onBack={() => setShowSettings(false)} />;

  return (
    <div className="min-h-screen bg-black text-white flex flex-col">
      <header className="flex items-center justify-between px-6 py-4 border-b border-white/10">
        <div className="flex items-center gap-2 font-bold text-lg">
          <span className="w-8 h-8 rounded-full bg-white text-black flex items-center justify-center text-sm">🧠</span>
          StudyAid
        </div>
        <nav className="hidden sm:flex items-center gap-2">
          <button
            onClick={() => { setShowHistory(false); setShowSettings(false); }}
            className={`px-4 py-2 rounded-full text-sm font-medium ${!showHistory ? 'bg-white text-black' : 'text-white/60 hover:bg-white/5'}`}
          >
            🏠 Home
          </button>
          <button
            onClick={() => setShowHistory(true)}
            className={`px-4 py-2 rounded-full text-sm font-medium ${showHistory ? 'bg-white text-black' : 'text-white/60 hover:bg-white/5'}`}
          >
            📚 Library ({history.length})
          </button>
          <button
            onClick={() => setShowSettings(true)}
            className="px-4 py-2 rounded-full text-sm font-medium text-white/60 hover:bg-white/5"
          >
            ⚙️ Settings
          </button>
        </nav>
        <div className="flex items-center gap-3">
          {userProfile?.persona && (
            <span className="text-white/30 text-xs hidden sm:block">{userProfile.persona}</span>
          )}
          <button onClick={() => signOut(auth)} className="text-white/40 text-sm hover:text-white transition">
            Sign out
          </button>
        </div>
      </header>

      <main className="flex-1 flex flex-col items-center px-4 pt-16 pb-20">
        {showHistory ? (
          <div className="w-full max-w-2xl">
            <h2 className="text-2xl font-bold mb-6">Your Library</h2>
            {history.length === 0 ? (
              <p className="text-white/40">No sessions yet — ask your first question!</p>
            ) : (
              <div className="flex flex-col gap-4">
                {history.map((item) => (
                  <div key={item.id} className="bg-white/5 border border-white/10 rounded-2xl p-5">
                    <div className="flex items-center gap-2 mb-2">
                      <span className="text-xs bg-white/10 px-2 py-1 rounded-full">{item.subject}</span>
                      {item.fileUpload && (
                        <span className="text-xs bg-white/10 px-2 py-1 rounded-full">📎 {item.fileName}</span>
                      )}
                      <span className="text-white/30 text-xs">
                        {item.createdAt?.toDate().toLocaleDateString()}
                      </span>
                    </div>
                    <p className="font-medium mb-3">{item.question}</p>
                    <div className="text-white/60 text-sm prose prose-invert max-w-none line-clamp-3">
                      <ReactMarkdown>{item.answer}</ReactMarkdown>
                    </div>
                  </div>
                ))}
              </div>
            )}
            {getWeakTopics().length > 0 && (
              <div className="mt-8 bg-white/5 border border-white/10 rounded-2xl p-5">
                <p className="text-white/40 text-xs uppercase tracking-widest mb-3">Detected weak areas</p>
                <div className="flex flex-wrap gap-2">
                  {getWeakTopics().map(topic => (
                    <span key={topic} className="bg-white/10 text-white/70 px-3 py-1 rounded-full text-sm">{topic}</span>
                  ))}
                </div>
                <p className="text-white/30 text-xs mt-3">StudyAid automatically adjusts explanations for these topics.</p>
              </div>
            )}
          </div>
        ) : (
          <>
            <p className="text-white/40 text-sm tracking-widest uppercase mb-4">AI-Powered Study Help</p>
            <h1 className="text-4xl sm:text-5xl font-extrabold text-center leading-tight mb-6">
              Ask anything.<br />Get it explained.
            </h1>
            <p className="text-white/50 text-center max-w-xl mb-10">
              Type a question, upload a document, or share an image — get a clear explanation from StudyAid.
            </p>

            <div className="w-full max-w-2xl">
              {handoff && (
                <div className="mb-6 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white/5 border border-white/10 rounded-2xl p-4">
                  <p className="text-white/70 text-sm">
                    From Shadow Prep: <b className="text-white">{handoff.topic}</b>
                  </p>
                  <a
                    href={`${SHADOW_PREP_URL}/#/practice?${new URLSearchParams({ cid: handoff.cid, topic: handoff.topic })}`}
                    className="bg-white text-black font-bold px-4 py-2 rounded-full text-sm text-center"
                  >
                    Test me again
                  </a>
                </div>
              )}

              {/* Tabs */}
              <div className="flex items-center gap-2 bg-white/5 rounded-full p-1 w-fit mb-6">
                <button
                  onClick={() => setActiveTab('type')}
                  className={`flex items-center gap-2 px-4 py-2 rounded-full text-sm font-medium transition ${activeTab === 'type' ? 'bg-white text-black' : 'text-white/60 hover:bg-white/10'}`}
                >
                  💬 Type
                </button>
                <button
                  onClick={() => setActiveTab('upload')}
                  className={`flex items-center gap-2 px-4 py-2 rounded-full text-sm font-medium transition ${activeTab === 'upload' ? 'bg-white text-black' : 'text-white/60 hover:bg-white/10'}`}
                >
                  ⬆️ Upload
                </button>
                <button
                  disabled
                  title="Coming soon"
                  className="flex items-center gap-2 text-white/30 px-4 py-2 rounded-full text-sm cursor-not-allowed"
                >
                  🔗 URL
                </button>
              </div>

              {/* Subject pills */}
              <p className="text-white/40 text-xs tracking-widest uppercase mb-3">Subject</p>
              <div className="flex flex-wrap gap-2 mb-6">
                {SUBJECTS.map((s) => (
                  <button
                    key={s.label}
                    onClick={() => setActiveSubject(s.label)}
                    className={`flex items-center gap-2 px-4 py-2 rounded-full text-sm font-medium transition ${activeSubject === s.label ? 'bg-white text-black' : 'bg-white/5 text-white/70 hover:bg-white/10'}`}
                  >
                    {s.emoji} {s.label}
                  </button>
                ))}
              </div>

              {activeTab === 'type' ? (
                <>
                  <textarea
                    value={question}
                    onChange={(e) => setQuestion(e.target.value)}
                    placeholder="e.g. How does photosynthesis work? Explain the quadratic formula step by step."
                    rows={4}
                    className="w-full bg-white/5 border border-white/10 rounded-2xl p-4 text-white placeholder-white/30 resize-none focus:outline-none focus:border-white/30 mb-6"
                  />
                  <button
                    onClick={() => handleAsk()}
                    disabled={loading || !question.trim()}
                    className="w-full bg-white text-black font-bold py-4 rounded-2xl flex items-center justify-center gap-2 disabled:bg-white/20 disabled:text-white/40 disabled:cursor-not-allowed hover:bg-white/90 transition"
                  >
                    {loading ? 'Thinking…' : <>⚡ Ask StudyAid</>}
                  </button>
                  {error && <p className="text-red-400 text-sm mt-4 text-center">{error}</p>}
                  {answer && (
                    <div className="mt-8 bg-white/5 border border-white/10 rounded-2xl p-6 text-white/90 leading-relaxed prose prose-invert max-w-none">
                      <ReactMarkdown>{answer}</ReactMarkdown>
                    </div>
                  )}
                </>
              ) : (
                <UploadPage
                  user={user}
                  userProfile={userProfile}
                  activeSubject={activeSubject}
                  getWeakTopics={getWeakTopics}
                  onSaveSession={saveSession}
                />
              )}
            </div>
          </>
        )}
      </main>

      <footer className="flex items-center justify-between px-6 py-4 text-white/30 text-sm border-t border-white/10">
        <span>© 2026 StudyAid · Phase 4</span>
        <div className="flex gap-4"><span>Privacy</span><span>Terms</span></div>
      </footer>
    </div>
  );
}