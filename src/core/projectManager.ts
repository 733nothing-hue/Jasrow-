import {
  JarsowProject,
  CharacterProfile,
  ProductionEpisode,
  ProductionScene,
  ProductionShot,
} from '../types/jarsow';

export class ProjectManager {
  private static instance: ProjectManager;
  private currentProject: JarsowProject;

  private constructor() {
    this.currentProject = this.createDefaultProject();
  }

  public static getInstance(): ProjectManager {
    if (!ProjectManager.instance) {
      ProjectManager.instance = new ProjectManager();
    }
    return ProjectManager.instance;
  }

  public createDefaultProject(): JarsowProject {
    const now = Date.now();
    return {
      id: `proj_${now}`,
      name: 'Project Alpha (Anime Episode 1)',
      vision: {
        format: 'episode_15m',
        artStyle: '2d_hand_drawn_anime',
        targetResolution: { width: 1920, height: 1080, label: '1080p FHD' },
        targetFps: 24, // Traditional anime 24fps
      },
      synopsis: 'A pilot episode exploring character origins and world mechanics.',
      characters: [
        {
          id: 'char_1',
          name: 'Ren',
          archetype: 'Protagonist',
          description: 'Spirited young animator with wind-themed elemental abilities.',
          visualIdentityPrompt: 'Anime hero with messy cobalt blue hair, goggles around neck, worn leather jacket, athletic build, cel-shaded high contrast',
          seed: 42109,
        },
      ],
      episodes: [
        {
          id: 'ep_1',
          episodeNumber: 1,
          title: 'Episode 1: The Spark',
          synopsis: 'Introduction to Ren and the discovery of the ancient machine.',
          scenes: [
            {
              id: 'sc_1',
              sceneNumber: 1,
              title: 'Opening Sunrise at the Workshop',
              setting: 'Exterior rooftop overlooking animated city at dawn',
              narrativeDescription: 'Gentle wind blowing through clothes as the character gazes at the morning skyline.',
              targetDurationSeconds: 15,
              shots: [
                {
                  id: 'shot_1',
                  shotNumber: 1,
                  title: 'Wide Rooftop Establishing Shot',
                  prompt: 'Cinematic wide angle 2D hand-drawn anime shot of workshop rooftop at dawn, morning golden mist, gentle breeze moving laundry lines, Studio Ghibli inspired layout',
                  cameraMovement: 'pan_right',
                  focalLengthMm: 35,
                  durationSeconds: 5,
                  charactersInShot: ['char_1'],
                  backgroundStyle: 'watercolor_anime_bg',
                  transitionToNext: 'dissolve',
                },
              ],
            },
          ],
        },
      ],
      createdAt: now,
      updatedAt: now,
      version: 1,
    };
  }

  public getCurrentProject(): JarsowProject {
    return { ...this.currentProject };
  }

  public updateProjectMetadata(partial: Partial<JarsowProject>): JarsowProject {
    this.currentProject = {
      ...this.currentProject,
      ...partial,
      updatedAt: Date.now(),
      version: this.currentProject.version + 1,
    };
    return { ...this.currentProject };
  }

  public addCharacter(character: Omit<CharacterProfile, 'id'>): CharacterProfile {
    const id = `char_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`;
    const newChar: CharacterProfile = { ...character, id };
    this.currentProject.characters.push(newChar);
    this.currentProject.updatedAt = Date.now();
    return newChar;
  }

  public addScene(episodeId: string, scene: Omit<ProductionScene, 'id'>): ProductionScene {
    const episode = this.currentProject.episodes.find((e) => e.id === episodeId);
    if (!episode) {
      throw new Error(`Episode not found: ${episodeId}`);
    }

    const sceneId = `sc_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`;
    const newScene: ProductionScene = { ...scene, id: sceneId };
    episode.scenes.push(newScene);
    this.currentProject.updatedAt = Date.now();
    return newScene;
  }

  public addShotToScene(sceneId: string, shot: Omit<ProductionShot, 'id'>): ProductionShot {
    for (const ep of this.currentProject.episodes) {
      const scene = ep.scenes.find((s) => s.id === sceneId);
      if (scene) {
        const shotId = `shot_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`;
        const newShot: ProductionShot = { ...shot, id: shotId };
        scene.shots.push(newShot);
        this.currentProject.updatedAt = Date.now();
        return newShot;
      }
    }
    throw new Error(`Scene not found: ${sceneId}`);
  }

  /**
   * Export the entire project as a clean, versioned JSON backup
   */
  public exportProjectBackup(): string {
    return JSON.stringify(this.currentProject, null, 2);
  }

  /**
   * Import project from validated JSON string
   */
  public importProjectBackup(jsonString: string): JarsowProject {
    try {
      const parsed = JSON.parse(jsonString);
      if (!parsed.id || !parsed.name || !parsed.vision) {
        throw new Error('Invalid JARSOW project backup format: missing required headers.');
      }
      this.currentProject = parsed;
      return { ...this.currentProject };
    } catch (err: any) {
      throw new Error(`Failed to restore project backup: ${err.message}`);
    }
  }
}

export const projectManager = ProjectManager.getInstance();
