import { useState, useEffect } from 'react';
import { doc, getDoc, setDoc } from 'firebase/firestore';
import { db } from './firebase';

const PERSONAS = [
  { id: 'eli5', label: 'Explain like I\'m 10', emoji: '🧒' },
  { id: 'highschool', label: 'High school student', emoji: '📓' },
  { id: 'university', label: 'University student', emoji: '🎓' },
  { id: 'expert', label: 'Expert / Professional', emoji: '🧠' },
  { id: 'custom', label: 'Custom', emoji: '✏️' },
];

const SUBJECTS = ['Sciences', 'Mathematics', 'CS', 'Humanities', 'Economics', 'Other'];

export default function SettingsPage({ user, onBack }) {
  const [selectedPersona, setSelectedPersona] = useState('');
  const [customPersona, setCustomPersona] = useState('');
  const [focusSubjects, setFocusSubjects] = useState([]);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const load = async () => {
      const snap = await getDoc(doc(db, 'users', user.uid));
      if (snap.exists()) {
        const data = snap.data();
        const matchedPersona = PERSONAS.find(p => p.label === data.persona);
        if (matchedPersona) {
          setSelectedPersona(matchedPersona.id);
        } else if (data.persona) {
          setSelectedPersona('custom');
          setCustomPersona(data.persona);
        }
        setFocusSubjects(data.focusSubjects || []);
      }
      setLoading(false);
    };
    load();
  }, [user]);

  const toggleSubject = (subject) => {
    setFocusSubjects(prev =>
      prev.includes(subject) ? prev.filter(s => s !== subject) : [...prev, subject]
    );
  };

  const handleSave = async () => {
    setSaving(true);
    const personaText = selectedPersona === 'custom'
      ? customPersona
      : PERSONAS.find(p => p.id === selectedPersona)?.label || '';

    await setDoc(doc(db, 'users', user.uid), {
      persona: personaText,
      focusSubjects,
      onboardingComplete: true,
    }, { merge: true });

    setSaving(false);
    setSaved(true);
    setTimeout(() => setSaved(false), 2000);
  };

  if (loading) return (
    <div className="min-h-screen bg-black flex items-center justify-center text-white/40">Loading…</div>
  );

  return (
    <div className="min-h-screen bg-black text-white flex flex-col items-center px-4 pt-16 pb-20">
      <div className="w-full max-w-lg">
        <button onClick={onBack} className="text-white/40 text-sm mb-8 hover:text-white transition">
          ← Back
        </button>
        <h1 className="text-3xl font-extrabold mb-2">Settings</h1>
        <p className="text-white/40 mb-10">Adjust how StudyAid explains things to you.</p>

        <h2 className="text-sm tracking-widest uppercase text-white/40 mb-4">Learning Style</h2>
        <div className="flex flex-col gap-3 mb-6">
          {PERSONAS.map(p => (
            <button
              key={p.id}
              onClick={() => setSelectedPersona(p.id)}
              className={`flex items-center gap-4 p-4 rounded-2xl border transition text-left ${
                selectedPersona === p.id
                  ? 'border-white bg-white/10'
                  : 'border-white/10 bg-white/5 hover:bg-white/8'
              }`}
            >
              <span className="text-2xl">{p.emoji}</span>
              <p className="font-semibold">{p.label}</p>
            </button>
          ))}
        </div>

        {selectedPersona === 'custom' && (
          <textarea
            value={customPersona}
            onChange={e => setCustomPersona(e.target.value)}
            placeholder="e.g. Explain everything using football analogies and keep it short"
            rows={3}
            className="w-full mb-6 bg-white/5 border border-white/10 rounded-2xl p-4 text-white placeholder-white/30 resize-none focus:outline-none focus:border-white/30"
          />
        )}

        <h2 className="text-sm tracking-widest uppercase text-white/40 mb-4">Focus Subjects</h2>
        <div className="flex flex-wrap gap-3 mb-10">
          {SUBJECTS.map(s => (
            <button
              key={s}
              onClick={() => toggleSubject(s)}
              className={`px-5 py-3 rounded-full text-sm font-medium transition ${
                focusSubjects.includes(s)
                  ? 'bg-white text-black'
                  : 'bg-white/5 text-white/70 hover:bg-white/10'
              }`}
            >
              {s}
            </button>
          ))}
        </div>

        <button
          onClick={handleSave}
          disabled={saving || !selectedPersona}
          className="w-full bg-white text-black font-bold py-4 rounded-2xl hover:bg-white/90 transition disabled:opacity-30"
        >
          {saving ? 'Saving…' : saved ? '✓ Saved!' : 'Save preferences'}
        </button>
      </div>
    </div>
  );
}