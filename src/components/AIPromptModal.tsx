import React, { useState, useEffect } from 'react';
import {
  Wand2,
  X,
  Sparkles,
  Clock,
  Layout,
  Film,
  ShieldCheck,
  Palette,
  Check,
} from 'lucide-react';
import { VideoStyle, AspectRatio } from '../types/video';
import {
  generateProjectFromPrompt,
  INSPIRATION_PROMPTS,
  PromptGenerationRequest,
} from '../engine/promptDirector';

interface AIPromptModalProps {
  isOpen: boolean;
  onClose: () => void;
  onGenerated: (newProject: any) => void;
  onOpenAIHub?: () => void;
}

export const AIPromptModal: React.FC<AIPromptModalProps> = ({
  isOpen,
  onClose,
  onGenerated,
  onOpenAIHub,
}) => {
  const [prompt, setPrompt] = useState(
    'Futuristic Tokyo in cyberpunk anime style with glowing neon rain, flying vehicles, and lo-fi synthwave beats'
  );
  const [style, setStyle] = useState<VideoStyle>('cyberpunk_neon');
  const [duration, setDuration] = useState<number>(15);
  const [aspectRatio, setAspectRatio] = useState<AspectRatio>('16:9');
  const [isGenerating, setIsGenerating] = useState(false);
  const [generationStep, setGenerationStep] = useState<string>('');

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isGenerating) onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, isGenerating, onClose]);

  if (!isOpen) return null;

  const handleGenerate = async () => {
    if (!prompt.trim()) return;

    setIsGenerating(true);
    setGenerationStep('Analyzing screenplay prompt & scene breakdown...');

    try {
      await new Promise((r) => setTimeout(r, 400));
      setGenerationStep('Directing visual cinematography & animation rigs...');

      const req: PromptGenerationRequest = {
        prompt,
        duration,
        style,
        aspectRatio,
      };

      const project = await generateProjectFromPrompt(req);

      setGenerationStep('Composing multi-track timeline & soundscapes...');
      await new Promise((r) => setTimeout(r, 300));

      onGenerated(project);
      onClose();
    } catch (err: any) {
      console.error('Generation error:', err);
    } finally {
      setIsGenerating(false);
      setGenerationStep('');
    }
  };

  const handleQuickKrishnaLaunch = async () => {
    setIsGenerating(true);
    setGenerationStep('Assembling 60s Shree Krishna 5-act anime trailer...');
    try {
      const req: PromptGenerationRequest = {
        prompt: INSPIRATION_PROMPTS[0].prompt,
        duration: 60,
        style: 'anime_manga',
        aspectRatio,
        musicGenre: 'krishna_bansuri',
      };
      const project = await generateProjectFromPrompt(req);
      onGenerated(project);
      onClose();
    } catch (err: any) {
      console.error('Generation error:', err);
    } finally {
      setIsGenerating(false);
      setGenerationStep('');
    }
  };

  const styleOptions: { id: VideoStyle; name: string; category: string; desc: string }[] = [
    {
      id: 'cinematic_photoreal',
      name: 'Cinematic 35mm Photoreal',
      category: 'Realistic',
      desc: 'Hollywood camera grade, soft depth haze, natural lighting',
    },
    {
      id: 'cyberpunk_neon',
      name: 'Cyberpunk Neon Metropolis',
      category: 'Stylized',
      desc: '3D perspective grid, vibrant neon glow, holographic city',
    },
    {
      id: 'anime_manga',
      name: '2D Anime / Manga Action',
      category: 'Stylized',
      desc: 'Dynamic speed lines, cel-shaded worlds, vibrant action',
    },
    {
      id: 'claymation',
      name: 'Stop-Motion Claymation',
      category: 'Stylized',
      desc: '12fps tactile clay physics, plasticine character movement',
    },
    {
      id: 'pixel_art',
      name: '16-Bit Retro Pixel Arcade',
      category: 'Stylized',
      desc: 'Nostalgic CRT scanlines, 80s arcade sunset, pixel parallax',
    },
    {
      id: 'vintage_film',
      name: 'Vintage 70s Film Reel',
      category: 'Realistic',
      desc: 'Organic 35mm film grain, warm sepia fade, analogue warmth',
    },
    {
      id: 'minimal_motion',
      name: 'Kinetic Motion Typography',
      category: 'Motion Design',
      desc: 'Concentric geometric rings, bold editorial text animations',
    },
  ];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm select-none">
      <div className="w-full max-w-3xl bg-neutral-900 border border-neutral-800 rounded-xl shadow-2xl flex flex-col max-h-[94vh] overflow-hidden">
        {/* Modal Header */}
        <div className="flex items-center justify-between px-6 py-3.5 border-b border-neutral-800 bg-neutral-900/90">
          <div className="flex items-center gap-2.5">
            <div className="w-7 h-7 rounded-lg bg-gradient-to-tr from-violet-600 to-indigo-600 flex items-center justify-center">
              <Wand2 className="w-4 h-4 text-white" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-white">
                JARSOW Screenplay & Storyboard Studio
              </h3>
              <p className="text-xs text-neutral-400">
                Direct multi-scene trailers (5s to 15m) locally with procedural canvas rendering.
              </p>
            </div>
          </div>

          <button
            onClick={onClose}
            className="p-1.5 text-neutral-400 hover:text-white rounded-lg hover:bg-neutral-800 transition-colors"
            aria-label="Close modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Modal Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {/* Featured 1-Click 60s Shree Krishna Anime Trailer */}
          <div className="p-3 rounded-xl bg-gradient-to-r from-amber-950/60 via-indigo-950/60 to-neutral-950 border border-amber-500/35 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="text-xs font-bold text-amber-200">
                Shree Krishna: Cosmic Awakening — 60s Anime Trailer
              </div>
              <div className="text-[11px] text-neutral-300 mt-0.5">
                12 dynamic acts · Vrindavan Bansuri, Sudarshan Chakra & Vishwaroopa · Multi-act soundtrack
              </div>
            </div>
            <button
              onClick={handleQuickKrishnaLaunch}
              disabled={isGenerating}
              className="px-3.5 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-neutral-950 font-bold text-xs whitespace-nowrap shrink-0 transition-colors disabled:opacity-50"
            >
              {isGenerating ? 'Building...' : 'Generate 60s Trailer'}
            </button>
          </div>

          {/* Text Prompt Input */}
          <div>
            <label className="text-xs font-semibold text-neutral-300 block mb-1">
              Video Description & Prompt
            </label>
            <textarea
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              placeholder="Describe your scene: environment, action, lighting, visual style, atmosphere..."
              className="w-full bg-neutral-950 border border-neutral-800 rounded-lg p-2.5 text-xs text-white resize-none h-16 focus:outline-none focus:border-indigo-500 font-sans"
            />
          </div>

          {/* Inspiration Prompts Carousel */}
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <span className="text-xs font-semibold text-neutral-400 flex items-center gap-1.5">
                <Sparkles className="w-3 h-3 text-amber-400" />
                Prompt Templates
              </span>
            </div>
            <div className="grid grid-cols-2 gap-2 max-h-28 overflow-y-auto pr-1">
              {INSPIRATION_PROMPTS.map((item, idx) => (
                <button
                  key={idx}
                  onClick={() => {
                    setPrompt(item.prompt);
                    setStyle(item.style);
                    setDuration(item.suggestedDuration);
                  }}
                  className="text-left p-2 rounded-lg bg-neutral-950 hover:bg-neutral-800/80 border border-neutral-800/80 transition-colors group"
                >
                  <div className="text-xs font-medium text-neutral-200 group-hover:text-indigo-300 truncate">
                    {item.title}
                  </div>
                  <div className="text-[11px] text-neutral-500 truncate mt-0.5">
                    {item.prompt}
                  </div>
                </button>
              ))}
            </div>
          </div>

          {/* Visual Style Selector */}
          <div>
            <label className="text-xs font-semibold text-neutral-300 block mb-1.5">
              Visual Animation Style
            </label>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {styleOptions.map((opt) => (
                <button
                  key={opt.id}
                  onClick={() => setStyle(opt.id)}
                  className={`p-2.5 rounded-lg border text-left transition-all ${
                    style === opt.id
                      ? 'bg-indigo-600/20 border-indigo-500 text-white shadow-sm'
                      : 'bg-neutral-950 border-neutral-800 text-neutral-400 hover:border-neutral-700 hover:text-neutral-200'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold truncate block">{opt.name}</span>
                    {style === opt.id && <Check className="w-3.5 h-3.5 text-indigo-400 shrink-0" />}
                  </div>
                  <div className="text-[10px] text-neutral-500 truncate mt-1">{opt.desc}</div>
                </button>
              ))}
            </div>
          </div>

          {/* Duration & Aspect Ratio Row */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-neutral-800">
            {/* Duration (5s to 900s / 15m) */}
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="text-xs font-semibold text-neutral-300 flex items-center gap-1.5">
                  <Clock className="w-3.5 h-3.5 text-indigo-400" />
                  Target Duration
                </label>
                <span className="font-mono tabular-nums text-xs text-indigo-300 font-bold">
                  {duration >= 60 ? `${(duration / 60).toFixed(1)} min (${duration}s)` : `${duration}s`}
                </span>
              </div>

              {/* Quick Duration Buttons */}
              <div className="flex items-center gap-1.5 mb-2.5 flex-wrap">
                {[
                  { sec: 5, label: '5s' },
                  { sec: 15, label: '15s' },
                  { sec: 30, label: '30s' },
                  { sec: 60, label: '60s Trailer' },
                  { sec: 180, label: '3m' },
                  { sec: 900, label: '15m' },
                ].map((opt) => (
                  <button
                    key={opt.sec}
                    onClick={() => setDuration(opt.sec)}
                    className={`px-2 py-0.5 rounded text-[10px] font-mono transition-colors ${
                      duration === opt.sec
                        ? 'bg-indigo-600 text-white font-bold'
                        : 'bg-neutral-800 text-neutral-400 hover:text-white'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>

              <input
                type="range"
                min="5"
                max="900"
                step="5"
                value={duration}
                onChange={(e) => setDuration(parseInt(e.target.value, 10))}
                className="w-full accent-indigo-500"
              />
            </div>

            {/* Aspect Ratio */}
            <div>
              <label className="text-xs font-semibold text-neutral-300 block mb-1.5">
                Aspect Ratio
              </label>
              <div className="grid grid-cols-3 gap-1.5">
                {[
                  { id: '16:9', label: '16:9 Landscape' },
                  { id: '9:16', label: '9:16 Vertical' },
                  { id: '1:1', label: '1:1 Square' },
                  { id: '4:5', label: '4:5 Portrait' },
                  { id: '21:9', label: '21:9 Ultrawide' },
                ].map((item) => (
                  <button
                    key={item.id}
                    onClick={() => setAspectRatio(item.id as AspectRatio)}
                    className={`py-1.5 px-2 rounded text-[11px] font-medium border truncate transition-colors ${
                      aspectRatio === item.id
                        ? 'bg-indigo-600/30 border-indigo-500 text-white font-semibold'
                        : 'bg-neutral-950 border-neutral-800 text-neutral-400 hover:text-white'
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>

        {/* Modal Footer */}
        <div className="flex items-center justify-between px-6 py-4 border-t border-neutral-800 bg-neutral-900/90">
          <div className="flex items-center gap-3 text-xs text-neutral-500">
            <div className="flex items-center gap-1.5">
              <ShieldCheck className="w-4 h-4 text-emerald-400" />
              <span>Local preview ready</span>
            </div>
            {onOpenAIHub && (
              <button
                type="button"
                onClick={onOpenAIHub}
                className="text-sky-400 hover:text-sky-300 font-medium whitespace-nowrap transition-colors"
              >
                Use Gemini + ChatGPT + Claude Hub
              </button>
            )}
          </div>

          <div className="flex items-center gap-3">
            <button
              onClick={onClose}
              disabled={isGenerating}
              className="px-4 py-2 text-xs text-neutral-400 hover:text-white font-medium transition-colors"
            >
              Cancel
            </button>

            <button
              onClick={handleGenerate}
              disabled={isGenerating || !prompt.trim()}
              className="flex items-center gap-2 px-5 py-2 text-xs font-semibold text-white bg-gradient-to-r from-violet-600 to-indigo-600 hover:from-violet-500 hover:to-indigo-500 disabled:opacity-50 rounded-lg shadow-md transition-all"
            >
              <Wand2 className="w-3.5 h-3.5" />
              <span>{isGenerating ? generationStep || 'Generating Video...' : 'Generate AI Video'}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
