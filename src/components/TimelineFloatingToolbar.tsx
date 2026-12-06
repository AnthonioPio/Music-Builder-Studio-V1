import React from 'react';
import type { SelectSubMode, TimelineTool } from '../types/music';
import {
  SvgAddSelection,
  SvgClear,
  SvgCopy,
  SvgDraw,
  SvgErase,
  SvgMove,
  SvgPan,
  SvgPaste,
  SvgRedo,
  SvgSelect,
  SvgSelectAll,
  SvgSubtractSelection,
  SvgUndo,
  SvgZoomIn,
  SvgZoomOut,
} from './Icons';

interface TimelineFloatingToolbarProps {
  activeTool: TimelineTool;
  onChangeTool: (tool: TimelineTool) => void;
  selectSubMode: SelectSubMode;
  onChangeSelectSubMode: (mode: SelectSubMode) => void;
  onSelectAll: () => void;
  onZoomIn: () => void;
  onZoomOut: () => void;
  onCopy: () => void;
  onPaste: () => void;
  hasSelection: boolean;
  hasClipboard: boolean;
  onDeleteSelected: () => void;
  onUndo: () => void;
  onRedo: () => void;
  canUndo: boolean;
  canRedo: boolean;
}

export const TimelineFloatingToolbar: React.FC<TimelineFloatingToolbarProps> = ({
  activeTool,
  onChangeTool,
  selectSubMode,
  onChangeSelectSubMode,
  onSelectAll,
  onZoomIn,
  onZoomOut,
  onCopy,
  onPaste,
  hasSelection,
  hasClipboard,
  onDeleteSelected,
  onUndo,
  onRedo,
  canUndo,
  canRedo,
}) => {
  const toolButton = (
    tool: TimelineTool,
    title: string,
    icon: React.ReactNode,
  ) => {
    const active = activeTool === tool;
    return (
      <button
        type="button"
        onClick={() => onChangeTool(tool)}
        title={title}
        aria-label={title}
        aria-pressed={active}
        className={`w-7 h-7 sm:w-8 sm:h-8 rounded-lg flex items-center justify-center transition-colors shrink-0 cursor-pointer ${
          active
            ? 'bg-amber-500 text-slate-950 shadow-sm'
            : 'text-slate-300 hover:text-white hover:bg-white/[0.08]'
        }`}
      >
        {icon}
      </button>
    );
  };

  return (
    <div className="flex flex-wrap items-center gap-1 max-w-full">
      {/* Main Fixed Icon Toolbar */}
      <div
        role="toolbar"
        aria-label="Timeline Tools"
        className="flex items-center gap-0.5 p-0.5 rounded-lg bg-[#0B0E14] border border-white/[0.1] overflow-x-auto no-scrollbar max-w-full"
      >
        {toolButton('draw', 'Draw Note (D)', <SvgDraw className="w-4 h-4" />)}
        {toolButton('move', 'Move / Resize Note (M)', <SvgMove className="w-4 h-4" />)}
        {toolButton('erase', 'Erase Note (E)', <SvgErase className="w-4 h-4" />)}
        {toolButton('select', 'Select Notes (S)', <SvgSelect className="w-4 h-4" />)}
        {toolButton('pan', 'Pan Grid (H)', <SvgPan className="w-4 h-4" />)}

        <div className="w-px h-5 bg-white/[0.1] mx-0.5 shrink-0" aria-hidden="true" />

        <button
          type="button"
          onClick={onUndo}
          disabled={!canUndo}
          title="Undo (Ctrl+Z)"
          aria-label="Undo"
          className="w-7 h-7 sm:w-8 sm:h-8 rounded-lg flex items-center justify-center text-slate-300 hover:text-white hover:bg-white/[0.08] disabled:opacity-35 disabled:pointer-events-none shrink-0 cursor-pointer"
        >
          <SvgUndo className="w-4 h-4" />
        </button>

        <button
          type="button"
          onClick={onRedo}
          disabled={!canRedo}
          title="Redo (Ctrl+Y)"
          aria-label="Redo"
          className="w-7 h-7 sm:w-8 sm:h-8 rounded-lg flex items-center justify-center text-slate-300 hover:text-white hover:bg-white/[0.08] disabled:opacity-35 disabled:pointer-events-none shrink-0 cursor-pointer"
        >
          <SvgRedo className="w-4 h-4" />
        </button>

        <div className="w-px h-5 bg-white/[0.1] mx-0.5 shrink-0" aria-hidden="true" />

        <button
          type="button"
          onClick={onZoomOut}
          title="Zoom Out Horizontal (-)"
          aria-label="Zoom Out Horizontal"
          className="w-7 h-7 sm:w-8 sm:h-8 rounded-lg flex items-center justify-center text-slate-300 hover:text-white hover:bg-white/[0.08] shrink-0 cursor-pointer"
        >
          <SvgZoomOut className="w-4 h-4" />
        </button>

        <button
          type="button"
          onClick={onZoomIn}
          title="Zoom In Horizontal (+)"
          aria-label="Zoom In Horizontal"
          className="w-7 h-7 sm:w-8 sm:h-8 rounded-lg flex items-center justify-center text-slate-300 hover:text-white hover:bg-white/[0.08] shrink-0 cursor-pointer"
        >
          <SvgZoomIn className="w-4 h-4" />
        </button>

        <div className="w-px h-5 bg-white/[0.1] mx-0.5 shrink-0" aria-hidden="true" />

        <button
          type="button"
          onClick={onCopy}
          disabled={!hasSelection}
          title="Copy Selected Notes (Ctrl+C)"
          aria-label="Copy Selected Notes"
          className="w-7 h-7 sm:w-8 sm:h-8 rounded-lg flex items-center justify-center text-slate-300 hover:text-white hover:bg-white/[0.08] disabled:opacity-35 disabled:pointer-events-none shrink-0 cursor-pointer"
        >
          <SvgCopy className="w-4 h-4" />
        </button>

        <button
          type="button"
          onClick={onPaste}
          disabled={!hasClipboard}
          title="Paste Notes at Ruler (Ctrl+V)"
          aria-label="Paste Notes at Ruler"
          className="w-7 h-7 sm:w-8 sm:h-8 rounded-lg flex items-center justify-center text-slate-300 hover:text-white hover:bg-white/[0.08] disabled:opacity-35 disabled:pointer-events-none shrink-0 cursor-pointer"
        >
          <SvgPaste className="w-4 h-4" />
        </button>
      </div>

      {/* Contextual Select Sub-Toolbar (All, Add, Subtract, Delete) */}
      {activeTool === 'select' && (
        <div className="flex items-center gap-0.5 p-0.5 rounded-lg bg-[#0B0E14] border border-sky-400/30">
          <button
            type="button"
            onClick={onSelectAll}
            title="Select All Visible Notes (Ctrl+A)"
            aria-label="Select All Visible Notes"
            className="w-7 h-7 sm:w-8 sm:h-8 rounded-md flex items-center justify-center text-slate-200 hover:text-white hover:bg-white/[0.08] cursor-pointer"
          >
            <SvgSelectAll className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={() =>
              onChangeSelectSubMode(selectSubMode === 'add' ? 'replace' : 'add')
            }
            title="Add to Selection (Shift+Drag)"
            aria-label="Add to Selection"
            aria-pressed={selectSubMode === 'add'}
            className={`w-7 h-7 sm:w-8 sm:h-8 rounded-md flex items-center justify-center cursor-pointer transition-colors ${
              selectSubMode === 'add'
                ? 'bg-sky-500 text-slate-950'
                : 'text-slate-300 hover:text-white hover:bg-white/[0.08]'
            }`}
          >
            <SvgAddSelection className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={() =>
              onChangeSelectSubMode(selectSubMode === 'subtract' ? 'replace' : 'subtract')
            }
            title="Subtract from Selection (Alt+Drag)"
            aria-label="Subtract from Selection"
            aria-pressed={selectSubMode === 'subtract'}
            className={`w-7 h-7 sm:w-8 sm:h-8 rounded-md flex items-center justify-center cursor-pointer transition-colors ${
              selectSubMode === 'subtract'
                ? 'bg-rose-400 text-slate-950'
                : 'text-slate-300 hover:text-white hover:bg-white/[0.08]'
            }`}
          >
            <SvgSubtractSelection className="w-3.5 h-3.5" />
          </button>

          {hasSelection && (
            <button
              type="button"
              onClick={onDeleteSelected}
              title="Delete Selected (Del)"
              aria-label="Delete Selected"
              className="w-7 h-7 sm:w-8 sm:h-8 rounded-md flex items-center justify-center text-rose-300 hover:bg-rose-500/20 cursor-pointer"
            >
              <SvgClear className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      )}
    </div>
  );
};
