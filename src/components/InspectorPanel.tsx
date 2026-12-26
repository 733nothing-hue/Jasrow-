import React, { useState } from 'react';
import {
  Sliders,
  Sparkles,
  Zap,
  Camera,
  Layers,
  Palette,
  Volume2,
  Type,
  Gauge,
  Key,
  ShieldCheck,
  RotateCw,
  Eye,
  Trash2,
  Plus,
  Image as ImageIcon,
  Upload,
  UserCheck,
  Lock,
} from 'lucide-react';
import {
  Project,
  VideoClip,
  TextOverlayClip,
  AudioClip,
  EffectOverlayClip,
  ColorGradePreset,
  TransitionType,
  VideoStyle,
  GeneratorType,
  ImageAtmosphereType,
} from '../types/video';
import {
  CAMERA_MOTION_PRESETS,
  CameraMotionPresetId,
  compressImageFileToDataUrl,
  getCameraMotionPreset,
  IMAGE_ATMOSPHERE_OPTIONS,
  inferAtmosphereForClip,
} from '../core/imageDirector';

import {
  applyCharacterToClip,
  detectLockedCharacterName,
  loadCharactersLocal,
} from '../core/characterStudio';

interface InspectorPanelProps {
  project: Project;
  onUpdateProject: (partial: Partial<Project>) => void;
  onOpenImageStudio?: () => void;
  onOpenCharacterModal?: () => void;
}

export const InspectorPanel: React.FC<InspectorPanelProps> = React.memo(({
  project,
  onUpdateProject,
  onOpenImageStudio,
  onOpenCharacterModal,
}) => {
  const [activeTab, setActiveTab] = useState<'transform' | 'color' | 'effects' | 'motion' | 'audio'>('transform');
  const characters = loadCharactersLocal();

  const selectedClip = project.videoClips.find((c) => c.id === project.selectedClipId) || project.brollClips.find((c) => c.id === project.selectedClipId);
  const selectedText = project.textClips.find((c) => c.id === project.selectedClipId);
  const selectedAudio = project.audioClips.find((c) => c.id === project.selectedClipId);
  const selectedEffect = project.effectClips.find((c) => c.id === project.selectedClipId);

  // Update a property on the currently selected video or B-roll clip
  const updateVideoClip = (partial: Partial<VideoClip>) => {
    if (!selectedClip) return;
    if (project.videoClips.some((c) => c.id === selectedClip.id)) {
      const updated = project.videoClips.map((c) =>
        c.id === selectedClip.id ? { ...c, ...partial } : c
      );
      onUpdateProject({ videoClips: updated });
    } else if (project.brollClips.some((c) => c.id === selectedClip.id)) {
      const updated = project.brollClips.map((c) =>
        c.id === selectedClip.id ? { ...c, ...partial } : c
      );
      onUpdateProject({ brollClips: updated });
    }
  };

  // Update effect clip
  const updateEffectClip = (partial: Partial<EffectOverlayClip>) => {
    if (!selectedEffect) return;
    const updated = project.effectClips.map((e) =>
      e.id === selectedEffect.id ? { ...e, ...partial } : e
    );
    onUpdateProject({ effectClips: updated });
  };

  // Update text clip
  const updateTextClip = (partial: Partial<TextOverlayClip>) => {
    if (!selectedText) return;
    const updated = project.textClips.map((t) =>
      t.id === selectedText.id ? { ...t, ...partial } : t
    );
    onUpdateProject({ textClips: updated });
  };

  // Update audio clip
  const updateAudioClip = (partial: Partial<AudioClip>) => {
    if (!selectedAudio) return;
    const updated = project.audioClips.map((a) =>
      a.id === selectedAudio.id ? { ...a, ...partial } : a
    );
    onUpdateProject({ audioClips: updated });
  };

  // Add keyframe at current playhead position
  const handleAddKeyframe = () => {
    if (!selectedClip) return;
    const relTime = Math.max(0, Math.min(selectedClip.duration, project.currentTime - selectedClip.startTime));
    const newKf = {
      time: parseFloat(relTime.toFixed(2)),
      transform: { ...selectedClip.transform },
    };

    const keyframes = [...(selectedClip.keyframes || [])]
      .filter((k) => Math.abs(k.time - relTime) > 0.1) // replace if already exists at this time
      .concat(newKf)
      .sort((a, b) => a.time - b.time);

    updateVideoClip({ keyframes });
  };

  if (!selectedClip && !selectedText && !selectedAudio && !selectedEffect) {
    return (
      <div className="w-80 bg-neutral-900 border-l border-neutral-800 p-6 flex flex-col items-center justify-center text-center text-neutral-400 select-none">
        <Sliders className="w-8 h-8 text-neutral-600 mb-3" />
        <h4 className="text-sm font-semibold text-neutral-200 mb-1">Manual Pro Inspector</h4>
        <p className="text-xs text-neutral-500 max-w-xs">
          Select any clip on the timeline to adjust keyframes, color grading LUTs, speed ramping, transitions, and chroma key.
        </p>
      </div>
    );
  }

  // If a text overlay clip is selected
  if (selectedText) {
    return (
      <div className="w-80 bg-neutral-900 border-l border-neutral-800 flex flex-col h-full overflow-y-auto p-4 select-none text-xs">
        <div className="flex items-center gap-2 pb-3 border-b border-neutral-800 text-neutral-200 font-semibold">
          <Type className="w-4 h-4 text-sky-400" />
          <span>Text & Typography Controls</span>
        </div>

        <div className="space-y-4 pt-3">
          <div>
            <label className="text-neutral-400 block mb-1">Text Content</label>
            <textarea
              value={selectedText.text}
              onChange={(e) => updateTextClip({ text: e.target.value })}
              className="w-full bg-neutral-950 border border-neutral-800 rounded p-2 text-white resize-none h-18 focus:outline-none focus:border-sky-500 font-sans"
            />
          </div>

          <div>
            <label className="text-neutral-400 block mb-1">Animation Style</label>
            <select
              value={selectedText.animation}
              onChange={(e) => updateTextClip({ animation: e.target.value as any })}
              className="w-full bg-neutral-950 border border-neutral-800 rounded p-2 text-white focus:outline-none"
            >
              <option value="none">Static Text</option>
              <option value="typewriter">Typewriter (Letter by Letter)</option>
              <option value="fade">Smooth Dissolve Fade</option>
              <option value="bounce">Kinetic Bounce In</option>
              <option value="slide_up">Cinematic Slide Up</option>
              <option value="glow_pulse">Neon Glow Pulse</option>
              <option value="kinetic_zoom">Dynamic Slow Zoom</option>
            </select>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="text-neutral-400 block mb-1">Font Size ({selectedText.fontSize}px)</label>
              <input
                type="range"
                min="18"
                max="80"
                value={selectedText.fontSize}
                onChange={(e) => updateTextClip({ fontSize: parseInt(e.target.value) })}
                className="w-full accent-sky-500"
              />
            </div>
            <div>
              <label className="text-neutral-400 block mb-1">Text Color</label>
              <div className="flex items-center gap-2">
                <input
                  type="color"
                  value={selectedText.color}
                  onChange={(e) => updateTextClip({ color: e.target.value })}
                  className="w-8 h-8 rounded bg-transparent cursor-pointer border border-neutral-700"
                />
                <span className="font-mono text-neutral-300">{selectedText.color}</span>
              </div>
            </div>
          </div>

          <div>
            <label className="text-neutral-400 block mb-1">Background Label Box</label>
            <div className="flex items-center gap-2">
              <input
                type="color"
                value={selectedText.backgroundColor?.startsWith('#') ? selectedText.backgroundColor : '#000000'}
                onChange={(e) => updateTextClip({ backgroundColor: e.target.value })}
                className="w-8 h-8 rounded bg-transparent cursor-pointer border border-neutral-700"
              />
              <button
                onClick={() => updateTextClip({ backgroundColor: 'transparent' })}
                className="px-2 py-1 text-[11px] bg-neutral-800 hover:bg-neutral-700 rounded text-neutral-300"
              >
                Transparent
              </button>
            </div>
          </div>

          <div>
            <label className="text-neutral-400 block mb-1">Vertical Position ({selectedText.position.y}%)</label>
            <input
              type="range"
              min="10"
              max="90"
              value={selectedText.position.y}
              onChange={(e) => updateTextClip({ position: { ...selectedText.position, y: parseInt(e.target.value) } })}
              className="w-full accent-sky-500"
            />
          </div>
        </div>
      </div>
    );
  }

  // If an audio clip is selected
  if (selectedAudio) {
    return (
      <div className="w-80 bg-neutral-900 border-l border-neutral-800 flex flex-col h-full overflow-y-auto p-4 select-none text-xs">
        <div className="flex items-center gap-2 pb-3 border-b border-neutral-800 text-neutral-200 font-semibold">
          <Volume2 className="w-4 h-4 text-emerald-400" />
          <span>Audio & Soundtrack Controls</span>
        </div>

        <div className="space-y-4 pt-3">
          <div>
            <label className="text-neutral-400 block mb-1">Soundscape Theme</label>
            <select
              value={selectedAudio.synthType}
              onChange={(e) => updateAudioClip({ synthType: e.target.value as any })}
              className="w-full bg-neutral-950 border border-neutral-800 rounded p-2 text-white focus:outline-none"
            >
              <option value="krishna_bansuri">Krishna Bansuri Flute (Raag Yaman)</option>
              <option value="synthwave_bass">Synthwave Arp & 808 Bass</option>
              <option value="cinematic_strings">Cinematic String Ensemble</option>
              <option value="lofi_chords">Lo-Fi Chill Jazz Keys</option>
              <option value="ambient_drone">Deep Cosmic Space Drone</option>
              <option value="epic_drums">Epic Cinematic Percussion</option>
              <option value="nature_rain">Nature Rain & Water ASMR</option>
            </select>
          </div>

          <div>
            <label className="text-neutral-400 block mb-1">Volume ({Math.round(selectedAudio.volume * 100)}%)</label>
            <input
              type="range"
              min="0"
              max="1"
              step="0.05"
              value={selectedAudio.volume}
              onChange={(e) => updateAudioClip({ volume: parseFloat(e.target.value) })}
              className="w-full accent-emerald-500"
            />
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="text-neutral-400 block mb-1">Fade In ({selectedAudio.fadeIn}s)</label>
              <input
                type="range"
                min="0"
                max="3"
                step="0.2"
                value={selectedAudio.fadeIn}
                onChange={(e) => updateAudioClip({ fadeIn: parseFloat(e.target.value) })}
                className="w-full accent-emerald-500"
              />
            </div>
            <div>
              <label className="text-neutral-400 block mb-1">Fade Out ({selectedAudio.fadeOut}s)</label>
              <input
                type="range"
                min="0"
                max="3"
                step="0.2"
                value={selectedAudio.fadeOut}
                onChange={(e) => updateAudioClip({ fadeOut: parseFloat(e.target.value) })}
                className="w-full accent-emerald-500"
              />
            </div>
          </div>

          <div>
            <label className="text-neutral-400 block mb-1">Pitch / Frequency ({selectedAudio.pitch.toFixed(2)}x)</label>
            <input
              type="range"
              min="0.5"
              max="2.0"
              step="0.05"
              value={selectedAudio.pitch}
              onChange={(e) => updateAudioClip({ pitch: parseFloat(e.target.value) })}
              className="w-full accent-emerald-500"
            />
          </div>

          <div className="flex items-center justify-between pt-2">
            <span className="text-neutral-300">Mute Track</span>
            <input
              type="checkbox"
              checked={selectedAudio.mute}
              onChange={(e) => updateAudioClip({ mute: e.target.checked })}
              className="w-4 h-4 accent-emerald-500 cursor-pointer"
            />
          </div>
        </div>
      </div>
    );
  }

  // If an effect overlay clip is selected
  if (selectedEffect) {
    return (
      <div className="w-80 bg-neutral-900 border-l border-neutral-800 flex flex-col h-full overflow-y-auto p-4 select-none text-xs">
        <div className="flex items-center gap-2 pb-3 border-b border-neutral-800 text-neutral-200 font-semibold">
          <Sparkles className="w-4 h-4 text-amber-400" />
          <span>Visual Effect Overlay Controls</span>
        </div>

        <div className="space-y-4 pt-3">
          <div>
            <label className="text-neutral-400 block mb-1">Effect Preset</label>
            <select
              value={selectedEffect.effectType}
              onChange={(e) => updateEffectClip({ effectType: e.target.value as any })}
              className="w-full bg-neutral-950 border border-neutral-800 rounded p-2 text-white focus:outline-none"
            >
              <option value="anamorphic_flare">Anamorphic Lens Flare (Cinematic)</option>
              <option value="vhs_glitch">Retro VHS Glitch & Scanlines</option>
              <option value="matrix_code">Cyber Digital Matrix Stream</option>
              <option value="rain_drops">Atmospheric Cinematic Rain</option>
            </select>
          </div>

          <div>
            <div className="flex justify-between mb-1">
              <span className="text-neutral-400">Effect Intensity</span>
              <span className="font-mono text-neutral-300">
                {Math.round((selectedEffect.intensity ?? 0.5) * 100)}%
              </span>
            </div>
            <input
              type="range"
              min="0.1"
              max="1.0"
              step="0.05"
              value={selectedEffect.intensity ?? 0.5}
              onChange={(e) => updateEffectClip({ intensity: parseFloat(e.target.value) })}
              className="w-full accent-amber-500"
            />
          </div>

          <div className="p-3 bg-neutral-950/80 rounded border border-neutral-800 text-neutral-400 text-[11px] leading-relaxed">
            Adjustment effects render non-destructively in real-time across underlying video and B-roll tracks.
          </div>
        </div>
      </div>
    );
  }

  // Fallback safety guard if no clip is matched
  if (!selectedClip) {
    return (
      <div className="w-80 bg-neutral-900 border-l border-neutral-800 p-6 flex flex-col items-center justify-center text-center text-neutral-400 select-none">
        <Sliders className="w-8 h-8 text-neutral-600 mb-3" />
        <h4 className="text-sm font-semibold text-neutral-200 mb-1">Manual Pro Inspector</h4>
        <p className="text-xs text-neutral-500 max-w-xs">
          Select any clip on the timeline to inspect and edit its properties.
        </p>
      </div>
    );
  }

  // Video or B-Roll Clip selected: Render pro manual editing tabs!
  return (
    <div className="w-80 bg-neutral-900 border-l border-neutral-800 flex flex-col h-full overflow-hidden select-none text-xs">
      {/* Header Info */}
      <div className="px-4 py-2.5 border-b border-neutral-800 bg-neutral-900/90 space-y-1.5">
        <input
          type="text"
          value={selectedClip.name}
          onChange={(e) => updateVideoClip({ name: e.target.value })}
          aria-label="Clip Title"
          className="w-full bg-neutral-950/90 border border-neutral-800 focus:border-indigo-500 rounded px-2 py-1 text-xs font-semibold text-white focus:outline-none"
        />
        <div className="flex items-center justify-between text-[10px] text-neutral-400 font-mono tabular-nums">
          <span>{selectedClip.duration.toFixed(1)}s · Start {selectedClip.startTime.toFixed(1)}s</span>
          <span className="text-indigo-300">{selectedClip.generatorType.replace(/_/g, ' ')}</span>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex items-center border-b border-neutral-800 bg-neutral-950/60 p-1 gap-1">
        <button
          onClick={() => setActiveTab('transform')}
          className={`flex-1 py-1.5 rounded text-[11px] font-medium transition-colors ${
            activeTab === 'transform' ? 'bg-neutral-800 text-white shadow-sm' : 'text-neutral-400 hover:text-white'
          }`}
          title="Scale, Position, Keyframes"
        >
          Transform
        </button>
        <button
          onClick={() => setActiveTab('motion')}
          className={`flex-1 py-1.5 rounded text-[11px] font-medium transition-colors ${
            activeTab === 'motion' ? 'bg-neutral-800 text-white shadow-sm' : 'text-neutral-400 hover:text-white'
          }`}
          title="Speed Ramp, Ken Burns"
        >
          Motion
        </button>
        <button
          onClick={() => setActiveTab('color')}
          className={`flex-1 py-1.5 rounded text-[11px] font-medium transition-colors ${
            activeTab === 'color' ? 'bg-neutral-800 text-white shadow-sm' : 'text-neutral-400 hover:text-white'
          }`}
          title="Color Grading LUTs"
        >
          Color LUT
        </button>
        <button
          onClick={() => setActiveTab('effects')}
          className={`flex-1 py-1.5 rounded text-[11px] font-medium transition-colors ${
            activeTab === 'effects' ? 'bg-neutral-800 text-white shadow-sm' : 'text-neutral-400 hover:text-white'
          }`}
          title="Chroma Key & Transitions"
        >
          FX & Keys
        </button>
      </div>

      {/* Tab Content */}
      <div className="flex-1 overflow-y-auto p-4 space-y-4">
        {/* Tab 1: Transform & Keyframing */}
        {activeTab === 'transform' && (
          <div className="space-y-4">
            <div>
              <label className="text-neutral-400 block mb-1">Visual Scene Generator</label>
              <select
                value={selectedClip.generatorType}
                onChange={(e) => updateVideoClip({ generatorType: e.target.value as GeneratorType })}
                className="w-full bg-neutral-950 border border-neutral-800 rounded p-2 text-white focus:outline-none focus:border-indigo-500"
              >
                <option value="anime_krishna_vrindavan">Shree Krishna: Vrindavan & Bansuri</option>
                <option value="anime_krishna_chakra">Shree Krishna: Sudarshan Chakra</option>
                <option value="anime_krishna_vishwaroopa">Shree Krishna: Vishwaroopa Mandala</option>
                <option value="anime_action">Anime Action & Blossoms</option>
                <option value="landscape_3d">3D Alpine Landscape</option>
                <option value="cyber_city">Cyberpunk Neon City</option>
                <option value="space_nebula">Deep Space Nebula</option>
                <option value="ocean_sunset">Ocean Golden Sunset</option>
                <option value="particle_vortex">Particle Energy Vortex</option>
                <option value="claymation_creature">Stop-Motion Claymation</option>
                <option value="pixel_retro">16-Bit Retro Arcade</option>
                <option value="origami_unfold">Origami Papercraft</option>
                <option value="typography_burst">Kinetic Typography</option>
                <option value="procedural_fluid">Iridescent Fluid</option>
              </select>
            </div>

            {/* 1-Click Character Consistency Lock */}
            {(() => {
              const lockedName = detectLockedCharacterName(selectedClip.prompt);
              return (
                <div className="p-2.5 rounded-lg bg-neutral-950/90 border border-neutral-800 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold text-neutral-200 flex items-center gap-1.5">
                      <UserCheck className="w-3.5 h-3.5 text-sky-400" />
                      Character Lock
                    </span>
                    {onOpenCharacterModal && (
                      <button
                        type="button"
                        onClick={onOpenCharacterModal}
                        className="text-[10px] font-medium text-sky-400 hover:text-sky-300 whitespace-nowrap"
                      >
                        Studio
                      </button>
                    )}
                  </div>
                  <div className="flex items-center gap-1.5">
                    <select
                      aria-label="Lock character onto clip"
                      defaultValue=""
                      onChange={(e) => {
                        const ch = characters.find((c) => c.id === e.target.value);
                        if (!ch) return;
                        updateVideoClip(applyCharacterToClip(selectedClip, ch, project.aspectRatio));
                        e.target.value = '';
                      }}
                      className="flex-1 bg-neutral-900 border border-neutral-800 rounded px-2 py-1 text-[11px] text-neutral-200 focus:outline-none"
                    >
                      <option value="" disabled>
                        {lockedName ? `Locked: ${lockedName}` : 'Choose character to lock...'}
                      </option>
                      {characters.map((ch) => (
                        <option key={ch.id} value={ch.id}>
                          {ch.name} (#{ch.seed})
                        </option>
                      ))}
                    </select>
                    {lockedName && (
                      <span
                        className="px-1.5 py-1 rounded bg-sky-500/15 border border-sky-500/30 text-sky-300 shrink-0"
                        title={`Identity locked to ${lockedName}`}
                      >
                        <Lock className="w-3 h-3" />
                      </span>
                    )}
                  </div>
                </div>
              );
            })()}

            {/* Free Image-to-Video & Live Atmosphere */}
            <div className="p-2.5 rounded-lg bg-neutral-950/90 border border-neutral-800 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold text-neutral-200 flex items-center gap-1.5">
                  <ImageIcon className="w-3.5 h-3.5 text-emerald-400" />
                  Scene Artwork &amp; Atmosphere
                </span>
                {onOpenImageStudio && (
                  <button
                    type="button"
                    onClick={onOpenImageStudio}
                    className="text-[10px] font-medium text-sky-400 hover:text-sky-300 whitespace-nowrap"
                  >
                    Image Studio
                  </button>
                )}
              </div>

              <div className="flex items-center gap-2">
                <label className="flex-1 flex items-center justify-center gap-1.5 px-2 py-1.5 rounded bg-neutral-900 hover:bg-neutral-800 border border-neutral-700 text-[11px] text-neutral-200 cursor-pointer whitespace-nowrap transition-colors">
                  <Upload className="w-3 h-3 text-emerald-400" />
                  <span>{selectedClip.customImageData ? 'Replace Image' : 'Attach AI Image'}</span>
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={async (e) => {
                      const file = e.target.files?.[0];
                      e.target.value = '';
                      if (!file) return;
                      try {
                        const compressed = await compressImageFileToDataUrl(file, 1024, 0.8);
                        updateVideoClip({
                          customImageData: compressed.dataUrl,
                          imageAtmosphere:
                            selectedClip.imageAtmosphere && selectedClip.imageAtmosphere !== 'none'
                              ? selectedClip.imageAtmosphere
                              : inferAtmosphereForClip(selectedClip),
                          imageAtmosphereIntensity: selectedClip.imageAtmosphereIntensity ?? 0.65,
                        });
                      } catch {
                        // Ignore unreadable image cleanly
                      }
                    }}
                  />
                </label>
                {selectedClip.customImageData && (
                  <button
                    type="button"
                    onClick={() => updateVideoClip({ customImageData: undefined })}
                    className="px-2 py-1.5 rounded bg-neutral-900 hover:bg-neutral-800 border border-neutral-700 text-[11px] text-rose-300"
                    title="Revert to procedural scene"
                  >
                    Clear
                  </button>
                )}
              </div>

              <div className="grid grid-cols-2 gap-1.5">
                <select
                  aria-label="Camera motion preset"
                  defaultValue=""
                  onChange={(e) => {
                    if (!e.target.value) return;
                    const preset = getCameraMotionPreset(e.target.value as CameraMotionPresetId);
                    updateVideoClip({ kenBurns: preset.kenBurns });
                  }}
                  className="bg-neutral-900 border border-neutral-800 rounded px-2 py-1 text-[11px] text-neutral-200 focus:outline-none"
                >
                  <option value="" disabled>Motion Rig</option>
                  {CAMERA_MOTION_PRESETS.map((p) => (
                    <option key={p.id} value={p.id}>{p.label}</option>
                  ))}
                </select>

                <select
                  aria-label="Atmosphere overlay"
                  value={selectedClip.imageAtmosphere || 'none'}
                  onChange={(e) =>
                    updateVideoClip({
                      imageAtmosphere: e.target.value as ImageAtmosphereType,
                      imageAtmosphereIntensity: selectedClip.imageAtmosphereIntensity ?? 0.65,
                    })
                  }
                  className="bg-neutral-900 border border-neutral-800 rounded px-2 py-1 text-[11px] text-neutral-200 focus:outline-none"
                >
                  {IMAGE_ATMOSPHERE_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>{opt.label}</option>
                  ))}
                </select>
              </div>

              {selectedClip.imageAtmosphere && selectedClip.imageAtmosphere !== 'none' && (
                <div>
                  <div className="flex items-center justify-between text-[10px] text-neutral-400 mb-0.5">
                    <span>Atmosphere Intensity</span>
                    <span className="font-mono tabular-nums">
                      {Math.round((selectedClip.imageAtmosphereIntensity ?? 0.65) * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min="0.1"
                    max="1"
                    step="0.05"
                    aria-label="Atmosphere Intensity"
                    value={selectedClip.imageAtmosphereIntensity ?? 0.65}
                    onChange={(e) =>
                      updateVideoClip({ imageAtmosphereIntensity: parseFloat(e.target.value) })
                    }
                    className="w-full accent-emerald-500"
                  />
                </div>
              )}
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="text-neutral-400">Scale</label>
                <span className="font-mono text-neutral-300">{selectedClip!.transform.scale.toFixed(2)}x</span>
              </div>
              <input
                type="range"
                min="0.2"
                max="3.0"
                step="0.05"
                aria-label="Clip Scale"
                value={selectedClip!.transform.scale}
                onChange={(e) =>
                  updateVideoClip({
                    transform: { ...selectedClip!.transform, scale: parseFloat(e.target.value) },
                  })
                }
                className="w-full accent-indigo-500"
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="text-neutral-400 block mb-1">Position X ({selectedClip!.transform.x}%)</label>
                <input
                  type="range"
                  min="-50"
                  max="50"
                  aria-label="Position X"
                  value={selectedClip!.transform.x}
                  onChange={(e) =>
                    updateVideoClip({
                      transform: { ...selectedClip!.transform, x: parseInt(e.target.value) },
                    })
                  }
                  className="w-full accent-indigo-500"
                />
              </div>
              <div>
                <label className="text-neutral-400 block mb-1">Position Y ({selectedClip!.transform.y}%)</label>
                <input
                  type="range"
                  min="-50"
                  max="50"
                  aria-label="Position Y"
                  value={selectedClip!.transform.y}
                  onChange={(e) =>
                    updateVideoClip({
                      transform: { ...selectedClip!.transform, y: parseInt(e.target.value) },
                    })
                  }
                  className="w-full accent-indigo-500"
                />
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="text-neutral-400">Rotation</label>
                <span className="font-mono text-neutral-300">{selectedClip!.transform.rotation}°</span>
              </div>
              <input
                type="range"
                min="-180"
                max="180"
                aria-label="Clip Rotation"
                value={selectedClip!.transform.rotation}
                onChange={(e) =>
                  updateVideoClip({
                    transform: { ...selectedClip!.transform, rotation: parseInt(e.target.value) },
                  })
                }
                className="w-full accent-indigo-500"
              />
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="text-neutral-400">Opacity</label>
                <span className="font-mono text-neutral-300">{Math.round(selectedClip!.transform.opacity * 100)}%</span>
              </div>
              <input
                type="range"
                min="0"
                max="1"
                step="0.05"
                aria-label="Clip Opacity"
                value={selectedClip!.transform.opacity}
                onChange={(e) =>
                  updateVideoClip({
                    transform: { ...selectedClip!.transform, opacity: parseFloat(e.target.value) },
                  })
                }
                className="w-full accent-indigo-500"
              />
            </div>

            {/* Keyframing Pro Section */}
            <div className="pt-3 border-t border-neutral-800">
              <div className="flex items-center justify-between mb-2">
                <span className="font-semibold text-neutral-300 flex items-center gap-1.5">
                  <Key className="w-3.5 h-3.5 text-indigo-400" />
                  Keyframe Animation
                </span>
                <button
                  onClick={handleAddKeyframe}
                  className="flex items-center gap-1 px-2 py-1 bg-indigo-600 hover:bg-indigo-500 text-white rounded text-[10px] font-medium shadow-sm transition-colors"
                >
                  <Plus className="w-3 h-3" />
                  <span>Add Keyframe</span>
                </button>
              </div>

              <div className="space-y-1.5">
                {(selectedClip!.keyframes || []).map((kf, i) => (
                  <div
                    key={i}
                    className="flex items-center justify-between px-2.5 py-1.5 bg-neutral-950 rounded border border-neutral-800"
                  >
                    <span className="font-mono text-neutral-300">
                      T: {kf.time.toFixed(1)}s (Scale: {kf.transform.scale.toFixed(2)}x)
                    </span>
                    <button
                      aria-label={`Delete keyframe at ${kf.time.toFixed(1)}s`}
                      onClick={() => {
                        const updated = selectedClip!.keyframes.filter((_, idx) => idx !== i);
                        updateVideoClip({ keyframes: updated });
                      }}
                      className="text-neutral-500 hover:text-rose-400"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* Tab 2: Motion, Speed Ramping & Ken Burns */}
        {activeTab === 'motion' && (
          <div className="space-y-4">
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="text-neutral-400 flex items-center gap-1.5 font-medium">
                  <Gauge className="w-3.5 h-3.5 text-amber-400" />
                  Speed Ramping
                </label>
                <span className="font-mono text-amber-300 font-bold">{selectedClip!.speed}x</span>
              </div>
              <div className="grid grid-cols-4 gap-1 mb-2">
                {[0.25, 0.5, 1, 2].map((s) => (
                  <button
                    key={s}
                    onClick={() => updateVideoClip({ speed: s })}
                    className={`py-1 rounded text-[11px] font-mono transition-colors ${
                      selectedClip!.speed === s
                        ? 'bg-amber-500 text-neutral-950 font-bold'
                        : 'bg-neutral-800 text-neutral-300 hover:bg-neutral-700'
                    }`}
                  >
                    {s}x
                  </button>
                ))}
              </div>
              <input
                type="range"
                min="0.1"
                max="5.0"
                step="0.1"
                value={selectedClip!.speed}
                onChange={(e) => updateVideoClip({ speed: parseFloat(e.target.value) })}
                className="w-full accent-amber-500"
              />
            </div>

            {/* Ken Burns Camera Zoom */}
            <div className="pt-3 border-t border-neutral-800 space-y-3">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-neutral-300 flex items-center gap-1.5">
                  <Camera className="w-3.5 h-3.5 text-indigo-400" />
                  Ken Burns Camera Move
                </span>
                <input
                  type="checkbox"
                  checked={selectedClip!.kenBurns?.enabled}
                  onChange={(e) =>
                    updateVideoClip({
                      kenBurns: { ...selectedClip!.kenBurns, enabled: e.target.checked },
                    })
                  }
                  className="w-4 h-4 accent-indigo-500 cursor-pointer"
                />
              </div>

              {selectedClip!.kenBurns?.enabled && (
                <>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="text-neutral-400 block mb-1">Start Zoom</label>
                      <input
                        type="range"
                        min="1"
                        max="2"
                        step="0.05"
                        value={selectedClip!.kenBurns.startScale}
                        onChange={(e) =>
                          updateVideoClip({
                            kenBurns: {
                              ...selectedClip!.kenBurns,
                              startScale: parseFloat(e.target.value),
                            },
                          })
                        }
                        className="w-full accent-indigo-500"
                      />
                    </div>
                    <div>
                      <label className="text-neutral-400 block mb-1">End Zoom</label>
                      <input
                        type="range"
                        min="1"
                        max="2"
                        step="0.05"
                        value={selectedClip!.kenBurns.endScale}
                        onChange={(e) =>
                          updateVideoClip({
                            kenBurns: {
                              ...selectedClip!.kenBurns,
                              endScale: parseFloat(e.target.value),
                            },
                          })
                        }
                        className="w-full accent-indigo-500"
                      />
                    </div>
                  </div>
                </>
              )}
            </div>
          </div>
        )}

        {/* Tab 3: Color Grading & Cinema LUTs */}
        {activeTab === 'color' && (
          <div className="space-y-4">
            <div>
              <label className="text-neutral-400 block mb-1.5 font-medium">Cinema Color Grade LUT</label>
              <div className="grid grid-cols-2 gap-1.5">
                {[
                  { id: 'normal', label: 'Natural Standard' },
                  { id: 'teal_orange', label: 'Teal & Orange' },
                  { id: 'cyber_neon', label: 'Cyberpunk Neon' },
                  { id: 'film_vintage', label: 'Vintage 70s Film' },
                  { id: 'monochrome_noir', label: 'Monochrome Noir' },
                  { id: 'sunset_gold', label: 'Sunset Gold' },
                  { id: 'bleach_bypass', label: 'Bleach Bypass' },
                  { id: 'kodachrome', label: 'Kodachrome' },
                ].map((lut) => (
                  <button
                    key={lut.id}
                    onClick={() => updateVideoClip({ colorGrade: lut.id as ColorGradePreset })}
                    className={`py-1.5 px-2 rounded text-[11px] font-medium text-left truncate transition-colors ${
                      selectedClip!.colorGrade === lut.id
                        ? 'bg-indigo-600 text-white font-semibold'
                        : 'bg-neutral-800 text-neutral-300 hover:bg-neutral-700'
                    }`}
                  >
                    {lut.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Fine Grading Sliders */}
            <div className="pt-3 border-t border-neutral-800 space-y-3">
              <div>
                <div className="flex justify-between mb-1">
                  <span className="text-neutral-400">Contrast</span>
                  <span className="font-mono text-neutral-300">
                    {selectedClip!.filterSettings.contrast.toFixed(2)}
                  </span>
                </div>
                <input
                  type="range"
                  min="0.5"
                  max="2"
                  step="0.05"
                  value={selectedClip!.filterSettings.contrast}
                  onChange={(e) =>
                    updateVideoClip({
                      filterSettings: {
                        ...selectedClip!.filterSettings,
                        contrast: parseFloat(e.target.value),
                      },
                    })
                  }
                  className="w-full accent-indigo-500"
                />
              </div>

              <div>
                <div className="flex justify-between mb-1">
                  <span className="text-neutral-400">Saturation</span>
                  <span className="font-mono text-neutral-300">
                    {selectedClip!.filterSettings.saturation.toFixed(2)}
                  </span>
                </div>
                <input
                  type="range"
                  min="0"
                  max="2.5"
                  step="0.05"
                  value={selectedClip!.filterSettings.saturation}
                  onChange={(e) =>
                    updateVideoClip({
                      filterSettings: {
                        ...selectedClip!.filterSettings,
                        saturation: parseFloat(e.target.value),
                      },
                    })
                  }
                  className="w-full accent-indigo-500"
                />
              </div>

              <div>
                <div className="flex justify-between mb-1">
                  <span className="text-neutral-400">Vignette Shading</span>
                  <span className="font-mono text-neutral-300">
                    {Math.round(selectedClip!.filterSettings.vignette * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  min="0"
                  max="1"
                  step="0.05"
                  value={selectedClip!.filterSettings.vignette}
                  onChange={(e) =>
                    updateVideoClip({
                      filterSettings: {
                        ...selectedClip!.filterSettings,
                        vignette: parseFloat(e.target.value),
                      },
                    })
                  }
                  className="w-full accent-indigo-500"
                />
              </div>

              <div>
                <div className="flex justify-between mb-1">
                  <span className="text-neutral-400">35mm Film Grain</span>
                  <span className="font-mono text-neutral-300">
                    {Math.round(selectedClip!.filterSettings.filmGrain * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  min="0"
                  max="1"
                  step="0.05"
                  value={selectedClip!.filterSettings.filmGrain}
                  onChange={(e) =>
                    updateVideoClip({
                      filterSettings: {
                        ...selectedClip!.filterSettings,
                        filmGrain: parseFloat(e.target.value),
                      },
                    })
                  }
                  className="w-full accent-indigo-500"
                />
              </div>
            </div>
          </div>
        )}

        {/* Tab 4: Chroma Key (Green Screen) & Transitions */}
        {activeTab === 'effects' && (
          <div className="space-y-4">
            {/* Chroma Key Green Screen Removal */}
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-neutral-200 flex items-center gap-1.5">
                  <Layers className="w-3.5 h-3.5 text-emerald-400" />
                  Chroma Key (Green Screen)
                </span>
                <input
                  type="checkbox"
                  checked={selectedClip!.chromaKey?.enabled}
                  onChange={(e) =>
                    updateVideoClip({
                      chromaKey: { ...selectedClip!.chromaKey, enabled: e.target.checked },
                    })
                  }
                  className="w-4 h-4 accent-emerald-500 cursor-pointer"
                />
              </div>

              {selectedClip!.chromaKey?.enabled && (
                <div className="p-3 bg-neutral-950 rounded border border-neutral-800 space-y-3">
                  <div>
                    <label className="text-neutral-400 block mb-1">Key Color</label>
                    <div className="flex items-center gap-2">
                      <input
                        type="color"
                        value={selectedClip!.chromaKey.color}
                        onChange={(e) =>
                          updateVideoClip({
                            chromaKey: { ...selectedClip!.chromaKey, color: e.target.value },
                          })
                        }
                        className="w-8 h-8 rounded bg-transparent cursor-pointer border border-neutral-700"
                      />
                      <span className="font-mono text-neutral-300">{selectedClip!.chromaKey.color}</span>
                    </div>
                  </div>

                  <div>
                    <div className="flex justify-between mb-1">
                      <span className="text-neutral-400">Tolerance</span>
                      <span className="font-mono text-neutral-300">
                        {Math.round(selectedClip!.chromaKey.tolerance * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min="0.05"
                      max="0.5"
                      step="0.01"
                      value={selectedClip!.chromaKey.tolerance}
                      onChange={(e) =>
                        updateVideoClip({
                          chromaKey: {
                            ...selectedClip!.chromaKey,
                            tolerance: parseFloat(e.target.value),
                          },
                        })
                      }
                      className="w-full accent-emerald-500"
                    />
                  </div>
                </div>
              )}
            </div>

            {/* Custom Transitions */}
            <div className="pt-3 border-t border-neutral-800 space-y-3">
              <span className="font-semibold text-neutral-200 flex items-center gap-1.5">
                <Zap className="w-3.5 h-3.5 text-amber-400" />
                Transition to Next Clip
              </span>

              <div>
                <label className="text-neutral-400 block mb-1">Transition Type</label>
                <select
                  value={selectedClip!.transitionOut?.type || 'none'}
                  onChange={(e) =>
                    updateVideoClip({
                      transitionOut: {
                        ...selectedClip!.transitionOut,
                        type: e.target.value as TransitionType,
                      },
                    })
                  }
                  className="w-full bg-neutral-950 border border-neutral-800 rounded p-2 text-white focus:outline-none"
                >
                  <option value="none">Cut (No Transition)</option>
                  <option value="dissolve">Crossfade / Dissolve</option>
                  <option value="whip_pan">Whip Pan (Fast Blur Pan)</option>
                  <option value="zoom_blur">Zoom Blur Flash</option>
                  <option value="wipe_left">Wipe Curtain</option>
                  <option value="wipe_circle">Iris Circle Wipe</option>
                  <option value="glitch">Cyberpunk Glitch Slice</option>
                  <option value="light_leak">Anamorphic Light Leak</option>
                </select>
              </div>

              <div>
                <div className="flex justify-between mb-1">
                  <span className="text-neutral-400">Duration</span>
                  <span className="font-mono text-neutral-300">
                    {selectedClip!.transitionOut?.duration || 0.6}s
                  </span>
                </div>
                <input
                  type="range"
                  min="0.2"
                  max="1.5"
                  step="0.1"
                  value={selectedClip!.transitionOut?.duration || 0.6}
                  onChange={(e) =>
                    updateVideoClip({
                      transitionOut: {
                        ...selectedClip!.transitionOut,
                        duration: parseFloat(e.target.value),
                      },
                    })
                  }
                  className="w-full accent-amber-500"
                />
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
});
