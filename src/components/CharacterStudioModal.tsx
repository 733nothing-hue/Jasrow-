import React, { useState, useEffect } from 'react';
import {
  X,
  UserCheck,
  Plus,
  Trash2,
  Copy,
  Check,
  Download,
  Lock,
  Upload,
  Sparkles,
  RefreshCw,
} from 'lucide-react';
import { Project } from '../types/video';
import {
  applyCharacterToClip,
  auditProjectCharacterConsistency,
  CharacterIdentitySheet,
  compileCharacterShotPrompt,
  duplicateCharacterSheet,
  exportCharacterBibleMarkdown,
  loadCharactersLocal,
  saveCharactersLocal,
  scoreCharacterConsistency,
} from '../core/characterStudio';
import {
  deleteCharacterFromVault,
  listCharactersFromVault,
  saveCharacterToVault,
} from '../core/persistentMemory';
import { compressImageFileToDataUrl } from '../core/imageDirector';

interface CharacterStudioModalProps {
  isOpen: boolean;
  onClose: () => void;
  project: Project;
  onUpdateProject: (partial: Partial<Project>) => void;
}

export const CharacterStudioModal: React.FC<CharacterStudioModalProps> = ({
  isOpen,
  onClose,
  project,
  onUpdateProject,
}) => {
  const [characters, setCharacters] = useState<CharacterIdentitySheet[]>(() => loadCharactersLocal());
  const [selectedId, setSelectedId] = useState<string>(() => characters[0]?.id || '');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [statusNote, setStatusNote] = useState<string | null>(null);
  const [newHex, setNewHex] = useState('#38bdf8');
  const [testAction, setTestAction] = useState('Standing heroically in moonlit rain, wind moving cloak');

  useEffect(() => {
    if (!isOpen) return;
    let active = true;
    listCharactersFromVault<CharacterIdentitySheet>().then((vaultChars) => {
      if (!active) return;
      if (vaultChars.length > 0) {
        setCharacters(vaultChars);
        saveCharactersLocal(vaultChars);
        setSelectedId((prev) => (vaultChars.some((c) => c.id === prev) ? prev : vaultChars[0].id));
      } else {
        // Seed defaults into IndexedDB vault once
        const initial = loadCharactersLocal();
        initial.forEach((c) => saveCharacterToVault(c).catch(() => {}));
      }
    });

    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      active = false;
      window.removeEventListener('keydown', onKey);
    };
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const selected = characters.find((c) => c.id === selectedId) || characters[0];
  const report = selected ? scoreCharacterConsistency(selected) : null;
  const projectAudit = auditProjectCharacterConsistency(project.videoClips);

  const flashNote = (msg: string) => {
    setStatusNote(msg);
    window.setTimeout(() => setStatusNote(null), 2200);
  };

  const persistList = (next: CharacterIdentitySheet[], changed?: CharacterIdentitySheet) => {
    setCharacters(next);
    saveCharactersLocal(next);
    if (changed) saveCharacterToVault(changed).catch(() => {});
  };

  const updateSelected = (partial: Partial<CharacterIdentitySheet>) => {
    if (!selected) return;
    const updated: CharacterIdentitySheet = {
      ...selected,
      ...partial,
      updatedAt: Date.now(),
    };
    persistList(
      characters.map((c) => (c.id === selected.id ? updated : c)),
      updated
    );
  };

  const handleAddCharacter = () => {
    const now = Date.now();
    const fresh: CharacterIdentitySheet = {
      id: `char_${now}`,
      name: 'New Character',
      role: 'Supporting Hero',
      archetype: 'Original Character',
      seed: Math.floor(100000 + Math.random() * 899999),
      artStyle: '2d_anime_cel',
      hairAndFace: 'Describe exact hairstyle, hair color, face shape, and distinguishing marks',
      eyes: 'Exact eye color and shape',
      outfit: 'Locked signature outfit, fabric textures, accessories, and footwear',
      propsAndWeapons: 'Signature prop or weapon',
      bodyBuild: 'Proportions and posture',
      personalityVibe: 'Core expression and mood',
      colorPalette: ['#0f172a', '#38bdf8', '#fbbf24'],
      negativeRules: 'No costume drift, no changed hair color, no extra limbs, no text or watermarks',
      createdAt: now,
      updatedAt: now,
    };
    persistList([...characters, fresh], fresh);
    setSelectedId(fresh.id);
    flashNote('New character added to permanent vault');
  };

  const handleDuplicateSelected = () => {
    if (!selected) return;
    const variant = duplicateCharacterSheet(selected, 'Alt Outfit');
    persistList([...characters, variant], variant);
    setSelectedId(variant.id);
    flashNote(`Created variant of ${selected.name} with same seed`);
  };

  const handleDeleteSelected = () => {
    if (!selected || characters.length <= 1) return;
    const next = characters.filter((c) => c.id !== selected.id);
    setCharacters(next);
    saveCharactersLocal(next);
    deleteCharacterFromVault(selected.id).catch(() => {});
    setSelectedId(next[0].id);
    flashNote(`Removed ${selected.name}`);
  };

  const handlePortraitUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !selected) return;
    compressImageFileToDataUrl(file, 768, 0.82)
      .then((res) => {
        updateSelected({ referenceImageData: res.dataUrl });
        flashNote('Reference portrait saved to permanent vault');
      })
      .catch(() => flashNote('Could not read image file'));
    e.target.value = '';
  };

  const handleAddColor = () => {
    if (!selected) return;
    if (selected.colorPalette.includes(newHex) || selected.colorPalette.length >= 6) return;
    updateSelected({ colorPalette: [...selected.colorPalette, newHex] });
  };

  const handleRemoveColor = (hex: string) => {
    if (!selected || selected.colorPalette.length <= 1) return;
    updateSelected({ colorPalette: selected.colorPalette.filter((c) => c !== hex) });
  };

  const handleCopyPrompt = () => {
    if (!selected) return;
    const prompt = compileCharacterShotPrompt(selected, testAction, {
      aspectRatio: project.aspectRatio,
    });
    navigator.clipboard?.writeText(prompt).catch(() => {});
    setCopiedKey('prompt');
    window.setTimeout(() => setCopiedKey(null), 1800);
  };

  const handleDownloadBible = () => {
    if (!selected) return;
    const md = exportCharacterBibleMarkdown(selected);
    const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${selected.name.toLowerCase().replace(/[^a-z0-9]+/g, '_')}_character_bible.md`;
    a.click();
    URL.revokeObjectURL(url);
    flashNote('Downloaded Character Bible (.md)');
  };

  const handleApplyToSelectedClip = () => {
    if (!selected) return;
    const targetId = project.selectedClipId || project.videoClips[0]?.id;
    if (!targetId) return;
    const updated = project.videoClips.map((c) =>
      c.id === targetId ? applyCharacterToClip(c, selected, project.aspectRatio) : c
    );
    onUpdateProject({ videoClips: updated });
    flashNote(`Locked ${selected.name} onto active shot`);
  };

  const handleApplyToAllClips = () => {
    if (!selected) return;
    const updated = project.videoClips.map((c) =>
      applyCharacterToClip(c, selected, project.aspectRatio)
    );
    onUpdateProject({ videoClips: updated });
    flashNote(`Locked ${selected.name} onto all ${updated.length} shots`);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/85 backdrop-blur-sm select-none">
      <div className="w-full max-w-5xl bg-neutral-900 border border-neutral-800 rounded-xl shadow-2xl flex flex-col h-[86vh] overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-neutral-800 bg-neutral-900/95">
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 rounded-lg bg-gradient-to-tr from-sky-600 to-indigo-600 flex items-center justify-center text-white">
              <UserCheck className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-white">Consistent Character Studio</h3>
              <p className="text-xs text-neutral-400">
                Lock face, outfit, palette & seed permanently so every shot looks like the same character
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3">
            {statusNote && (
              <span className="text-xs font-medium text-emerald-400">{statusNote}</span>
            )}
            <button
              onClick={onClose}
              className="p-1.5 text-neutral-400 hover:text-white rounded-lg hover:bg-neutral-800 transition-colors"
              aria-label="Close"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 flex min-h-0 overflow-hidden">
          {/* Left Character Roster */}
          <div className="w-64 border-r border-neutral-800 bg-neutral-950/60 p-3 flex flex-col gap-2 overflow-y-auto shrink-0">
            <button
              onClick={handleAddCharacter}
              className="w-full flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold bg-indigo-600 hover:bg-indigo-500 text-white rounded-lg transition-colors mb-1"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>New Character</span>
            </button>

            {characters.map((c) => {
              const r = scoreCharacterConsistency(c);
              const isSel = c.id === selected?.id;
              return (
                <button
                  key={c.id}
                  onClick={() => setSelectedId(c.id)}
                  className={`w-full text-left p-2.5 rounded-lg border transition-colors ${
                    isSel
                      ? 'bg-neutral-800 border-indigo-500/60 text-white'
                      : 'bg-neutral-900/70 border-neutral-800 text-neutral-300 hover:border-neutral-700'
                  }`}
                >
                  <div className="flex items-center gap-2.5">
                    {c.referenceImageData ? (
                      <img
                        src={c.referenceImageData}
                        alt={c.name}
                        className="w-9 h-9 rounded-md object-cover border border-neutral-700 shrink-0"
                      />
                    ) : (
                      <div
                        className="w-9 h-9 rounded-md border border-neutral-700 flex items-center justify-center text-xs font-bold text-white shrink-0"
                        style={{ backgroundColor: c.colorPalette[0] || '#1e293b' }}
                      >
                        {c.name.slice(0, 2).toUpperCase()}
                      </div>
                    )}
                    <div className="min-w-0">
                      <div className="text-xs font-bold truncate">{c.name}</div>
                      <div className="text-[10px] text-neutral-400 truncate">
                        {r.score}% {r.label} · #{c.seed}
                      </div>
                    </div>
                  </div>
                </button>
              );
            })}
          </div>

          {/* Right Identity Editor */}
          {selected && report && (
            <div className="flex-1 overflow-y-auto p-6 space-y-5">
              {/* Top Row: Portrait + Meta + Consistency Score */}
              <div className="flex flex-wrap items-start gap-4 p-4 rounded-xl bg-neutral-950 border border-neutral-800">
                <label className="w-24 h-24 rounded-lg border-2 border-dashed border-neutral-700 hover:border-indigo-500/60 flex flex-col items-center justify-center overflow-hidden cursor-pointer bg-neutral-900 shrink-0 text-center">
                  {selected.referenceImageData ? (
                    <img
                      src={selected.referenceImageData}
                      alt={selected.name}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <>
                      <Upload className="w-5 h-5 text-neutral-500 mb-1" />
                      <span className="text-[10px] text-neutral-400 px-1">Add Portrait</span>
                    </>
                  )}
                  <input type="file" accept="image/*" onChange={handlePortraitUpload} className="hidden" />
                </label>

                <div className="flex-1 min-w-[220px] grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="text-[10px] uppercase tracking-wider text-neutral-500 block mb-1">Character Name</label>
                    <input
                      value={selected.name}
                      onChange={(e) => updateSelected({ name: e.target.value })}
                      className="w-full px-2.5 py-1.5 text-xs bg-neutral-900 border border-neutral-700 rounded-md text-white focus:outline-none focus:border-indigo-500"
                    />
                  </div>
                  <div>
                    <label className="text-[10px] uppercase tracking-wider text-neutral-500 block mb-1">Role / Title</label>
                    <input
                      value={selected.role}
                      onChange={(e) => updateSelected({ role: e.target.value })}
                      className="w-full px-2.5 py-1.5 text-xs bg-neutral-900 border border-neutral-700 rounded-md text-white focus:outline-none focus:border-indigo-500"
                    />
                  </div>
                  <div>
                    <label className="text-[10px] uppercase tracking-wider text-neutral-500 block mb-1">Locked Identity Seed</label>
                    <div className="flex items-center gap-1.5">
                      <input
                        type="number"
                        value={selected.seed}
                        onChange={(e) => updateSelected({ seed: Number(e.target.value) || 1 })}
                        className="w-full px-2.5 py-1.5 text-xs font-mono bg-neutral-900 border border-neutral-700 rounded-md text-white focus:outline-none focus:border-indigo-500"
                      />
                      <button
                        onClick={() => updateSelected({ seed: Math.floor(100000 + Math.random() * 899999) })}
                        className="p-1.5 bg-neutral-800 hover:bg-neutral-700 rounded-md text-neutral-300"
                        title="Roll new seed"
                      >
                        <RefreshCw className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                  <div>
                    <label className="text-[10px] uppercase tracking-wider text-neutral-500 block mb-1">Art Style Lock</label>
                    <select
                      value={selected.artStyle}
                      onChange={(e) => updateSelected({ artStyle: e.target.value as CharacterIdentitySheet['artStyle'] })}
                      className="w-full px-2.5 py-1.5 text-xs bg-neutral-900 border border-neutral-700 rounded-md text-white focus:outline-none focus:border-indigo-500"
                    >
                      <option value="2d_anime_cel">2D Anime Cel-Shaded</option>
                      <option value="sakuga_dark_fantasy">Sakuga Dark Fantasy</option>
                      <option value="3d_stylized">3D Stylized Anime</option>
                      <option value="cinematic_photoreal">Cinematic Photoreal</option>
                    </select>
                  </div>
                </div>

                {/* Score Box */}
                <div className="w-36 p-3 rounded-lg bg-neutral-900 border border-neutral-800 text-center shrink-0">
                  <div className="text-[10px] uppercase tracking-wider text-neutral-500">Consistency</div>
                  <div
                    className={`text-2xl font-extrabold font-mono mt-0.5 ${
                      report.score >= 85
                        ? 'text-emerald-400'
                        : report.score >= 65
                        ? 'text-sky-400'
                        : 'text-amber-400'
                    }`}
                  >
                    {report.score}%
                  </div>
                  <div className="text-[10px] font-semibold text-neutral-300">{report.label}</div>
                  {characters.length > 1 && (
                    <button
                      onClick={handleDeleteSelected}
                      className="mt-2 inline-flex items-center gap-1 text-[10px] text-rose-400 hover:text-rose-300"
                    >
                      <Trash2 className="w-3 h-3" />
                      <span>Delete</span>
                    </button>
                  )}
                </div>
              </div>

              {/* Action Strip */}
              <div className="flex flex-wrap items-center gap-2">
                <button
                  onClick={handleApplyToSelectedClip}
                  className="flex items-center gap-1.5 px-3 py-2 text-xs font-semibold bg-indigo-600 hover:bg-indigo-500 text-white rounded-lg transition-colors"
                >
                  <Lock className="w-3.5 h-3.5" />
                  <span>Lock on Selected Clip</span>
                </button>
                <button
                  onClick={handleApplyToAllClips}
                  className="flex items-center gap-1.5 px-3 py-2 text-xs font-semibold bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg transition-colors"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>Lock on All {project.videoClips.length} Clips</span>
                </button>
                <button
                  onClick={handleDuplicateSelected}
                  className="flex items-center gap-1.5 px-3 py-2 text-xs font-medium bg-neutral-800 hover:bg-neutral-700 text-neutral-200 border border-neutral-700 rounded-lg transition-colors"
                  title="Clone character with same locked seed for outfit/age variants"
                >
                  <Copy className="w-3.5 h-3.5" />
                  <span>Duplicate Variant</span>
                </button>
                <button
                  onClick={handleDownloadBible}
                  className="flex items-center gap-1.5 px-3 py-2 text-xs font-medium bg-neutral-800 hover:bg-neutral-700 text-neutral-200 border border-neutral-700 rounded-lg transition-colors"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Export Bible (.md)</span>
                </button>
                <div className="ml-auto text-[11px] font-mono text-neutral-400">
                  Timeline lock:{' '}
                  <span className={projectAudit.coveragePercent === 100 ? 'text-emerald-400 font-bold' : 'text-amber-300 font-bold'}>
                    {projectAudit.lockedClips}/{projectAudit.totalClips} ({projectAudit.coveragePercent}%)
                  </span>
                </div>
              </div>

              {/* Identity Traits Grid */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                <div>
                  <label className="text-[10px] uppercase tracking-wider text-neutral-500 block mb-1">Hair & Face (Locked)</label>
                  <textarea
                    rows={2}
                    value={selected.hairAndFace}
                    onChange={(e) => updateSelected({ hairAndFace: e.target.value })}
                    className="w-full p-2.5 bg-neutral-950 border border-neutral-800 rounded-lg text-neutral-100 focus:outline-none focus:border-indigo-500"
                  />
                </div>
                <div>
                  <label className="text-[10px] uppercase tracking-wider text-neutral-500 block mb-1">Eyes & Expression</label>
                  <textarea
                    rows={2}
                    value={selected.eyes}
                    onChange={(e) => updateSelected({ eyes: e.target.value })}
                    className="w-full p-2.5 bg-neutral-950 border border-neutral-800 rounded-lg text-neutral-100 focus:outline-none focus:border-indigo-500"
                  />
                </div>
                <div>
                  <label className="text-[10px] uppercase tracking-wider text-neutral-500 block mb-1">Outfit & Costume</label>
                  <textarea
                    rows={2}
                    value={selected.outfit}
                    onChange={(e) => updateSelected({ outfit: e.target.value })}
                    className="w-full p-2.5 bg-neutral-950 border border-neutral-800 rounded-lg text-neutral-100 focus:outline-none focus:border-indigo-500"
                  />
                </div>
                <div>
                  <label className="text-[10px] uppercase tracking-wider text-neutral-500 block mb-1">Weapons & Props</label>
                  <textarea
                    rows={2}
                    value={selected.propsAndWeapons}
                    onChange={(e) => updateSelected({ propsAndWeapons: e.target.value })}
                    className="w-full p-2.5 bg-neutral-950 border border-neutral-800 rounded-lg text-neutral-100 focus:outline-none focus:border-indigo-500"
                  />
                </div>
              </div>

              {/* Palette & Negative Rules */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                <div className="p-3 rounded-lg bg-neutral-950 border border-neutral-800 space-y-2">
                  <label className="text-[10px] uppercase tracking-wider text-neutral-500 block">Locked Color Palette</label>
                  <div className="flex flex-wrap items-center gap-2">
                    {selected.colorPalette.map((hex) => (
                      <button
                        key={hex}
                        onClick={() => handleRemoveColor(hex)}
                        className="flex items-center gap-1.5 px-2 py-1 rounded border border-neutral-700 bg-neutral-900 hover:border-rose-500/60 font-mono text-[10px] text-neutral-200"
                        title="Click to remove color"
                      >
                        <span className="w-3 h-3 rounded-sm border border-neutral-600" style={{ backgroundColor: hex }} />
                        <span>{hex}</span>
                      </button>
                    ))}
                    <div className="flex items-center gap-1">
                      <input
                        type="color"
                        value={newHex}
                        onChange={(e) => setNewHex(e.target.value)}
                        className="w-6 h-6 rounded bg-transparent border-0 cursor-pointer"
                      />
                      <button
                        onClick={handleAddColor}
                        className="px-2 py-1 rounded bg-neutral-800 hover:bg-neutral-700 text-[10px] font-semibold text-white"
                      >
                        + Add
                      </button>
                    </div>
                  </div>
                </div>
                <div>
                  <label className="text-[10px] uppercase tracking-wider text-neutral-500 block mb-1">Anti-Drift Negative Rules</label>
                  <textarea
                    rows={2}
                    value={selected.negativeRules}
                    onChange={(e) => updateSelected({ negativeRules: e.target.value })}
                    className="w-full p-2.5 bg-neutral-950 border border-neutral-800 rounded-lg text-neutral-100 focus:outline-none focus:border-indigo-500"
                  />
                </div>
              </div>

              {/* Shot Prompt Compiler */}
              <div className="p-4 rounded-xl bg-neutral-950 border border-neutral-800 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-white">Consistent Shot Prompt Compiler</span>
                  <button
                    onClick={handleCopyPrompt}
                    className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-neutral-800 hover:bg-neutral-700 text-white rounded-lg transition-colors"
                  >
                    {copiedKey === 'prompt' ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{copiedKey === 'prompt' ? 'Copied' : 'Copy Shot Prompt'}</span>
                  </button>
                </div>
                <input
                  value={testAction}
                  onChange={(e) => setTestAction(e.target.value)}
                  placeholder="Describe the shot action..."
                  className="w-full px-3 py-2 text-xs bg-neutral-900 border border-neutral-700 rounded-lg text-white focus:outline-none focus:border-indigo-500"
                />
                <div className="p-2.5 rounded-lg bg-black/60 border border-neutral-800 text-[11px] font-mono text-neutral-300 leading-relaxed max-h-24 overflow-y-auto">
                  {compileCharacterShotPrompt(selected, testAction, { aspectRatio: project.aspectRatio })}
                </div>
                {report.missing.length > 0 && (
                  <div className="text-[11px] text-amber-400">
                    Tip to reach 100% Lock: add {report.missing.join(', ')}.
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
