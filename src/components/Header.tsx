import React from 'react';
import {
  Film,
  Sparkles,
  Download,
  FolderOpen,
  Plus,
  Wand2,
  ListTodo,
  Cpu,
  Save,
  Blocks,
  Image as ImageIcon,
  Flame,
  UserCheck,
  Database,
  TrendingUp,
} from 'lucide-react';

interface HeaderProps {
  projectName: string;
  resolutionCategory: string;
  duration: number;
  lastSavedAt: number | null;
  hasUnsavedChanges: boolean;
  isGeneratingTrailer: boolean;
  onSaveNow: () => void;
  onQuickKrishnaTrailer: () => void;
  onOpenAIHubModal: () => void;
  onOpenPromptModal: () => void;
  onOpenExportModal: () => void;
  onOpenMediaModal: () => void;
  onOpenImageStudioModal: () => void;
  onOpenSakugaModal: () => void;
  onOpenCharacterModal: () => void;
  onOpenVaultModal: () => void;
  onOpenEvolutionModal: () => void;
  onOpenJobsModal: () => void;
  onNewProject: () => void;
  evolutionLevel: number;
}

function formatSavedTime(ts: number): string {
  const d = new Date(ts);
  return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
}

export const Header: React.FC<HeaderProps> = React.memo(({
  projectName,
  resolutionCategory,
  duration,
  lastSavedAt,
  hasUnsavedChanges,
  isGeneratingTrailer,
  onSaveNow,
  onQuickKrishnaTrailer,
  onOpenAIHubModal,
  onOpenPromptModal,
  onOpenExportModal,
  onOpenMediaModal,
  onOpenImageStudioModal,
  onOpenSakugaModal,
  onOpenCharacterModal,
  onOpenVaultModal,
  onOpenEvolutionModal,
  onOpenJobsModal,
  onNewProject,
  evolutionLevel,
}) => {
  const saveLabel = lastSavedAt
    ? hasUnsavedChanges
      ? `Unsaved · Last ${formatSavedTime(lastSavedAt)}`
      : `Auto-saved ${formatSavedTime(lastSavedAt)}`
    : 'Auto-save 30s';

  return (
    <header className="flex items-center justify-between gap-4 px-5 py-2.5 border-b border-neutral-800 bg-neutral-900/95 backdrop-blur-md shrink-0 z-30">
      {/* Zone 1: Wordmark & Engine */}
      <div className="flex items-center gap-3 shrink-0">
        <a
          href="/"
          className="flex items-center gap-2.5 text-base font-bold tracking-tight text-white hover:opacity-90 transition-opacity whitespace-nowrap shrink-0"
        >
          <div className="w-8 h-8 rounded-lg bg-gradient-to-tr from-indigo-600 via-violet-600 to-amber-500 flex items-center justify-center shadow-lg shadow-indigo-500/20">
            <Film className="w-4 h-4 text-white" />
          </div>
          <div className="flex flex-col">
            <span className="text-sm font-extrabold tracking-wider leading-none text-white">
              JARSOW
            </span>
            <span className="text-[10px] font-medium text-neutral-400 leading-tight">
              AI Animation Studio
            </span>
          </div>
        </a>

        <button
          onClick={onOpenJobsModal}
          className="hidden 2xl:flex items-center gap-1.5 px-2.5 py-1 text-xs text-neutral-300 bg-neutral-800/80 hover:bg-neutral-800 rounded-md border border-neutral-700/60 transition-colors whitespace-nowrap"
          title="Click to view JARSOW Job Manager & Model Registry"
        >
          <Cpu className="w-3.5 h-3.5 text-amber-400 shrink-0" />
          <span>Engine: Procedural Canvas</span>
        </button>
      </div>

      {/* Zone 2: Project Actions & Auto-Save Status */}
      <nav className="hidden md:flex items-center gap-2.5 text-xs font-medium text-neutral-400 min-w-0">
        <button
          onClick={onNewProject}
          className="flex items-center gap-1 hover:text-white transition-colors whitespace-nowrap shrink-0"
          title="Start a new project (auto-checkpoints current timeline first)"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>New</span>
        </button>
        <button
          onClick={onOpenMediaModal}
          className="flex items-center gap-1 hover:text-white transition-colors whitespace-nowrap shrink-0"
        >
          <FolderOpen className="w-3.5 h-3.5" />
          <span>Media</span>
        </button>
        <button
          onClick={onOpenImageStudioModal}
          className="flex items-center gap-1 hover:text-white transition-colors whitespace-nowrap shrink-0"
          title="Built-In Free AI Art Studio: generate anime & cinematic keyframes with no API key"
        >
          <ImageIcon className="w-3.5 h-3.5 text-emerald-400" />
          <span>AI Art</span>
        </button>
        <button
          onClick={onOpenSakugaModal}
          className="flex items-center gap-1 hover:text-white transition-colors whitespace-nowrap shrink-0"
          title="Sakuga Artist System, 26,100 frames/3h Governor & Roadmap"
        >
          <Flame className="w-3.5 h-3.5 text-orange-400" />
          <span>Sakuga</span>
        </button>
        <button
          onClick={onOpenCharacterModal}
          className="flex items-center gap-1 hover:text-white transition-colors whitespace-nowrap shrink-0"
          title="Consistent Character Studio: locked identity sheets & seeds"
        >
          <UserCheck className="w-3.5 h-3.5 text-sky-400" />
          <span>Chars</span>
        </button>
        <button
          onClick={onOpenVaultModal}
          className="flex items-center gap-1 hover:text-white transition-colors whitespace-nowrap shrink-0"
          title="No-Forgetting Memory Vault & Background Permissions"
        >
          <Database className="w-3.5 h-3.5 text-emerald-400" />
          <span>Vault</span>
        </button>
        <button
          onClick={onOpenEvolutionModal}
          className="flex items-center gap-1 hover:text-white transition-colors whitespace-nowrap shrink-0"
          title={`Independent 24-Hour Upgrade Engine (Studio Level ${evolutionLevel})`}
        >
          <TrendingUp className="w-3.5 h-3.5 text-amber-400" />
          <span>Lv.{evolutionLevel}</span>
        </button>
        <button
          onClick={onOpenJobsModal}
          className="flex items-center gap-1 hover:text-white transition-colors whitespace-nowrap shrink-0"
        >
          <ListTodo className="w-3.5 h-3.5 text-indigo-400" />
          <span>Jobs</span>
        </button>
        <span className="text-neutral-700 hidden 2xl:inline">·</span>
        <span className="text-neutral-200 font-semibold truncate max-w-[160px] hidden 2xl:inline" title={projectName}>
          {projectName}
        </span>
        <span className="text-neutral-700 hidden lg:inline">·</span>
        <span className="font-mono tabular-nums text-neutral-400 shrink-0 hidden lg:inline" title={projectName}>
          {resolutionCategory} · {duration}s
        </span>
        <button
          onClick={onSaveNow}
          className={`hidden lg:flex items-center gap-1 px-2 py-1 rounded transition-colors whitespace-nowrap shrink-0 ${
            hasUnsavedChanges
              ? 'text-amber-300 hover:bg-neutral-800'
              : 'text-emerald-400 hover:bg-neutral-800'
          }`}
          title="Save project now (Ctrl+S). Auto-saves every 30s to localStorage and IndexedDB Vault."
        >
          <Save className="w-3.5 h-3.5" />
          <span className="tabular-nums">{saveLabel}</span>
        </button>
      </nav>

      {/* Zone 3: Primary Actions */}
      <div className="flex items-center gap-2 shrink-0">
        <button
          onClick={onOpenAIHubModal}
          className="hidden sm:flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-sky-200 bg-neutral-800 hover:bg-neutral-700 border border-neutral-700 rounded-lg transition-colors whitespace-nowrap shrink-0"
          title="Plug in Gemini, ChatGPT, and Claude together"
        >
          <Blocks className="w-3.5 h-3.5 text-sky-400" />
          <span>AI Hub</span>
        </button>

        <button
          onClick={onQuickKrishnaTrailer}
          disabled={isGeneratingTrailer}
          className="hidden sm:flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-amber-100 bg-amber-600/25 hover:bg-amber-600/40 border border-amber-500/40 rounded-lg transition-colors whitespace-nowrap shrink-0 disabled:opacity-50"
          title="Generate a 60-second Shree Krishna cel-shaded anime trailer in 1 click"
        >
          <Sparkles className="w-3.5 h-3.5 text-amber-300" />
          <span>{isGeneratingTrailer ? 'Building 60s...' : '60s Krishna Anime'}</span>
        </button>

        <button
          onClick={onOpenPromptModal}
          className="flex items-center gap-2 px-3.5 py-2 text-xs font-semibold text-white bg-gradient-to-r from-violet-600 to-indigo-600 hover:from-violet-500 hover:to-indigo-500 rounded-lg shadow-sm transition-all whitespace-nowrap shrink-0"
          title="Open Storyboard & Text-to-Video Studio"
        >
          <Wand2 className="w-3.5 h-3.5 text-violet-200" />
          <span>AI Create</span>
        </button>

        <button
          onClick={onOpenExportModal}
          className="flex items-center gap-2 px-3.5 py-2 text-xs font-semibold text-neutral-900 bg-white hover:bg-neutral-100 rounded-lg shadow-sm transition-colors whitespace-nowrap shrink-0"
          title="Export high resolution video (1080p, 4K UHD)"
        >
          <Download className="w-3.5 h-3.5 text-neutral-900" />
          <span>Export</span>
        </button>
      </div>
    </header>
  );
});
