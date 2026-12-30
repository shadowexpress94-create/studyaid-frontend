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
  const [shown, setShown] = useState(''); // the question shown above the answer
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

  const handleAsk = async (text = question, subject = activeSubject, label = text) => {
    if (!text.trim()) return;
    setLoading(true);
    setError('');
    setAnswer('');
    setShown(label);
    setQuestion('');
    setActiveTab('type');
    window.scrollTo(0, 0);

    try {
      const send = () =>
        fetch('/api/ask', {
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
      setQuestion(label); // give the question back so it can be sent again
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
    setActiveSubject('Other');
    // Clear the address so a refresh does not ask again.
    window.history.replaceState(null, '', window.location.pathname);
    handleAsk(text, 'Other', `Teach me ${handoff.topic}`);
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

  const name = (userProfile?.name || user.displayName || user.email || 'S').trim();
  const first = name.includes('@') ? '' : name.split(' ')[0];
  const started = loading || answer || shown;

  // Follow-ups send the last answer along, because the server does not remember earlier messages.
  const followUp = (label, instruction) =>
    handleAsk(`${instruction}\n\nThe question was: ${shown}\n\nYour earlier answer:\n${answer.slice(0, 4000)}`, activeSubject, label);

  const testUrl = handoff
    ? `${SHADOW_PREP_URL}/#/practice?${new URLSearchParams({ cid: handoff.cid, topic: handoff.topic })}`
    : `${SHADOW_PREP_URL}/#/practice`;

  const newChat = () => {
    setShown('');
    setAnswer('');
    setError('');
    setQuestion('');
    setActiveTab('type');
    setShowHistory(false);
  };

  return (
    <div className="app">
      <header className="top">
        <button className="brand" onClick={newChat} aria-label="New question">
          <Spark size={22} /> StudyAid
        </button>
        <div className="top-actions">
          <button className={`pill ${showHistory ? 'on' : ''}`} onClick={() => setShowHistory(!showHistory)}>
            {showHistory ? 'Close' : `Library ${history.length}`}
          </button>
          <button className="avatar" onClick={() => setShowSettings(true)} aria-label="Settings">
            {name.charAt(0).toUpperCase()}
          </button>
          <button className="quiet" onClick={() => signOut(auth)}>Sign out</button>
        </div>
      </header>

      <main className="stage">
        {showHistory ? (
          <>
            <h2 className="title">Your library</h2>
            {history.length === 0 && <p className="muted">Nothing here yet. Ask your first question.</p>}
            {history.map((item) => (
              <button
                key={item.id}
                className="saved"
                onClick={() => {
                  setShown(item.question.startsWith('Teach me "') ? item.question.split('\n')[0] : item.question.split('\n\nThe question was:')[0]);
                  setAnswer(item.answer);
                  setError('');
                  setActiveTab('type');
                  setShowHistory(false);
                }}
              >
                <span className="muted small">{item.subject} · {item.createdAt?.toDate().toLocaleDateString()}</span>
                <b>{item.question.split('\n')[0]}</b>
              </button>
            ))}
          </>
        ) : (
          <>
            {handoff && (
              <div className="banner">
                <span>From Shadow Prep: <b>{handoff.topic}</b></span>
                <a className="solid" href={testUrl}>Test me again</a>
              </div>
            )}

            {activeTab === 'upload' ? (
              <>
                <button className="quiet back" onClick={() => setActiveTab('type')}>← Back to chat</button>
                <UploadPage
                  user={user}
                  userProfile={userProfile}
                  activeSubject={activeSubject}
                  getWeakTopics={getWeakTopics}
                  onSaveSession={saveSession}
                />
              </>
            ) : !started ? (
              <div className="hello">
                <Spark size={56} />
                <h1>Ready when you are{first ? `, ${first}` : ''}</h1>
                <div className="ideas">
                  {[
                    ['💡', 'Explain a topic I find hard', 'Explain this topic simply, with an example: '],
                    ['🧮', 'Solve a question step by step', 'Solve this step by step: '],
                  ].map(([icon, label, start]) => (
                    <button key={label} onClick={() => { setQuestion(start); document.getElementById('ask')?.focus(); }}>
                      <span>{icon}</span> {label}
                    </button>
                  ))}
                  <button onClick={() => setActiveTab('upload')}><span>📄</span> Summarise my notes</button>
                </div>
              </div>
            ) : (
              <div className="thread">
                <div className="me">{shown}</div>
                {loading && <div className="thinking"><Spark size={22} /> Thinking…</div>}
                {answer && (
                  <>
                    <div className="md"><ReactMarkdown>{answer}</ReactMarkdown></div>
                    <div className="chips">
                      <button onClick={() => followUp('Explain it more simply', 'Explain this again in simpler words.')}>Simpler</button>
                      <button onClick={() => followUp('Give me an example', 'Give one worked example of this.')}>Example</button>
                      <button onClick={() => followUp('What are the common mistakes?', 'List the common mistakes students make on this.')}>Common mistakes</button>
                      <a href={testUrl}>Test me on this →</a>
                    </div>
                  </>
                )}
              </div>
            )}
          </>
        )}
      </main>

      {!showHistory && activeTab === 'type' && (
        <div className="dock">
          {error && <p className="error">{error}</p>}
          <div className="subjects">
            {SUBJECTS.map((s) => (
              <button key={s.label} className={activeSubject === s.label ? 'on' : ''} onClick={() => setActiveSubject(s.label)}>
                {s.emoji} {s.label}
              </button>
            ))}
          </div>
          <form className="composer" onSubmit={(e) => { e.preventDefault(); if (!loading) handleAsk(); }}>
            <button type="button" className="round" onClick={() => setActiveTab('upload')} aria-label="Upload a file">+</button>
            <textarea
              id="ask"
              rows={1}
              value={question}
              placeholder="Ask StudyAid"
              onChange={(e) => setQuestion(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey && window.innerWidth > 640) {
                  e.preventDefault();
                  if (!loading) handleAsk();
                }
              }}
            />
            <button type="submit" className="round send" disabled={loading || !question.trim()} aria-label="Send">↑</button>
          </form>
        </div>
      )}
    </div>
  );
}

function Spark({ size }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      <defs>
        <linearGradient id="spark" x1="0" y1="1" x2="1" y2="0">
          <stop offset="0" stopColor="#34d399" />
          <stop offset="0.5" stopColor="#60a5fa" />
          <stop offset="1" stopColor="#c084fc" />
        </linearGradient>
      </defs>
      <path fill="url(#spark)" d="M12 1c1 6 5 10 11 11-6 1-10 5-11 11-1-6-5-10-11-11C7 11 11 7 12 1z" />
    </svg>
  );
}
