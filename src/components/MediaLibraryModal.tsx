import React, { useState, useEffect } from 'react';
import {
  FolderOpen,
  X,
  Upload,
  Mic,
  Film,
  Sparkles,
  Music,
  Plus,
  Play,
  Square,
  Check,
} from 'lucide-react';
import { Project, VideoClip, AudioClip, GeneratorType, VideoStyle } from '../types/video';
import { audioEngine } from '../engine/audioEngine';
import { compressImageFileToDataUrl, inferAtmosphereForClip } from '../core/imageDirector';

interface MediaLibraryModalProps {
  isOpen: boolean;
  onClose: () => void;
  project: Project;
  onUpdateProject: (partial: Partial<Project>) => void;
}

export const MediaLibraryModal: React.FC<MediaLibraryModalProps> = ({
  isOpen,
  onClose,
  project,
  onUpdateProject,
}) => {
  const [activeTab, setActiveTab] = useState<'upload' | 'generators' | 'voiceover'>('generators');
  const [isRecording, setIsRecording] = useState(false);
  const [recordTimer, setRecordTimer] = useState(0);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  // Handle local file uploads (100% offline, stored as object/data URLs)
  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;

    Array.from(files).forEach((file) => {
      const isImage = file.type.startsWith('image/');
      const isVideo = file.type.startsWith('video/');
      const isAudio = file.type.startsWith('audio/');

      if (isImage) {
        compressImageFileToDataUrl(file, 1024, 0.8)
          .then((compressed) => {
            const newClip: VideoClip = {
              id: `clip_upload_${Date.now()}_${Math.random()}`,
              name: file.name.slice(0, 20),
              startTime: project.currentTime,
              duration: 5,
              layer: 'broll',
              prompt: file.name,
              generatorType: 'procedural_fluid',
              style: 'cinematic_photoreal',
              speed: 1,
              volume: 1,
              blendMode: 'source-over',
              transform: { x: 0, y: 0, scale: 0.75, rotation: 0, opacity: 1 },
              keyframes: [],
              transitionIn: { type: 'dissolve', duration: 0.5 },
              transitionOut: { type: 'dissolve', duration: 0.5 },
              colorGrade: 'normal',
              filterSettings: {
                brightness: 1,
                contrast: 1,
                saturation: 1,
                blur: 0,
                hueRotate: 0,
                sepia: 0,
                invert: 0,
                vignette: 0,
                filmGrain: 0,
              },
              chromaKey: { enabled: false, color: '#00ff00', tolerance: 0.15, smoothness: 0.05 },
              kenBurns: { enabled: true, startScale: 1, endScale: 1.12, startPanX: 0, endPanX: 0, startPanY: 0, endPanY: 0 },
              customImageData: compressed.dataUrl,
              imageAtmosphere: inferAtmosphereForClip({
                generatorType: 'procedural_fluid',
                prompt: file.name,
                name: file.name,
                style: 'cinematic_photoreal',
              }),
              imageAtmosphereIntensity: 0.5,
              seed: 42,
            };

            onUpdateProject({
              brollClips: [...project.brollClips, newClip],
              duration: Math.max(project.duration, newClip.startTime + newClip.duration),
              selectedClipId: newClip.id,
              selectedLayer: 'broll',
            });
          })
          .catch(() => {
            // Skip unreadable image silently
          });
      } else if (isVideo) {
        const url = URL.createObjectURL(file);
        const newClip: VideoClip = {
          id: `clip_upload_${Date.now()}_${Math.random()}`,
          name: file.name.slice(0, 20),
          startTime: project.currentTime,
          duration: 5,
          layer: 'broll',
          prompt: file.name,
          generatorType: 'procedural_fluid',
          style: 'cinematic_photoreal',
          speed: 1,
          volume: 1,
          blendMode: 'source-over',
          transform: { x: 0, y: 0, scale: 0.6, rotation: 0, opacity: 1 },
          keyframes: [],
          transitionIn: { type: 'dissolve', duration: 0.5 },
          transitionOut: { type: 'dissolve', duration: 0.5 },
          colorGrade: 'normal',
          filterSettings: {
            brightness: 1,
            contrast: 1,
            saturation: 1,
            blur: 0,
            hueRotate: 0,
            sepia: 0,
            invert: 0,
            vignette: 0,
            filmGrain: 0,
          },
          chromaKey: { enabled: false, color: '#00ff00', tolerance: 0.15, smoothness: 0.05 },
          kenBurns: { enabled: false, startScale: 1, endScale: 1.1, startPanX: 0, endPanX: 0, startPanY: 0, endPanY: 0 },
          customImageData: url,
          seed: 42,
        };

        onUpdateProject({
          brollClips: [...project.brollClips, newClip],
          duration: Math.max(project.duration, newClip.startTime + newClip.duration),
          selectedClipId: newClip.id,
          selectedLayer: 'broll',
        });
      } else if (isAudio) {
        const url = URL.createObjectURL(file);
        const newAudio: AudioClip = {
          id: `audio_upload_${Date.now()}`,
          name: file.name.slice(0, 24),
          startTime: project.currentTime,
          duration: 10,
          layer: 'audio',
          synthType: 'custom_upload',
          volume: 0.85,
          fadeIn: 0.5,
          fadeOut: 0.5,
          pitch: 1,
          mute: false,
          ducking: false,
          audioUrl: url,
        };

        onUpdateProject({
          audioClips: [...project.audioClips, newAudio],
          duration: Math.max(project.duration, newAudio.startTime + newAudio.duration),
          selectedClipId: newAudio.id,
          selectedLayer: 'audio',
        });
      }
    });

    onClose();
  };

  // Add generator scene
  const handleAddGeneratorScene = (genType: GeneratorType, style: VideoStyle, title: string) => {
    const newClip: VideoClip = {
      id: `clip_gen_${Date.now()}`,
      name: title,
      startTime: project.currentTime,
      duration: 5,
      layer: 'video',
      prompt: title,
      generatorType: genType,
      style: style,
      speed: 1,
      volume: 1,
      blendMode: 'source-over',
      transform: { x: 0, y: 0, scale: 1, rotation: 0, opacity: 1 },
      keyframes: [],
      transitionIn: { type: 'dissolve', duration: 0.5 },
      transitionOut: { type: 'dissolve', duration: 0.5 },
      colorGrade: 'normal',
      filterSettings: {
        brightness: 1,
        contrast: 1.05,
        saturation: 1.1,
        blur: 0,
        hueRotate: 0,
        sepia: 0,
        invert: 0,
        vignette: 0.2,
        filmGrain: 0.1,
      },
      chromaKey: { enabled: false, color: '#00ff00', tolerance: 0.15, smoothness: 0.05 },
      kenBurns: { enabled: true, startScale: 1, endScale: 1.1, startPanX: 0, endPanX: 0, startPanY: 0, endPanY: 0 },
      seed: Math.floor(Math.random() * 999999),
    };

    onUpdateProject({
      videoClips: [...project.videoClips, newClip].sort((a, b) => a.startTime - b.startTime),
      duration: Math.max(project.duration, newClip.startTime + newClip.duration),
      selectedClipId: newClip.id,
      selectedLayer: 'video',
    });

    onClose();
  };

  // Voice recording
  const handleToggleVoiceover = async () => {
    if (!isRecording) {
      const ok = await audioEngine.startVoiceRecording();
      if (ok) {
        setIsRecording(true);
      }
    } else {
      const result = await audioEngine.stopVoiceRecording();
      setIsRecording(false);
      if (result) {
        const voiceClip: AudioClip = {
          id: `voice_${Date.now()}`,
          name: 'Microphone Voiceover',
          startTime: project.currentTime,
          duration: result.duration || 5,
          layer: 'audio',
          synthType: 'custom_upload',
          volume: 1.0,
          fadeIn: 0.1,
          fadeOut: 0.1,
          pitch: 1,
          mute: false,
          ducking: true, // Auto duck background music!
          audioUrl: result.url,
        };

        onUpdateProject({
          audioClips: [...project.audioClips, voiceClip],
          duration: Math.max(project.duration, voiceClip.startTime + voiceClip.duration),
          selectedClipId: voiceClip.id,
          selectedLayer: 'audio',
        });
        onClose();
      }
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm select-none">
      <div className="w-full max-w-xl bg-neutral-900 border border-neutral-800 rounded-xl shadow-2xl flex flex-col max-h-[85vh] overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-neutral-800 bg-neutral-900/90">
          <div className="flex items-center gap-2.5">
            <div className="w-7 h-7 rounded-lg bg-neutral-800 border border-neutral-700 flex items-center justify-center text-neutral-300">
              <FolderOpen className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-white">Media & Scene Library</h3>
              <p className="text-xs text-neutral-400">Add footage, animations, voiceovers & sound</p>
            </div>
          </div>

          <button
            onClick={onClose}
            className="p-1.5 text-neutral-400 hover:text-white rounded-lg hover:bg-neutral-800 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Tab switcher */}
        <div className="flex items-center border-b border-neutral-800 bg-neutral-950/60 px-6 pt-2 gap-2 text-xs">
          <button
            onClick={() => setActiveTab('generators')}
            className={`pb-2.5 px-3 font-semibold border-b-2 transition-colors ${
              activeTab === 'generators'
                ? 'border-indigo-500 text-white'
                : 'border-transparent text-neutral-400 hover:text-neutral-200'
            }`}
          >
            Procedural AI Scenes
          </button>
          <button
            onClick={() => setActiveTab('upload')}
            className={`pb-2.5 px-3 font-semibold border-b-2 transition-colors ${
              activeTab === 'upload'
                ? 'border-indigo-500 text-white'
                : 'border-transparent text-neutral-400 hover:text-neutral-200'
            }`}
          >
            Import Local Files
          </button>
          <button
            onClick={() => setActiveTab('voiceover')}
            className={`pb-2.5 px-3 font-semibold border-b-2 transition-colors ${
              activeTab === 'voiceover'
                ? 'border-indigo-500 text-white'
                : 'border-transparent text-neutral-400 hover:text-neutral-200'
            }`}
          >
            Voiceover Recording
          </button>
        </div>

        {/* Body */}
        <div className="p-6 overflow-y-auto space-y-4">
          {activeTab === 'generators' && (
            <div className="grid grid-cols-2 gap-2.5">
              {[
                { type: 'sakuga_water_slash' as GeneratorType, style: 'anime_manga' as VideoStyle, name: 'Sakuga · Tidal Wave Slash', desc: 'Ukiyo-e water arc, foam & rain' },
                { type: 'sakuga_flame_arc' as GeneratorType, style: 'anime_manga' as VideoStyle, name: 'Sakuga · Blazing Sun Arc', desc: 'Crimson-gold fire ribbon & embers' },
                { type: 'sakuga_thunder_flash' as GeneratorType, style: 'anime_manga' as VideoStyle, name: 'Sakuga · Thunder Flash', desc: 'Gold lightning dash & impact cut' },
                { type: 'sakuga_mist_veil' as GeneratorType, style: 'anime_manga' as VideoStyle, name: 'Sakuga · Wisteria Moon Veil', desc: 'Moonlit torii, mist & petals' },
                { type: 'cyber_city' as GeneratorType, style: 'cyberpunk_neon' as VideoStyle, name: 'Cyber City Perspective', desc: 'Neon skyscrapers & retro grid' },
                { type: 'landscape_3d' as GeneratorType, style: 'cinematic_photoreal' as VideoStyle, name: 'Alpine Ridge Drone', desc: '3D mountains & morning mist' },
                { type: 'anime_action' as GeneratorType, style: 'anime_manga' as VideoStyle, name: 'Anime Blossom Burst', desc: 'Radial speed lines & sakura' },
                { type: 'ocean_sunset' as GeneratorType, style: 'cinematic_photoreal' as VideoStyle, name: 'Sunset Ocean Swells', desc: 'Water reflection & golden hour' },
                { type: 'space_nebula' as GeneratorType, style: 'cinematic_photoreal' as VideoStyle, name: 'Deep Space Nebula', desc: 'Cosmic clouds & starfield' },
                { type: 'claymation_creature' as GeneratorType, style: 'claymation' as VideoStyle, name: 'Claymation Character', desc: '12fps tactile plasticine bounce' },
                { type: 'origami_unfold' as GeneratorType, style: 'minimal_motion' as VideoStyle, name: 'Origami Paper Fold', desc: 'Washi paper facets & drop shadow' },
                { type: 'pixel_retro' as GeneratorType, style: 'pixel_art' as VideoStyle, name: '16-Bit Arcade Retro', desc: 'Pixel mountains & CRT scanlines' },
                { type: 'typography_burst' as GeneratorType, style: 'minimal_motion' as VideoStyle, name: 'Kinetic Typography', desc: 'Geometric concentric rings' },
                { type: 'particle_vortex' as GeneratorType, style: 'cyberpunk_neon' as VideoStyle, name: 'Particle Vortex 3D', desc: '400+ physics particles in orbit' },
              ].map((item, idx) => (
                <button
                  key={idx}
                  onClick={() => handleAddGeneratorScene(item.type, item.style, item.name)}
                  className="p-3 bg-neutral-950 border border-neutral-800 hover:border-indigo-500/70 hover:bg-neutral-850 rounded-lg text-left transition-all group"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-white group-hover:text-indigo-300">
                      {item.name}
                    </span>
                    <Plus className="w-3.5 h-3.5 text-neutral-500 group-hover:text-white" />
                  </div>
                  <p className="text-[10px] text-neutral-400 mt-0.5">{item.desc}</p>
                </button>
              ))}
            </div>
          )}

          {activeTab === 'upload' && (
            <div className="space-y-4">
              <label className="border-2 border-dashed border-neutral-700 hover:border-indigo-500/60 rounded-xl p-8 flex flex-col items-center justify-center text-center cursor-pointer bg-neutral-950/60 hover:bg-neutral-950 transition-colors">
                <Upload className="w-8 h-8 text-neutral-500 mb-2" />
                <span className="text-xs font-semibold text-white">Choose Media Files to Import</span>
                <span className="text-[11px] text-neutral-500 mt-1 max-w-sm">
                  Support video clips (.mp4, .webm), green screen images (.png, .jpg), and music/sfx (.mp3, .wav)
                </span>
                <input
                  type="file"
                  multiple
                  accept="image/*,video/*,audio/*"
                  onChange={handleFileUpload}
                  className="hidden"
                />
              </label>
              <div className="p-3 bg-neutral-950 rounded-lg border border-neutral-800 text-[11px] text-neutral-400">
                Uploaded images will be added to the B-Roll & PiP layer. You can enable Chroma Key (Green Screen) in the Inspector to remove backgrounds!
              </div>
            </div>
          )}

          {activeTab === 'voiceover' && (
            <div className="flex flex-col items-center justify-center py-8 text-center space-y-4">
              <button
                onClick={handleToggleVoiceover}
                className={`w-20 h-20 rounded-full flex items-center justify-center transition-all ${
                  isRecording
                    ? 'bg-red-500 text-white animate-pulse shadow-lg shadow-red-500/30'
                    : 'bg-neutral-800 hover:bg-neutral-700 text-white'
                }`}
              >
                {isRecording ? <Square className="w-8 h-8 fill-current" /> : <Mic className="w-8 h-8" />}
              </button>

              <div>
                <span className="text-sm font-bold text-white block">
                  {isRecording ? 'Recording Voiceover Live...' : 'Tap to Record Voiceover'}
                </span>
                <p className="text-xs text-neutral-400 mt-1">
                  Recorded audio will be inserted directly onto the soundtrack layer with auto-ducking!
                </p>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
