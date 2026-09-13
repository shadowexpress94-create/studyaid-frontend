import { useState } from 'react';
import { doc, setDoc } from 'firebase/firestore';
import { db } from './firebase';

const PERSONAS = [
  { id: 'eli5', label: 'Explain like I\'m 10', emoji: '🧒', description: 'Simple language, lots of analogies' },
  { id: 'highschool', label: 'High school student', emoji: '📓', description: 'Clear explanations, some depth' },
  { id: 'university', label: 'University student', emoji: '🎓', description: 'Detailed, academic-level answers' },
  { id: 'expert', label: 'Expert / Professional', emoji: '🧠', description: 'Concise, technical, no hand-holding' },
  { id: 'custom', label: 'Custom', emoji: '✏️', description: 'Write your own instruction' },
];

const SUBJECTS = ['Sciences', 'Mathematics', 'CS', 'Humanities', 'Economics', 'Other'];

export default function OnboardingPage({ user, onComplete }) {
  const [step, setStep] = useState(1);
  const [selectedPersona, setSelectedPersona] = useState('');
  const [customPersona, setCustomPersona] = useState('');
  const [focusSubjects, setFocusSubjects] = useState([]);
  const [saving, setSaving] = useState(false);

  const toggleSubject = (subject) => {
    setFocusSubjects(prev =>
      prev.includes(subject) ? prev.filter(s => s !== subject) : [...prev, subject]
    );
  };

  const handleComplete = async () => {
    setSaving(true);
    const personaText = selectedPersona === 'custom'
      ? customPersona
      : PERSONAS.find(p => p.id === selectedPersona)?.label || '';

    await setDoc(doc(db, 'users', user.uid), {
      persona: personaText,
      focusSubjects,
      onboardingComplete: true,
      createdAt: new Date(),
    }, { merge: true });

    onComplete();
  };

  return (
    <div className="min-h-screen bg-black text-white flex flex-col items-center justify-center px-4">
      <div className="w-full max-w-lg">
        {/* Progress */}
        <div className="flex gap-2 mb-10">
          {[1, 2].map(s => (
            <div key={s} className={`h-1 flex-1 rounded-full transition-all ${s <= step ? 'bg-white' : 'bg-white/20'}`} />
          ))}
        </div>

        {step === 1 && (
          <>
            <h1 className="text-3xl font-extrabold mb-2">How should StudyAid talk to you?</h1>
            <p className="text-white/40 mb-8">Pick the style that fits how you learn best.</p>
            <div className="flex flex-col gap-3">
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
                  <div>
                    <p className="font-semibold">{p.label}</p>
                    <p className="text-white/40 text-sm">{p.description}</p>
                  </div>
                </button>
              ))}
            </div>

            {selectedPersona === 'custom' && (
              <textarea
                value={customPersona}
                onChange={e => setCustomPersona(e.target.value)}
                placeholder="e.g. Explain everything using football analogies and keep it short"
                rows={3}
                className="w-full mt-4 bg-white/5 border border-white/10 rounded-2xl p-4 text-white placeholder-white/30 resize-none focus:outline-none focus:border-white/30"
              />
            )}

            <button
              onClick={() => setStep(2)}
              disabled={!selectedPersona || (selectedPersona === 'custom' && !customPersona.trim())}
              className="w-full mt-6 bg-white text-black font-bold py-4 rounded-2xl hover:bg-white/90 transition disabled:opacity-30 disabled:cursor-not-allowed"
            >
              Continue →
            </button>
          </>
        )}

        {step === 2 && (
          <>
            <h1 className="text-3xl font-extrabold mb-2">What do you study?</h1>
            <p className="text-white/40 mb-8">Select your main subjects — StudyAid will focus on these.</p>
            <div className="flex flex-wrap gap-3 mb-8">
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

            <div className="flex gap-3">
              <button
                onClick={() => setStep(1)}
                className="flex-1 border border-white/10 text-white/60 font-semibold py-4 rounded-2xl hover:bg-white/5 transition"
              >
                ← Back
              </button>
              <button
                onClick={handleComplete}
                disabled={saving || focusSubjects.length === 0}
                className="flex-1 bg-white text-black font-bold py-4 rounded-2xl hover:bg-white/90 transition disabled:opacity-30 disabled:cursor-not-allowed"
              >
                {saving ? 'Saving…' : 'Start learning ⚡'}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}