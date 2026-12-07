import { Project, UserOnboardingData } from '../types/index';
import { aiPlanningService } from './aiPlanningService';

export interface GeminiPlanningResponse {
  content: string;
  isLiveAi: boolean;
  model: string;
  provider?: string;
  stage: 'idea' | 'requirements' | 'planning' | 'finalize';
  suggestedResponses: string[];
  followUpQuestion?: {
    id: string;
    question: string;
    context?: string;
    options: string[];
  };
}

/**
 * Legacy service name preserved only as a thin delegation wrapper to the live OpenCode AI Planning Service.
 * Never returns hardcoded or mocked fallback responses.
 */
export class GeminiService {
  public async generatePlanningChat(
    userMessage: string,
    project: Project | null,
    history: { role: string; content: string }[] = [],
    onboarding?: UserOnboardingData | null
  ): Promise<GeminiPlanningResponse> {
    const res = await aiPlanningService.generatePlanningChat({
      userMessage,
      project,
      history,
      onboarding,
    });
    return {
      content: res.content,
      isLiveAi: res.isLiveAi,
      model: res.model,
      provider: res.provider,
      stage: res.stage,
      suggestedResponses: res.suggestedResponses,
      followUpQuestion: res.followUpQuestion,
    };
  }
}

export const geminiService = new GeminiService();
