import {
  User,
  Project,
  Requirement,
  Technology,
  TechComparisonGroup,
  ArchitectureNode,
  ArchitectureValidationReport,
  RoadmapPhase,
  ResourceItem,
  ProjectBlueprint,
  ProjectContext,
  ProjectComplexityInsight,
  ProjectReport,
  AiGenerationRecord,
  Message
} from '../types';

import { mapError, AppError } from './errorMapper';

const getApiBase = (): string => {
  const envUrl = (import.meta as any).env?.VITE_API_BASE_URL as string;
  if (envUrl && envUrl.trim()) {
    return envUrl.trim().replace(/\/+$/, '');
  }
  return '/api/v1';
};

const API_BASE = getApiBase();

class ApiClient {
  private token: string | null = null;

  constructor() {
    this.token = localStorage.getItem('sm_auth_token');
  }

  public setToken(token: string | null) {
    this.token = token;
    if (token) {
      localStorage.setItem('sm_auth_token', token);
    } else {
      localStorage.removeItem('sm_auth_token');
    }
  }

  public getToken() {
    return this.token;
  }

  private async request<T>(
    endpoint: string,
    options: RequestInit = {},
    context?: string,
    timeoutMs?: number
  ): Promise<T> {
    // Proactive offline check
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      throw mapError(new Error('Offline: No internet connection detected.'), context || endpoint);
    }

    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      ...(options.headers as Record<string, string> || {})
    };

    if (this.token) {
      headers['Authorization'] = `Bearer ${this.token}`;
    }

    const controller = new AbortController();
    const externalSignal = options.signal;
    let userAborted = false;
    const onExternalAbort = () => {
      userAborted = true;
      controller.abort();
    };
    if (externalSignal) {
      if (externalSignal.aborted) {
        throw mapError({ code: 'AI_ABORTED', message: 'Request cancelled by user.', statusCode: 499 }, context || endpoint);
      }
      externalSignal.addEventListener('abort', onExternalAbort, { once: true });
    }

    const timeoutDuration =
      timeoutMs ||
      (endpoint.includes('generate-plan') || endpoint.includes('regenerate-section') ? 75000 : 35000);
    const timeoutId = setTimeout(() => controller.abort(), timeoutDuration);

    try {
      const res = await fetch(`${API_BASE}${endpoint}`, {
        ...options,
        signal: controller.signal,
        headers
      });

      clearTimeout(timeoutId);
      const json = await res.json().catch(() => ({}));

      if (!res.ok) {
        const errorMsg = json.error || `HTTP error ${res.status}`;
        const errObj = {
          message: errorMsg,
          code: json.code,
          statusCode: res.status,
          status: res.status,
          data: json
        };
        const defaultContext =
          endpoint.startsWith('/auth') ? 'auth' :
          endpoint.includes('messages') ? 'ai-chat' :
          endpoint.includes('analyze-idea') || endpoint.includes('generate-plan') || endpoint.includes('regenerate-section') ? 'ai-planning' :
          endpoint;
        const errorContext = context || defaultContext;
        throw mapError(errObj, errorContext);
      }

      return json.data !== undefined ? json.data : json;
    } catch (err: any) {
      clearTimeout(timeoutId);
      if (externalSignal) {
        externalSignal.removeEventListener('abort', onExternalAbort);
      }
      if (err instanceof AppError) {
        throw err;
      }
      const defaultContext =
        endpoint.startsWith('/auth') ? 'auth' :
        endpoint.includes('messages') ? 'ai-chat' :
        endpoint.includes('analyze-idea') || endpoint.includes('generate-plan') || endpoint.includes('regenerate-section') ? 'ai-planning' :
        endpoint;
      const errorContext = context || defaultContext;
      if (err.name === 'AbortError') {
        if (userAborted) {
          throw mapError({ code: 'AI_ABORTED', message: 'Request cancelled by user.', statusCode: 499 }, errorContext);
        }
        throw mapError(new Error('Request timed out. Please check your connection and try again.'), errorContext);
      }
      console.warn(`API call ${endpoint} failed:`, err.message);
      throw mapError(err, errorContext);
    } finally {
      if (externalSignal) {
        externalSignal.removeEventListener('abort', onExternalAbort);
      }
    }
  }

  // Auth
  public async login(email: string, password: string): Promise<{ user: User; token: string }> {
    const data = await this.request<{ user: User; token: string }>(
      '/auth/login',
      {
        method: 'POST',
        body: JSON.stringify({ email, password })
      },
      'auth-login'
    );
    this.setToken(data.token);
    return data;
  }

  public async register(
    input: string | { name: string; username?: string; email: string; password: string; confirmPassword?: string },
    email?: string,
    password?: string
  ): Promise<{ user: User; token?: string; requiresVerification?: boolean; emailDelivery?: any }> {
    const payload = typeof input === 'string'
      ? { name: input, email, password }
      : input;
    const data = await this.request<{ user: User; token?: string; requiresVerification?: boolean; emailDelivery?: any }>(
      '/auth/register',
      {
        method: 'POST',
        body: JSON.stringify(payload)
      },
      'auth-register'
    );
    if (data.token) {
      this.setToken(data.token);
    }
    return data;
  }

  public async saveOnboarding(data: any): Promise<User> {
    const res = await this.request<User>(
      '/auth/onboarding',
      {
        method: 'POST',
        body: JSON.stringify(data)
      },
      'auth'
    );
    return res;
  }

  public async getMe(): Promise<User> {
    return this.request<User>('/auth/me', {}, 'auth-session');
  }

  public async verifyEmail(token: string): Promise<{ user?: User; alreadyVerified?: boolean; message?: string }> {
    return this.request('/auth/verify-email', {
      method: 'POST',
      body: JSON.stringify({ token }),
    }, 'auth');
  }

  public async resendVerification(email?: string): Promise<{ message?: string; alreadyVerified?: boolean }> {
    return this.request('/auth/resend-verification', {
      method: 'POST',
      body: JSON.stringify(email ? { email } : {}),
    }, 'auth');
  }

  public async forgotPassword(email: string): Promise<{ message?: string }> {
    return this.request('/auth/forgot-password', {
      method: 'POST',
      body: JSON.stringify({ email }),
    }, 'auth');
  }

  public async validateResetToken(token: string): Promise<{ valid: boolean }> {
    return this.request(`/auth/reset-password/validate?token=${encodeURIComponent(token)}`, {}, 'auth');
  }

  public async resetPassword(token: string, password: string, confirmPassword: string): Promise<{ message?: string }> {
    return this.request('/auth/reset-password', {
      method: 'POST',
      body: JSON.stringify({ token, password, confirmPassword }),
    }, 'auth');
  }

  public async getProjectInvitations(projectId: string): Promise<{ invitations: any[]; collaborators: any[] }> {
    return this.request(`/projects/${projectId}/invitations`);
  }

  public async createProjectInvitation(projectId: string, email: string, role: 'editor' | 'viewer'): Promise<any> {
    return this.request(`/projects/${projectId}/invitations`, {
      method: 'POST',
      body: JSON.stringify({ email, role }),
    });
  }

  public async revokeProjectInvitation(projectId: string, inviteId: string): Promise<void> {
    await this.request(`/projects/${projectId}/invitations/${inviteId}`, { method: 'DELETE' });
  }

  public async validateInvitation(token: string): Promise<{
    id: string;
    projectName: string;
    inviterName: string;
    role: 'editor' | 'viewer';
    inviteeEmailHint: string;
    expiresAt: string;
    status: string;
  }> {
    return this.request(`/invitations/validate?token=${encodeURIComponent(token)}`);
  }

  public async acceptInvitation(token: string): Promise<{ invitation: any; projectId?: string }> {
    return this.request('/invitations/accept', {
      method: 'POST',
      body: JSON.stringify({ token }),
    });
  }

  public async rejectInvitation(token: string): Promise<{ invitation: any }> {
    return this.request('/invitations/reject', {
      method: 'POST',
      body: JSON.stringify({ token }),
    });
  }

  public logout() {
    this.setToken(null);
  }

  // Projects
  public async getProjects(): Promise<Project[]> {
    return this.request<Project[]>('/projects');
  }

  public async getProjectById(id: string): Promise<Project> {
    return this.request<Project>(`/projects/${id}`);
  }

  public async createProject(
    input: string | (Partial<Project> & { name: string }),
    description?: string
  ): Promise<Project> {
    const payload = typeof input === 'string'
      ? { name: input, description }
      : input;
    return this.request<Project>('/projects', {
      method: 'POST',
      body: JSON.stringify(payload)
    });
  }

  public async updateProject(id: string, updates: Partial<Project>): Promise<Project> {
    return this.request<Project>(`/projects/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(updates)
    });
  }

  public async deleteProject(id: string): Promise<void> {
    await this.request(`/projects/${id}`, { method: 'DELETE' });
  }

  // Messages
  public async getMessages(projectId: string): Promise<Message[]> {
    return this.request<Message[]>(`/projects/${projectId}/messages`);
  }

  public async sendMessage(
    projectId: string,
    content: string,
    signal?: AbortSignal
  ): Promise<{ userMessage: Message; assistantMessage: Message; generation?: AiGenerationRecord }> {
    return this.request<{ userMessage: Message; assistantMessage: Message; generation?: AiGenerationRecord }>(
      `/projects/${projectId}/messages`,
      {
        method: 'POST',
        body: JSON.stringify({ content }),
        signal,
      },
      'ai-chat',
      50000
    );
  }

  public async streamMessage(
    projectId: string,
    content: string,
    callbacks: {
      onStart?: (meta: { generationId?: string; model?: string; provider?: string; stage?: string }) => void;
      onDelta?: (text: string) => void;
      onComplete?: (data: { userMessage: Message; assistantMessage: Message; generation?: AiGenerationRecord }) => void;
    },
    signal?: AbortSignal
  ): Promise<{ userMessage: Message; assistantMessage: Message; generation?: AiGenerationRecord }> {
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      throw mapError(new Error('Offline: No internet connection detected.'), 'ai-chat');
    }

    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      Accept: 'text/event-stream',
    };
    if (this.token) {
      headers['Authorization'] = `Bearer ${this.token}`;
    }

    const res = await fetch(`${API_BASE}/projects/${projectId}/messages/stream`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ content }),
      signal,
    });

    if (!res.ok) {
      const json = await res.json().catch(() => ({}));
      throw mapError(
        {
          message: json.error || `HTTP error ${res.status}`,
          code: json.code,
          statusCode: res.status,
          status: res.status,
          data: json,
        },
        'ai-chat'
      );
    }

    if (!res.body) {
      // Fallback to non-streaming endpoint if browser lacks readable stream body
      const result = await this.sendMessage(projectId, content, signal);
      callbacks.onComplete?.(result);
      return result;
    }

    const reader = res.body.getReader();
    const decoder = new TextDecoder('utf-8');
    let buffer = '';
    let finalResult: { userMessage: Message; assistantMessage: Message; generation?: AiGenerationRecord } | null = null;
    let currentEvent = 'message';

    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split(/\r?\n/);
        buffer = lines.pop() || '';

        for (const line of lines) {
          if (line.startsWith('event:')) {
            currentEvent = line.slice(6).trim();
          } else if (line.startsWith('data:')) {
            const rawData = line.slice(5).trim();
            if (!rawData) continue;
            let parsed: any = null;
            try {
              parsed = JSON.parse(rawData);
            } catch {
              continue;
            }

            if (currentEvent === 'start') {
              callbacks.onStart?.(parsed);
            } else if (currentEvent === 'delta' && typeof parsed?.text === 'string') {
              callbacks.onDelta?.(parsed.text);
            } else if (currentEvent === 'complete') {
              finalResult = parsed;
              callbacks.onComplete?.(parsed);
            } else if (currentEvent === 'error') {
              throw mapError(
                {
                  message: parsed?.error || 'Live AI streaming error.',
                  code: parsed?.code || 'AI_UNAVAILABLE',
                  statusCode: parsed?.statusCode || 502,
                },
                'ai-chat'
              );
            }
          } else if (line.trim() === '') {
            currentEvent = 'message';
          }
        }
      }
    } catch (err: any) {
      if (err instanceof AppError) throw err;
      if (err?.name === 'AbortError' || signal?.aborted) {
        throw mapError({ code: 'AI_ABORTED', message: 'AI chat request cancelled.', statusCode: 499 }, 'ai-chat');
      }
      throw mapError(err, 'ai-chat');
    }

    if (!finalResult) {
      throw mapError(
        { code: 'AI_MALFORMED_RESPONSE', message: 'AI stream ended before completing response.', statusCode: 502 },
        'ai-chat'
      );
    }
    return finalResult;
  }

  // Live AI Planning Intelligence
  public async analyzeIdea(projectId: string, prompt: string, signal?: AbortSignal): Promise<any> {
    return this.request(
      `/projects/${projectId}/analyze-idea`,
      {
        method: 'POST',
        body: JSON.stringify({ prompt }),
        signal,
      },
      'ai-planning',
      50000
    );
  }

  public async generatePlan(
    projectId: string,
    idempotencyKey?: string,
    requestId?: string,
    signal?: AbortSignal,
    onStageChange?: (stage: string) => void
  ): Promise<any> {
    // Execute multi-wave live AI generation in 5 fast Vercel-safe steps (<25s each)
    onStageChange?.('Understanding your project requirements...');
    const analyzed = await this.request<any>(
      `/projects/${projectId}/generate-plan`,
      {
        method: 'POST',
        headers: idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : undefined,
        body: JSON.stringify({
          step: 'analyze',
          ...(idempotencyKey ? { idempotencyKey } : {}),
          ...(requestId ? { requestId } : {}),
        }),
        signal,
      },
      'ai-planning',
      60000
    );

    if (analyzed?.report) {
      return analyzed;
    }

    const generationId = analyzed?.generationId || requestId;

    onStageChange?.('Scoping functional and non-functional requirements...');
    await this.request<any>(
      `/projects/${projectId}/generate-plan`,
      {
        method: 'POST',
        body: JSON.stringify({
          step: 'requirements',
          ...(generationId ? { requestId: generationId } : {}),
        }),
        signal,
      },
      'ai-planning',
      60000
    );

    onStageChange?.('Evaluating requirements and comparing suitable technologies...');
    await this.request<any>(
      `/projects/${projectId}/generate-plan`,
      {
        method: 'POST',
        body: JSON.stringify({
          step: 'tech-stack',
          ...(generationId ? { requestId: generationId } : {}),
        }),
        signal,
      },
      'ai-planning',
      60000
    );

    onStageChange?.('Designing application architecture & AI delivery roadmap...');
    await this.request<any>(
      `/projects/${projectId}/generate-plan`,
      {
        method: 'POST',
        body: JSON.stringify({
          step: 'design',
          ...(generationId ? { requestId: generationId } : {}),
        }),
        signal,
      },
      'ai-planning',
      60000
    );

    onStageChange?.('Validating generated output and saving blueprint...');
    return this.request<any>(
      `/projects/${projectId}/generate-plan`,
      {
        method: 'POST',
        headers: idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : undefined,
        body: JSON.stringify({
          step: 'finalize',
          ...(idempotencyKey ? { idempotencyKey } : {}),
          ...(generationId ? { requestId: generationId } : {}),
        }),
        signal,
      },
      'ai-planning',
      30000
    );
  }

  public async regenerateSection(
    projectId: string,
    section: 'requirements' | 'tech-stack' | 'architecture' | 'roadmap',
    instructions?: string,
    signal?: AbortSignal
  ): Promise<any> {
    return this.request(
      `/projects/${projectId}/regenerate-section`,
      {
        method: 'POST',
        body: JSON.stringify({ section, instructions }),
        signal,
      },
      'ai-planning',
      65000
    );
  }

  public async getAiRequestStatus(projectId: string, requestId: string): Promise<AiGenerationRecord> {
    return this.request<AiGenerationRecord>(`/projects/${projectId}/ai-requests/${requestId}`);
  }

  public async getAiHistory(projectId: string): Promise<{
    generations: AiGenerationRecord[];
    currentVersion: number;
    previousVersions: any[];
  }> {
    return this.request(`/projects/${projectId}/ai-history`);
  }

  public async getReports(): Promise<ProjectReport[]> {
    return this.request<ProjectReport[]>('/reports');
  }

  public async getProjectReports(projectId: string): Promise<ProjectReport[]> {
    return this.request<ProjectReport[]>(`/projects/${projectId}/reports`);
  }

  public async getReportById(reportId: string): Promise<{ report: ProjectReport; project: Project }> {
    return this.request<{ report: ProjectReport; project: Project }>(`/reports/${reportId}`);
  }

  public async retryReportNotification(reportId: string): Promise<{ report: ProjectReport; emailDelivered?: boolean; note?: string }> {
    return this.request(`/reports/${reportId}/retry-notification`, { method: 'POST' });
  }

  // Domain queries
  public async getRequirements(projectId: string): Promise<Requirement[]> {
    return this.request<Requirement[]>(`/projects/${projectId}/requirements`);
  }

  public async createRequirement(projectId: string, req: Omit<Requirement, 'id' | 'projectId'>): Promise<Requirement> {
    return this.request<Requirement>(`/projects/${projectId}/requirements`, {
      method: 'POST',
      body: JSON.stringify(req)
    });
  }

  public async updateRequirement(projectId: string, reqId: string, updates: Partial<Requirement>): Promise<Requirement> {
    return this.request<Requirement>(`/projects/${projectId}/requirements/${reqId}`, {
      method: 'PUT',
      body: JSON.stringify(updates)
    });
  }

  public async deleteRequirement(projectId: string, reqId: string): Promise<void> {
    await this.request(`/projects/${projectId}/requirements/${reqId}`, {
      method: 'DELETE'
    });
  }

  public async getTechStack(projectId: string): Promise<Technology[]> {
    return this.request<Technology[]>(`/projects/${projectId}/tech-stack`);
  }

  public async getComparisons(projectId: string, category?: string): Promise<TechComparisonGroup> {
    const query = category ? `?category=${encodeURIComponent(category)}` : '';
    return this.request<TechComparisonGroup>(`/projects/${projectId}/comparisons${query}`);
  }

  public async getProjectContext(projectId: string): Promise<ProjectContext> {
    return this.request<ProjectContext>(`/projects/${projectId}/context`);
  }

  public async validateArchitecture(projectId: string): Promise<ArchitectureValidationReport> {
    return this.request<ArchitectureValidationReport>(`/projects/${projectId}/architecture/validate`);
  }

  public async getProjectRisks(projectId: string): Promise<ProjectComplexityInsight> {
    return this.request<ProjectComplexityInsight>(`/projects/${projectId}/insights/risks`);
  }

  public async getArchitecture(projectId: string): Promise<ArchitectureNode[]> {
    return this.request<ArchitectureNode[]>(`/projects/${projectId}/architecture`);
  }

  public async getRoadmap(projectId: string): Promise<RoadmapPhase[]> {
    return this.request<RoadmapPhase[]>(`/projects/${projectId}/roadmap`);
  }

  public async getResources(projectId: string): Promise<ResourceItem[]> {
    return this.request<ResourceItem[]>(`/projects/${projectId}/resources`);
  }

  public async getBlueprint(projectId: string): Promise<ProjectBlueprint> {
    return this.request<ProjectBlueprint>(`/projects/${projectId}/blueprint`);
  }

  public async getProjectPlan(projectId: string) {
    const [requirements, technologies, comparisons, architecture, roadmap, resources, blueprint, context, validation, risks] = await Promise.allSettled([
      this.getRequirements(projectId),
      this.getTechStack(projectId),
      this.getComparisons(projectId),
      this.getArchitecture(projectId),
      this.getRoadmap(projectId),
      this.getResources(projectId),
      this.getBlueprint(projectId),
      this.getProjectContext(projectId),
      this.validateArchitecture(projectId),
      this.getProjectRisks(projectId)
    ]);
    return {
      requirements: requirements.status === 'fulfilled' ? requirements.value : [],
      technologies: technologies.status === 'fulfilled' ? technologies.value : [],
      comparisons: comparisons.status === 'fulfilled' ? comparisons.value : null,
      architecture: architecture.status === 'fulfilled' ? architecture.value : [],
      roadmap: roadmap.status === 'fulfilled' ? roadmap.value : [],
      resources: resources.status === 'fulfilled' ? resources.value : [],
      blueprint: blueprint.status === 'fulfilled' ? blueprint.value : null,
      context: context.status === 'fulfilled' ? context.value : null,
      validation: validation.status === 'fulfilled' ? validation.value : null,
      risks: risks.status === 'fulfilled' ? risks.value : null,
    };
  }
}

export const api = new ApiClient();
