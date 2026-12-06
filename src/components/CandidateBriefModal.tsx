import React, { useState, useEffect } from 'react';
import { X, Save, Check } from 'lucide-react';
import type { CandidateProfile } from '../types/data';
import { ResilientImage } from './ResilientImage';
import { INDUSTRY_IMAGES } from './IndustrySolutionsHub';

interface CandidateBriefModalProps {
  isOpen: boolean;
  profile: CandidateProfile;
  onSaveProfile: (profile: CandidateProfile) => void;
  onClose: () => void;
}

export const CandidateBriefModal: React.FC<CandidateBriefModalProps> = ({
  isOpen,
  profile,
  onSaveProfile,
  onClose,
}) => {
  const [draft, setDraft] = useState<CandidateProfile>(profile);
  const [savedNotice, setSavedNotice] = useState(false);

  useEffect(() => {
    setDraft(profile);
  }, [profile, isOpen]);

  if (!isOpen) return null;

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    onSaveProfile(draft);
    setSavedNotice(true);
    setTimeout(() => setSavedNotice(false), 1800);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 backdrop-blur-[2px] p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="candidate-brief-title"
    >
      <div className="w-full max-w-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl shadow-xl overflow-hidden flex flex-col max-h-[90vh]">
        <div className="relative h-32 shrink-0 bg-slate-900 border-b border-slate-200 dark:border-slate-800">
          <ResilientImage
            src={INDUSTRY_IMAGES.hero}
            alt="Enterprise data engineering architecture command center"
            className="w-full h-full object-cover"
            fallbackLabel="Technical Architecture"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-slate-950/90 via-slate-950/55 to-slate-950/30 px-6 py-4 flex items-end justify-between gap-4">
            <div>
              <h2 id="candidate-brief-title" className="text-lg font-semibold text-white">
                Recruiter Brief & Technical Architecture
              </h2>
              <p className="text-xs text-slate-200 mt-0.5">
                Customize your portfolio identity and share the engineering stack with hiring teams.
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="self-start p-2 rounded-lg text-slate-200 hover:bg-white/15 transition-colors"
              aria-label="Close modal"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="p-6 overflow-y-auto space-y-6">
          {/* Technical Architecture Summary */}
          <div className="space-y-2.5">
            <h3 className="text-xs font-semibold text-slate-900 dark:text-slate-100">
              Engineering Capabilities Demonstrated
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div className="p-3.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                <p className="font-semibold text-slate-900 dark:text-slate-100">
                  Zero-Mock User DBMS
                </p>
                <p className="text-slate-600 dark:text-slate-400 mt-1 leading-relaxed">
                  IndexedDB client big-data persistence, automatic CSV/JSON type inference, full CRUD grid, schema profiling, and SQL DDL export.
                </p>
              </div>
              <div className="p-3.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                <p className="font-semibold text-slate-900 dark:text-slate-100">
                  Real ML & Deep Learning Engine
                </p>
                <p className="text-slate-600 dark:text-slate-400 mt-1 leading-relaxed">
                  Pure TypeScript Ridge OLS Regression, Multi-Layer Perceptron with backpropagation, K-Means++ clustering, and live weight inference.
                </p>
              </div>
              <div className="p-3.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                <p className="font-semibold text-slate-900 dark:text-slate-100">
                  Server-Side LLM, NLP & Agentic AI
                </p>
                <p className="text-slate-600 dark:text-slate-400 mt-1 leading-relaxed">
                  Express API proxy calling Gemini with JSON schema validation for NL-to-Query translation, sentiment/NER extraction, and multi-step planning.
                </p>
              </div>
              <div className="p-3.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                <p className="font-semibold text-slate-900 dark:text-slate-100">
                  Real-Time Workflows & Integrations
                </p>
                <p className="text-slate-600 dark:text-slate-400 mt-1 leading-relaxed">
                  Live REST ingestion collector streamed over Server-Sent Events (SSE), automated data hygiene rules, and SSRF-validated HTTPS webhooks.
                </p>
              </div>
            </div>
          </div>

          {/* Candidate Profile Form (No Hardcoded Fake Details) */}
          <form onSubmit={handleSave} className="space-y-4 pt-5 border-t border-slate-200 dark:border-slate-800">
            <div>
              <h3 className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                Your Candidate Profile (Stored Locally)
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Fill in your details so recruiters reviewing this showcase know who built it.
              </p>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label className="block text-xs text-slate-600 dark:text-slate-400 mb-1">Full Name</label>
                <input
                  type="text"
                  value={draft.fullName}
                  onChange={(e) => setDraft({ ...draft, fullName: e.target.value })}
                  placeholder="Enter your name"
                  className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-600 dark:text-slate-400 mb-1">Target Role</label>
                <input
                  type="text"
                  value={draft.roleTitle}
                  onChange={(e) => setDraft({ ...draft, roleTitle: e.target.value })}
                  placeholder="e.g. Data Scientist / ML & AI Engineer"
                  className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-600 dark:text-slate-400 mb-1">Contact Email</label>
                <input
                  type="email"
                  value={draft.email}
                  onChange={(e) => setDraft({ ...draft, email: e.target.value })}
                  placeholder="you@example.com"
                  className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-600 dark:text-slate-400 mb-1">GitHub / Portfolio URL</label>
                <input
                  type="url"
                  value={draft.githubUrl}
                  onChange={(e) => setDraft({ ...draft, githubUrl: e.target.value })}
                  placeholder="https://github.com/username"
                  className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs text-slate-600 dark:text-slate-400 mb-1">Engineering Summary</label>
              <textarea
                rows={3}
                value={draft.summary}
                onChange={(e) => setDraft({ ...draft, summary: e.target.value })}
                placeholder="Briefly describe your expertise in Data Engineering, Machine Learning, LLMs, and Full-Stack AI systems..."
                className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
              />
            </div>
            <div className="flex items-center justify-end gap-3">
              {savedNotice && (
                <span className="inline-flex items-center gap-1 text-xs text-emerald-600 dark:text-emerald-400">
                  <Check className="w-3.5 h-3.5" />
                  Profile saved
                </span>
              )}
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg whitespace-nowrap"
              >
                <Save className="w-3.5 h-3.5" />
                Save Candidate Profile
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
};
