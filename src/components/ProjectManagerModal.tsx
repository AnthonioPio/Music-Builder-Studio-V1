import React, { useState } from 'react';
import { SAMPLE_PROJECTS, type SampleProjectEntry } from '../constants/sampleProjects';
import type { ExportableSongJson, ProjectData } from '../types/music';
import {
  SvgClear,
  SvgClose,
  SvgCopy,
  SvgDownload,
  SvgExportWav,
  SvgFolder,
  SvgJson,
  SvgPlus,
} from './Icons';

interface ProjectManagerModalProps {
  isOpen: boolean;
  onClose: () => void;
  projects: ProjectData[];
  activeProjectId: string;
  onSelectProject: (id: string) => void;
  onCreateProject: (name: string) => void;
  onLoadSampleProject: (sample: ExportableSongJson) => void;
  onRenameProject: (id: string, name: string) => void;
  onDuplicateProject: (id: string) => void;
  onDeleteProject: (id: string) => void;
  onOpenJson: () => void;
  onExportWav: () => void;
  onExportMp3: () => void;
  isExporting?: boolean;
}

export const ProjectManagerModal: React.FC<ProjectManagerModalProps> = ({
  isOpen,
  onClose,
  projects,
  activeProjectId,
  onSelectProject,
  onCreateProject,
  onLoadSampleProject,
  onRenameProject,
  onDuplicateProject,
  onDeleteProject,
  onOpenJson,
  onExportWav,
  onExportMp3,
  isExporting = false,
}) => {
  const [newName, setNewName] = useState('');

  if (!isOpen) return null;

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newName.trim() || 'Untitled Song';
    onCreateProject(trimmed);
    setNewName('');
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-3 sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-label="Project Manager"
    >
      <div className="w-full max-w-xl max-h-[85dvh] bg-[#131722] border border-white/[0.12] rounded-2xl shadow-2xl flex flex-col overflow-hidden">
        <div className="flex items-center justify-between px-4 py-3 border-b border-white/[0.08] shrink-0">
          <div className="flex items-center gap-2">
            <SvgFolder className="w-5 h-5 text-amber-400" />
            <h2 className="text-sm sm:text-base font-semibold text-slate-100">
              Project Manager
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Project Manager"
            className="w-9 h-9 rounded-lg flex items-center justify-center text-slate-400 hover:text-white hover:bg-white/[0.08] cursor-pointer"
          >
            <SvgClose className="w-4 h-4" />
          </button>
        </div>

        {/* Active Project Import / Export Tools */}
        <div className="px-4 py-3 border-b border-white/[0.08] bg-[#0E121B] flex flex-wrap items-center justify-between gap-2 shrink-0">
          <span className="text-[11px] font-medium text-slate-400">
            Active Project File &amp; Audio
          </span>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={onOpenJson}
              className="h-9 px-3 rounded-lg bg-[#1A202E] hover:bg-[#232B3E] border border-white/[0.08] text-slate-200 flex items-center gap-1.5 text-xs font-medium cursor-pointer transition-colors"
            >
              <SvgJson className="w-4 h-4 text-slate-300" />
              <span>JSON Import / Export</span>
            </button>

            <button
              type="button"
              onClick={onExportWav}
              disabled={isExporting}
              className="h-9 px-3 rounded-lg bg-[#1A202E] hover:bg-[#232B3E] border border-emerald-500/30 text-emerald-300 flex items-center gap-1.5 text-xs font-medium cursor-pointer transition-colors disabled:opacity-50"
            >
              <SvgExportWav className="w-4 h-4 text-emerald-400" />
              <span>Export WAV</span>
            </button>

            <button
              type="button"
              onClick={onExportMp3}
              disabled={isExporting}
              className="h-9 px-3 rounded-lg bg-[#1A202E] hover:bg-[#232B3E] border border-sky-500/35 text-sky-300 flex items-center gap-1.5 text-xs font-medium cursor-pointer transition-colors disabled:opacity-50"
            >
              <SvgDownload className="w-4 h-4 text-sky-400" />
              <span>Download MP3</span>
            </button>
          </div>
        </div>

        {/* Sample Projects */}
        <div className="px-4 py-2.5 border-b border-white/[0.08] bg-[#101420] space-y-2 shrink-0">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-sky-300">
              Sample Projects
            </span>
            <span className="text-[10px] text-slate-400">
              Built-in demo arrangement
            </span>
          </div>
          {SAMPLE_PROJECTS.map((sample: SampleProjectEntry) => {
            const existsInList = projects.some((p) => p.id === sample.id);
            const isSampleActive = activeProjectId === sample.id;
            return (
              <div
                key={sample.id}
                className="flex items-center justify-between gap-2.5 px-3 py-2.5 rounded-xl bg-[#0B0E14] border border-sky-500/35"
              >
                <div className="min-w-0 space-y-0.5">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="px-1.5 py-0.5 rounded bg-sky-500/20 border border-sky-400/40 text-[9px] font-bold uppercase tracking-wider text-sky-300 shrink-0">
                      Sample
                    </span>
                    <div className="text-xs font-semibold text-slate-100 truncate">
                      {sample.name}
                    </div>
                  </div>
                  <div className="text-[11px] text-slate-400 font-mono-tabular truncate">
                    {sample.subtitle} · {sample.data.notes.length} notes
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    onLoadSampleProject(sample.data);
                    onClose();
                  }}
                  className="h-8 px-3 rounded-lg bg-sky-500/20 hover:bg-sky-500/30 border border-sky-400/40 text-sky-200 text-xs font-semibold shrink-0 cursor-pointer transition-colors"
                >
                  {isSampleActive
                    ? 'Reset Sample'
                    : existsInList
                      ? 'Reload Sample'
                      : 'Load Sample'}
                </button>
              </div>
            );
          })}
        </div>

        <form onSubmit={handleCreate} className="p-4 border-b border-white/[0.08] flex gap-2 shrink-0">
          <input
            type="text"
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            placeholder="New song title..."
            className="flex-1 h-10 px-3 rounded-lg bg-[#0B0E14] border border-white/[0.1] text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-amber-500"
          />
          <button
            type="submit"
            className="h-10 px-3.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-semibold flex items-center gap-1.5 shrink-0 cursor-pointer"
          >
            <SvgPlus className="w-4 h-4" />
            <span>New Project</span>
          </button>
        </form>

        <div className="flex-1 overflow-y-auto studio-scroll p-4 space-y-2.5">
          <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400 px-0.5">
            Saved Projects ({projects.length})
          </div>
          {projects.map((proj) => {
            const isActive = proj.id === activeProjectId;
            const isSampleProject = SAMPLE_PROJECTS.some((s) => s.id === proj.id);
            return (
              <div
                key={proj.id}
                className={`p-3 rounded-xl border transition-colors flex flex-col sm:flex-row sm:items-center gap-2.5 ${
                  isActive
                    ? 'bg-amber-500/10 border-amber-500/50'
                    : isSampleProject
                      ? 'bg-[#0B0E14] border-sky-500/30'
                      : 'bg-[#0B0E14] border-white/[0.08]'
                }`}
              >
                <div className="flex-1 min-w-0 space-y-1">
                  <div className="flex items-center gap-1.5 min-w-0">
                    {isSampleProject && (
                      <span className="px-1.5 py-0.5 rounded bg-sky-500/20 border border-sky-400/40 text-[9px] font-bold uppercase tracking-wider text-sky-300 shrink-0">
                        Sample Project
                      </span>
                    )}
                    <input
                      type="text"
                      value={proj.name}
                      onChange={(e) => onRenameProject(proj.id, e.target.value)}
                      aria-label="Project name"
                      className="flex-1 min-w-0 h-8 px-2 rounded-md bg-transparent hover:bg-[#1A202E] focus:bg-[#1A202E] text-xs font-semibold text-slate-100 focus:outline-none border border-transparent focus:border-amber-500/50"
                    />
                  </div>
                  <div className="flex items-center gap-2 px-2 text-[11px] text-slate-400 font-mono-tabular">
                    <span>{proj.bars} bars</span>
                    <span aria-hidden="true">·</span>
                    <span>{proj.bpm} BPM</span>
                    <span aria-hidden="true">·</span>
                    <span>{proj.notes.length} notes</span>
                  </div>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  {!isActive ? (
                    <button
                      type="button"
                      onClick={() => {
                        onSelectProject(proj.id);
                        onClose();
                      }}
                      className="h-9 px-3 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-semibold cursor-pointer"
                    >
                      Open
                    </button>
                  ) : (
                    <span className="px-2.5 py-1.5 text-[11px] font-semibold text-amber-300">
                      Active
                    </span>
                  )}

                  <button
                    type="button"
                    onClick={() => onDuplicateProject(proj.id)}
                    title="Duplicate project"
                    className="w-9 h-9 rounded-lg bg-[#1A202E] hover:bg-[#232B3E] text-slate-300 flex items-center justify-center cursor-pointer"
                  >
                    <SvgCopy className="w-4 h-4" />
                  </button>

                  {projects.length > 1 && (
                    <button
                      type="button"
                      onClick={() => onDeleteProject(proj.id)}
                      title="Delete project"
                      className="w-9 h-9 rounded-lg bg-[#1A202E] hover:bg-rose-500/20 text-slate-400 hover:text-rose-300 flex items-center justify-center cursor-pointer"
                    >
                      <SvgClear className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
