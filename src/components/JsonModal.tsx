import React, { useEffect, useRef, useState } from 'react';
import type { ProjectData } from '../types/music';
import { serializeProjectToCleanJson } from '../utils/projectStorage';
import { SvgCheck, SvgClose, SvgCopy, SvgDownload, SvgJson, SvgUpload } from './Icons';

interface JsonModalProps {
  isOpen: boolean;
  onClose: () => void;
  project: ProjectData;
  onImportJsonText: (rawText: string) => string | null;
}

export const JsonModal: React.FC<JsonModalProps> = ({
  isOpen,
  onClose,
  project,
  onImportJsonText,
}) => {
  const [includeStudioMeta, setIncludeStudioMeta] = useState(false);
  const [jsonText, setJsonText] = useState('');
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (isOpen) {
      setJsonText(serializeProjectToCleanJson(project, includeStudioMeta));
      setError(null);
      setCopied(false);
    }
  }, [isOpen, project, includeStudioMeta]);

  if (!isOpen) return null;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(jsonText);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setError('Clipboard permission blocked. Copy directly from the text box.');
    }
  };

  const handleDownload = () => {
    const blob = new Blob([jsonText], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const safeName = (project.name || 'song').toLowerCase().replace(/[^a-z0-9_-]+/g, '_');
    a.href = url;
    a.download = `${safeName}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const content = String(reader.result ?? '');
      setJsonText(content);
      const err = onImportJsonText(content);
      if (err) {
        setError(err);
      } else {
        setError(null);
        onClose();
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const handleApplyText = () => {
    const err = onImportJsonText(jsonText);
    if (err) {
      setError(err);
    } else {
      setError(null);
      onClose();
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-3 sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-label="Import and Export JSON"
    >
      <div className="w-full max-w-2xl max-h-[88dvh] bg-[#131722] border border-white/[0.12] rounded-2xl shadow-2xl flex flex-col overflow-hidden">
        <div className="flex items-center justify-between px-4 py-3 border-b border-white/[0.08] shrink-0">
          <div className="flex items-center gap-2">
            <SvgJson className="w-5 h-5 text-amber-400" />
            <h2 className="text-sm sm:text-base font-semibold text-slate-100">
              Import / Export Song JSON
            </h2>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close JSON Modal"
            className="w-9 h-9 rounded-lg flex items-center justify-center text-slate-400 hover:text-white hover:bg-white/[0.08] cursor-pointer"
          >
            <SvgClose className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 flex-1 min-h-0 flex flex-col gap-3 overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label className="inline-flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={includeStudioMeta}
                onChange={(e) => setIncludeStudioMeta(e.target.checked)}
                className="w-4 h-4 accent-amber-500 cursor-pointer"
              />
              <span>Include studio layers, sections &amp; volume graphs</span>
            </label>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleCopy}
                className="h-9 px-3 rounded-lg bg-[#1A202E] hover:bg-[#232B3E] border border-white/[0.1] text-xs font-medium text-slate-200 flex items-center gap-1.5 cursor-pointer"
              >
                {copied ? <SvgCheck className="w-4 h-4 text-emerald-400" /> : <SvgCopy className="w-4 h-4" />}
                <span>{copied ? 'Copied' : 'Copy JSON'}</span>
              </button>

              <button
                type="button"
                onClick={handleDownload}
                className="h-9 px-3 rounded-lg bg-[#1A202E] hover:bg-[#232B3E] border border-white/[0.1] text-xs font-medium text-slate-200 flex items-center gap-1.5 cursor-pointer"
              >
                <SvgDownload className="w-4 h-4 text-sky-400" />
                <span>Download .json</span>
              </button>

              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="h-9 px-3 rounded-lg bg-[#1A202E] hover:bg-[#232B3E] border border-white/[0.1] text-xs font-medium text-slate-200 flex items-center gap-1.5 cursor-pointer"
              >
                <SvgUpload className="w-4 h-4 text-amber-400" />
                <span>Import File</span>
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept=".json,application/json"
                onChange={handleFileChange}
                className="hidden"
              />
            </div>
          </div>

          <textarea
            value={jsonText}
            onChange={(e) => {
              setJsonText(e.target.value);
              setError(null);
            }}
            spellCheck={false}
            aria-label="Song JSON text"
            className="flex-1 min-h-[260px] w-full p-3 rounded-xl bg-[#0B0E14] border border-white/[0.1] text-xs font-mono-tabular text-slate-200 focus:outline-none focus:border-amber-500 resize-none studio-scroll"
          />

          {error && (
            <div className="px-3 py-2 rounded-lg bg-rose-500/15 border border-rose-500/40 text-xs text-rose-300">
              {error}
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-1 shrink-0">
            <button
              type="button"
              onClick={onClose}
              className="h-10 px-4 rounded-lg bg-[#1A202E] hover:bg-[#232B3E] text-xs font-medium text-slate-200 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleApplyText}
              className="h-10 px-4 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-semibold cursor-pointer"
            >
              Load JSON into Studio
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
