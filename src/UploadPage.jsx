import { useState, useRef } from 'react';
import ReactMarkdown from 'react-markdown';

// The AI server now runs on this same site, under /api.
const API_URL = '';

const ACCEPTED_TYPES = [
  'application/pdf',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/msword',
  'text/plain',
  'image/png',
  'image/jpeg',
  'image/jpg',
  'image/webp',
  'image/gif',
];

const FILE_TYPE_LABELS = {
  'application/pdf': 'PDF',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': 'Word',
  'application/msword': 'Word',
  'text/plain': 'Text',
  'image/png': 'Image',
  'image/jpeg': 'Image',
  'image/jpg': 'Image',
  'image/webp': 'Image',
  'image/gif': 'Image',
};

const MAX_FILE = 4 * 1024 * 1024; // Vercel accepts requests up to about 4.5MB
const LARGE_FILE_THRESHOLD = 2 * 1024 * 1024;

export default function UploadPage({ user, userProfile, activeSubject, getWeakTopics, onSaveSession }) {
  const [file, setFile] = useState(null);
  const [dragOver, setDragOver] = useState(false);
  const [question, setQuestion] = useState('');
  const [mode, setMode] = useState('summarize');
  const [answer, setAnswer] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [warning, setWarning] = useState('');
  const fileInputRef = useRef(null);

  const handleFile = (selectedFile) => {
    setError('');
    setAnswer('');
    setWarning('');

    if (!ACCEPTED_TYPES.includes(selectedFile.type)) {
      setError('Unsupported file type. Please upload a PDF, Word document, text file, or image.');
      return;
    }

    if (selectedFile.size > MAX_FILE) {
      setFile(null);
      setError('That file is over 4MB. Please upload a smaller one.');
      return;
    }

    if (selectedFile.size > LARGE_FILE_THRESHOLD) {
      setWarning(`This file is ${(selectedFile.size / (1024 * 1024)).toFixed(1)}MB — processing may take longer than usual.`);
    }

    setFile(selectedFile);
  };

  const handleDrop = (e) => {
    e.preventDefault();
    setDragOver(false);
    const dropped = e.dataTransfer.files[0];
    if (dropped) handleFile(dropped);
  };

  const handleSubmit = async () => {
    if (!file) return;
    if (mode === 'ask' && !question.trim()) return;

    setLoading(true);
    setError('');
    setAnswer('');

    try {
      const formData = new FormData();
      formData.append('file', file);
      formData.append('mode', mode);
      formData.append('question', question);
      formData.append('persona', userProfile?.persona || '');
      formData.append('subject', activeSubject);
      formData.append('weakTopics', JSON.stringify(getWeakTopics()));

      const res = await fetch('https://studyaid-backend.onrender.com/api/upload', {
        method: 'POST',
        body: formData,
      });

      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error || 'Server error');
      }

      const data = await res.json();
      setAnswer(data.answer);

      // Save to history
      await onSaveSession({
        question: mode === 'summarize' ? `[Summary] ${file.name}` : question,
        answer: data.answer,
        subject: activeSubject,
        fileUpload: true,
        fileName: file.name,
      });

    } catch (err) {
      console.error(err);
      setError(err.message || 'Something went wrong processing your file.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="w-full max-w-2xl mx-auto">
      {/* Drop zone */}
      <div
        onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
        onDragLeave={() => setDragOver(false)}
        onDrop={handleDrop}
        onClick={() => fileInputRef.current?.click()}
        className={`border-2 border-dashed rounded-2xl p-10 text-center cursor-pointer transition mb-6 ${
          dragOver
            ? 'border-white bg-white/10'
            : file
            ? 'border-white/40 bg-white/5'
            : 'border-white/20 bg-white/5 hover:border-white/40 hover:bg-white/8'
        }`}
      >
        <input
          ref={fileInputRef}
          type="file"
          className="hidden"
          accept=".pdf,.doc,.docx,.txt,.png,.jpg,.jpeg,.webp,.gif"
          onChange={(e) => e.target.files[0] && handleFile(e.target.files[0])}
        />

        {file ? (
          <>
            <p className="text-3xl mb-3">
              {file.type.startsWith('image/') ? '🖼️' : file.type === 'application/pdf' ? '📄' : '📝'}
            </p>
            <p className="font-semibold text-white">{file.name}</p>
            <p className="text-white/40 text-sm mt-1">
              {FILE_TYPE_LABELS[file.type]} · {(file.size / 1024).toFixed(0)}KB
            </p>
            <p className="text-white/30 text-xs mt-3">Click or drag to replace</p>
          </>
        ) : (
          <>
            <p className="text-4xl mb-4">⬆️</p>
            <p className="font-semibold text-white mb-1">Drop your file here</p>
            <p className="text-white/40 text-sm">PDF, Word, TXT, or images · Any size</p>
          </>
        )}
      </div>

      {warning && (
        <div className="bg-yellow-500/10 border border-yellow-500/30 rounded-xl px-4 py-3 text-yellow-300 text-sm mb-4">
          ⚠️ {warning}
        </div>
      )}

      {/* Mode toggle */}
      {file && (
        <>
          <div className="flex gap-2 mb-4">
            <button
              onClick={() => setMode('summarize')}
              className={`flex-1 py-3 rounded-xl text-sm font-medium transition ${
                mode === 'summarize' ? 'bg-white text-black' : 'bg-white/5 text-white/60 hover:bg-white/10'
              }`}
            >
              📋 Summarize document
            </button>
            <button
              onClick={() => setMode('ask')}
              className={`flex-1 py-3 rounded-xl text-sm font-medium transition ${
                mode === 'ask' ? 'bg-white text-black' : 'bg-white/5 text-white/60 hover:bg-white/10'
              }`}
            >
              💬 Ask a question
            </button>
          </div>

          {mode === 'ask' && (
            <textarea
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              placeholder="What would you like to know about this document?"
              rows={3}
              className="w-full bg-white/5 border border-white/10 rounded-2xl p-4 text-white placeholder-white/30 resize-none focus:outline-none focus:border-white/30 mb-4"
            />
          )}

          <button
            onClick={handleSubmit}
            disabled={loading || (mode === 'ask' && !question.trim())}
            className="w-full bg-white text-black font-bold py-4 rounded-2xl flex items-center justify-center gap-2 disabled:bg-white/20 disabled:text-white/40 disabled:cursor-not-allowed hover:bg-white/90 transition"
          >
            {loading ? 'Processing…' : mode === 'summarize' ? '📋 Summarize' : '⚡ Ask StudyAid'}
          </button>
        </>
      )}

      {error && <p className="text-red-400 text-sm mt-4 text-center">{error}</p>}

      {answer && (
        <div className="mt-8 bg-white/5 border border-white/10 rounded-2xl p-6 text-white/90 leading-relaxed prose prose-invert max-w-none">
          <ReactMarkdown>{answer}</ReactMarkdown>
        </div>
      )}
    </div>
  );
}