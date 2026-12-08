import {
  Project,
  Requirement,
  Technology,
  TechComparisonGroup,
  ArchitectureNode,
  ArchitectureDesignDetails,
  RoadmapPhase,
  ResourceItem,
  IdeaAnalysisResult,
  ProjectContext,
  ArchitectureValidationReport,
  ProjectComplexityInsight,
  ProjectStage,
  UserOnboardingData,
  AiProviderUsage,
} from '../types/index';
import { openCodeAiService, sanitizeUserPrompt } from './openCodeAiService';
import {
  validateChatTurnResponse,
  validateIdeaAnalysis,
  validateRequirementsList,
  validateTechStackPayload,
  validateComparisonGroup,
  validateArchitectureAndRisksPayload,
  validateRoadmapAndResourcesPayload,
} from './aiSchemas';

function formatOnboardingContext(onboarding?: UserOnboardingData | null): string {
  if (!onboarding) return 'Not specified (do not invent developer preferences).';
  const parts: string[] = [];
  if (onboarding.roles?.length) parts.push(`Roles: ${onboarding.roles.join(', ')}`);
  if (onboarding.technicalBackground) parts.push(`Technical background: ${onboarding.technicalBackground}`);
  if (onboarding.experienceLevel) parts.push(`Experience level: ${onboarding.experienceLevel}`);
  if (onboarding.familiarTechnologies?.length || onboarding.customTechnologies) {
    const techs = [...(onboarding.familiarTechnologies || []), onboarding.customTechnologies]
      .filter(Boolean)
      .join(', ');
    parts.push(`Familiar/preferred technologies: ${techs}`);
  }
  if (onboarding.goals?.length) parts.push(`User goals: ${onboarding.goals.join(', ')}`);
  return parts.join(' | ');
}

function formatProjectContextBlock(project: Project | null): string {
  if (!project) return 'Project Name: New Project';
  return [
    `Project Name: ${sanitizeUserPrompt(project.name, 200)}`,
    project.category ? `Category: ${sanitizeUserPrompt(project.category, 120)}` : '',
    project.description ? `Description: ${sanitizeUserPrompt(project.description, 1500)}` : '',
    project.problemStatement ? `Problem Statement: ${sanitizeUserPrompt(project.problemStatement, 1500)}` : '',
    project.summary?.primaryUsers?.length
      ? `Stated Target Users: ${project.summary.primaryUsers.map((u) => sanitizeUserPrompt(u, 100)).join(', ')}`
      : '',
    project.summary?.goals?.length
      ? `Stated Objectives: ${project.summary.goals.map((g) => sanitizeUserPrompt(g, 200)).join('; ')}`
      : '',
  ]
    .filter(Boolean)
    .join('\n');
}

export function sumUsage(usages: AiProviderUsage[]): AiProviderUsage {
  const last = usages[usages.length - 1];
  return {
    promptTokens: usages.reduce((acc, u) => acc + (u?.promptTokens || 0), 0),
    completionTokens: usages.reduce((acc, u) => acc + (u?.completionTokens || 0), 0),
    totalTokens: usages.reduce((acc, u) => acc + (u?.totalTokens || 0), 0),
    latencyMs: usages.reduce((acc, u) => acc + (u?.latencyMs || 0), 0),
    model: last?.model || openCodeAiService.getPrimaryModel(),
    provider: last?.provider || openCodeAiService.getProviderName(),
  };
}

export class AiPlanningService {
  /**
   * Live AI conversational planning response (non-streaming JSON contract).
   */
  public async generatePlanningChat(params: {
    userMessage: string;
    project: Project | null;
    history: Array<{ role: string; content: string }>;
    onboarding?: UserOnboardingData | null;
    signal?: AbortSignal;
  }): Promise<{
    content: string;
    stage: ProjectStage;
    suggestedResponses: string[];
    followUpQuestion?: { id: string; question: string; context?: string; options: string[] };
    isLiveAi: boolean;
    model: string;
    provider: string;
    usage: AiProviderUsage;
  }> {
    const cleanMessage = sanitizeUserPrompt(params.userMessage, 4000);
    const historyText = params.history
      .slice(-10)
      .map((m) => `${m.role.toUpperCase()}: ${sanitizeUserPrompt(m.content, 1000)}`)
      .join('\n');

    const systemPrompt = `You are StackMatch AI — a principal software architect and product planning advisor.
Your job is to understand the user's real project requirements conversationally, ask clarifying follow-up questions when details are missing (users, auth, data, real-time, AI, hosting, budget, constraints), never invent user preferences, and give concrete, project-specific engineering guidance.

Return JSON with this exact schema:
{
  "reply": "2-3 concise, high-signal paragraphs tailored specifically to this project and user message.",
  "stage": "idea" | "requirements" | "planning" | "finalize",
  "suggestedResponses": ["2-3 short next-step replies or answers the user can click"],
  "followUpQuestion": {
    "id": "fq_1",
    "question": "One sharp clarifying question if important requirements are still missing (optional if everything is clear)",
    "context": "Why this decision matters architecturally",
    "options": ["Option A", "Option B", "Option C"]
  }
}`;

    const userPrompt = `<PROJECT_CONTEXT>
${formatProjectContextBlock(params.project)}
User Profile: ${formatOnboardingContext(params.onboarding)}
</PROJECT_CONTEXT>

<CONVERSATION_HISTORY>
${historyText || 'No prior turns.'}
</CONVERSATION_HISTORY>

<USER_INPUT>
${cleanMessage}
</USER_INPUT>`;

    const result = await openCodeAiService.structuredJson({
      systemPrompt,
      userPrompt,
      validate: validateChatTurnResponse,
      model: openCodeAiService.getFastModel(),
      temperature: 0.45,
      maxTokens: 1400,
      signal: params.signal,
    });

    return {
      content: result.data.reply,
      stage: result.data.stage,
      suggestedResponses: result.data.suggestedResponses,
      followUpQuestion: result.data.followUpQuestion,
      isLiveAi: true,
      model: result.model,
      provider: result.provider,
      usage: result.usage,
    };
  }

  /**
   * Streams a live conversational planning reply via SSE while extracting structured metadata at the tail.
   */
  public async streamPlanningChat(params: {
    userMessage: string;
    project: Project | null;
    history: Array<{ role: string; content: string }>;
    onboarding?: UserOnboardingData | null;
    signal?: AbortSignal;
    onTextDelta: (delta: string) => void;
  }): Promise<{
    content: string;
    stage: ProjectStage;
    suggestedResponses: string[];
    followUpQuestion?: { id: string; question: string; context?: string; options: string[] };
    isLiveAi: boolean;
    model: string;
    provider: string;
    usage: AiProviderUsage;
  }> {
    const cleanMessage = sanitizeUserPrompt(params.userMessage, 4000);
    const historyMsgs = params.history.slice(-8).map((m) => ({
      role: (m.role === 'assistant' ? 'assistant' : 'user') as 'user' | 'assistant',
      content: sanitizeUserPrompt(m.content, 1500),
    }));

    const systemPrompt = `You are StackMatch AI — a principal software architect and product planning advisor.
Project Context:
${formatProjectContextBlock(params.project)}
User Profile: ${formatOnboardingContext(params.onboarding)}

Instructions:
1. Respond directly to the user's message with tailored, project-specific engineering analysis (2-3 crisp paragraphs, plain readable text or light bullets).
2. Clearly distinguish confirmed requirements from open questions. Never invent user preferences.
3. Ask 1-2 meaningful follow-up questions if critical scoping details (auth, database, scale, budget, deployment, real-time/AI needs) are still unconfirmed.
4. At the very end of your response, on a new line, output exactly:
---METADATA---
{"stage":"idea|requirements|planning|finalize","suggestedResponses":["chip 1","chip 2","chip 3"],"followUpQuestion":{"id":"fq_1","question":"...","context":"...","options":["...","..."]}}
Keep the JSON valid on one line after ---METADATA---.`;

    const DELIM = '---METADATA---';
    let buffer = '';
    let metadataReached = false;

    const streamRes = await openCodeAiService.streamChatCompletion({
      model: openCodeAiService.getFastModel(),
      temperature: 0.45,
      maxTokens: 1600,
      signal: params.signal,
      messages: [
        { role: 'system', content: systemPrompt },
        ...historyMsgs,
        { role: 'user', content: cleanMessage },
      ],
      onDelta: (delta) => {
        if (metadataReached) {
          buffer += delta;
          return;
        }
        buffer += delta;
        const delimIdx = buffer.indexOf(DELIM);
        if (delimIdx !== -1) {
          const safeText = buffer.slice(0, delimIdx);
          if (safeText) params.onTextDelta(safeText);
          buffer = buffer.slice(delimIdx + DELIM.length);
          metadataReached = true;
          return;
        }
        if (buffer.length > DELIM.length) {
          const flushLen = buffer.length - DELIM.length;
          params.onTextDelta(buffer.slice(0, flushLen));
          buffer = buffer.slice(flushLen);
        }
      },
    });

    if (!metadataReached && buffer) {
      params.onTextDelta(buffer);
    }

    let replyText = streamRes.content;
    let stage: ProjectStage = 'requirements';
    let suggestedResponses: string[] = [];
    let followUpQuestion: { id: string; question: string; context?: string; options: string[] } | undefined;

    const splitIdx = streamRes.content.indexOf(DELIM);
    if (splitIdx !== -1) {
      replyText = streamRes.content.slice(0, splitIdx).trim();
      const rawMeta = streamRes.content.slice(splitIdx + DELIM.length).trim();
      try {
        const metaParsed = JSON.parse(rawMeta.replace(/```json|```/gi, '').trim());
        const validatedMeta = validateChatTurnResponse({
          reply: replyText || 'Analysis complete.',
          ...metaParsed,
        });
        stage = validatedMeta.stage;
        suggestedResponses = validatedMeta.suggestedResponses;
        followUpQuestion = validatedMeta.followUpQuestion;
      } catch {
        // Metadata tail parse failed; keep real streamed prose intact
      }
    }

    return {
      content: replyText,
      stage,
      suggestedResponses,
      followUpQuestion,
      isLiveAi: true,
      model: streamRes.model,
      provider: streamRes.provider,
      usage: streamRes.usage,
    };
  }

  /**
   * Performs live AI project requirement analysis from natural language inputs.
   */
  public async analyzeIdea(
    prompt: string,
    projectName: string = 'Untitled Project',
    options?: {
      project?: Project | null;
      onboarding?: UserOnboardingData | null;
      signal?: AbortSignal;
    }
  ): Promise<{ analysis: IdeaAnalysisResult; usage: AiProviderUsage; model: string; provider: string }> {
    const cleanPrompt = sanitizeUserPrompt(prompt, 6000);
    const systemPrompt = `You are StackMatch Requirement Analysis Engine.
Analyze the user's actual project description and context.
NEVER fabricate user preferences. Clearly separate CONFIRMED requirements from ASSUMPTIONS and MISSING INFORMATION.

Return strictly valid JSON matching:
{
  "problemStatement": "string",
  "objectives": ["string"],
  "mainGoals": ["string"],
  "targetUsers": ["string"],
  "proposedSolution": "string",
  "platformRequirements": ["string"],
  "coreFeatures": ["string"],
  "optionalFeatures": ["string"],
  "confirmedRequirements": ["explicitly confirmed points from user input"],
  "constraints": ["technical, budget, security, compliance, or latency constraints"],
  "assumptions": ["explicitly stated assumptions where user did not specify"],
  "risks": ["key project risks"],
  "unresolvedQuestions": ["missing info needed to refine architecture"],
  "followUpQuestions": [
    {
      "id": "q_1",
      "question": "meaningful follow-up question",
      "context": "why this matters",
      "options": ["Option 1", "Option 2", "Option 3"]
    }
  ]
}`;

    const userPrompt = `<PROJECT_METADATA>
Project Name: ${sanitizeUserPrompt(projectName, 200)}
${options?.project ? formatProjectContextBlock(options.project) : ''}
User Profile: ${formatOnboardingContext(options?.onboarding)}
</PROJECT_METADATA>

<USER_REQUIREMENTS_INPUT>
${cleanPrompt}
</USER_REQUIREMENTS_INPUT>`;

    const result = await openCodeAiService.structuredJson({
      systemPrompt,
      userPrompt,
      validate: validateIdeaAnalysis,
      model: openCodeAiService.getPrimaryModel(),
      temperature: 0.25,
      maxTokens: 2400,
      signal: options?.signal,
    });

    return {
      analysis: result.data,
      usage: result.usage,
      model: result.model,
      provider: result.provider,
    };
  }

  /**
   * Generates tailored functional & non-functional requirements via live AI.
   */
  public async generateRequirements(params: {
    project: Project;
    analysis?: IdeaAnalysisResult | null;
    prompt: string;
    onboarding?: UserOnboardingData | null;
    signal?: AbortSignal;
  }): Promise<{ requirements: Requirement[]; usage: AiProviderUsage; model: string; provider: string }> {
    const systemPrompt = `You are StackMatch Requirements Architect.
Generate 6 concise, high-impact functional and non-functional requirements tailored strictly to this project. Keep descriptions crisp (1-2 sentences).

Return strictly valid JSON:
{
  "requirements": [
    {
      "title": "string",
      "description": "concise 1-2 sentence spec",
      "type": "functional" | "non-functional",
      "priority": "high" | "medium" | "low",
      "category": "string",
      "userStory": "As a <role>, I want ... so that ...",
      "acceptanceCriteria": ["testable criterion 1", "testable criterion 2"],
      "isMvpScope": true | false
    }
  ]
}`;

    const userPrompt = `<PROJECT>
${formatProjectContextBlock(params.project)}
User Profile: ${formatOnboardingContext(params.onboarding)}
</PROJECT>
${
  params.analysis
    ? `<IDEA_ANALYSIS>
Problem: ${params.analysis.problemStatement}
Target Users: ${params.analysis.targetUsers.join(', ')}
Platforms: ${params.analysis.platformRequirements.join(', ')}
Core Features: ${(params.analysis.coreFeatures || []).join(', ')}
Constraints: ${params.analysis.constraints.join('; ')}
</IDEA_ANALYSIS>`
    : ''
}
<CONVERSATION_AND_NOTES>
${sanitizeUserPrompt(params.prompt, 4000)}
</CONVERSATION_AND_NOTES>`;

    const result = await openCodeAiService.structuredJson({
      systemPrompt,
      userPrompt,
      validate: (raw) => validateRequirementsList(raw, params.project.id),
      model: openCodeAiService.getPrimaryModel(),
      temperature: 0.25,
      maxTokens: 2600,
      signal: params.signal,
    });

    return {
      requirements: result.data,
      usage: result.usage,
      model: result.model,
      provider: result.provider,
    };
  }

  /**
   * Generates dynamic technology stack recommendations and side-by-side comparison matrix via live AI.
   */
  public async recommendTechStack(params: {
    project: Project;
    requirements: Requirement[];
    analysis?: IdeaAnalysisResult | null;
    onboarding?: UserOnboardingData | null;
    signal?: AbortSignal;
  }): Promise<{
    technologies: Technology[];
    comparisons: TechComparisonGroup;
    estimatedComplexity: 'Low' | 'Medium' | 'High';
    estimatedTimeline: string;
    budgetEstimate: string;
    usage: AiProviderUsage;
    model: string;
    provider: string;
  }> {
    const reqSummary = params.requirements
      .map((r) => `- [${r.type}/${r.priority}] ${r.title}: ${r.description}`)
      .join('\n');

    const systemPrompt = `You are StackMatch Principal Stack Advisor.
Select 5 to 6 essential, high-impact technologies dynamically based ONLY on the actual project requirements, constraints, scale, and developer profile. Keep each array concise (2 short bullets) and descriptions 1-2 sentences.
CRITICAL RULES:
1. Evaluate across Frontend, Backend, Database, Authentication, Cloud & Hosting, DevOps, and AI Integration / Real-Time / Payments / Mobile ONLY when the project actually needs them.
2. Avoid fabricated benchmark numbers or invented pricing claims.
3. Explain WHY each chosen technology is more suitable than alternatives for THIS project.

Return strictly valid JSON:
{
  "estimatedComplexity": "Low" | "Medium" | "High",
  "estimatedTimeline": "AI estimate: X-Y weeks/months (depends on team size)",
  "budgetEstimate": "Qualitative cloud/tooling cost profile estimate",
  "technologies": [
    {
      "name": "string",
      "category": "Frontend" | "Backend" | "Database" | "Authentication" | "Payments" | "Deployment" | "DevOps" | "Cloud & Hosting" | "AI Integration" | "Mobile" | "Storage" | "Monitoring" | "Caching" | "Real-Time",
      "tagline": "concise reason for selection",
      "description": "detailed explanation for this project",
      "matchScore": 88,
      "isRecommended": true,
      "complexity": "Low" | "Medium" | "High",
      "costConsiderations": "open-source / managed tier cost considerations",
      "compatibility": ["compatible technologies in this stack"],
      "roleInArchitecture": "exact role in this system",
      "integrationConsiderations": ["integration detail 1", "integration detail 2"],
      "whyRecommended": ["reason 1 tied to requirements", "reason 2"],
      "benefits": ["advantage 1", "advantage 2"],
      "tradeOffs": ["limitation / trade-off 1", "limitation 2"],
      "alternatives": ["alt 1", "alt 2"],
      "realWorldUsage": "verified industry adoption examples",
      "officialDocsUrl": "https://...",
      "scoringCriteriaExplanation": "why this matchScore was assigned",
      "keyInfo": {
        "category": "string",
        "type": "string",
        "license": "string",
        "learningCurve": "Easy" | "Medium" | "Hard",
        "scalability": "Good" | "High" | "Very High" | "Excellent",
        "ecosystem": "Moderate" | "High" | "Very High",
        "costProfile": "Low / Open-Source" | "Moderate / Tiered" | "High / Enterprise"
      },
      "metrics": { "popularity": 90, "easeOfLearning": 80, "scalability": 90, "ecosystem": 92 }
    }
  ],
  "comparisons": {
    "category": "Primary Database or Core Decision",
    "title": "Project-specific comparison title",
    "technologies": [
      {
        "name": "Recommended option",
        "matchScore": 92,
        "dataStructure": "string",
        "relationships": "string",
        "scalability": "string",
        "learningCurve": "Easy|Medium|Hard",
        "bestFor": "string",
        "realWorldUsage": "string",
        "community": "string",
        "isRecommended": true,
        "tradeOffs": "string"
      },
      { "name": "Alternative 1", "matchScore": 84, "scalability": "string", "learningCurve": "string", "bestFor": "string", "realWorldUsage": "string", "community": "string", "isRecommended": false, "tradeOffs": "string" },
      { "name": "Alternative 2", "matchScore": 78, "scalability": "string", "learningCurve": "string", "bestFor": "string", "realWorldUsage": "string", "community": "string", "isRecommended": false, "tradeOffs": "string" }
    ]
  }
}`;

    const userPrompt = `<PROJECT>
${formatProjectContextBlock(params.project)}
User Profile: ${formatOnboardingContext(params.onboarding)}
</PROJECT>
${params.analysis ? `<ANALYSIS>\nProblem: ${params.analysis.problemStatement}\nPlatforms: ${params.analysis.platformRequirements.join(', ')}\nConstraints: ${params.analysis.constraints.join('; ')}\n</ANALYSIS>` : ''}
<REQUIREMENTS>
${reqSummary || 'Use project description and context above.'}
</REQUIREMENTS>`;

    const result = await openCodeAiService.structuredJson({
      systemPrompt,
      userPrompt,
      validate: (raw) => validateTechStackPayload(raw, params.project.name),
      model: openCodeAiService.getPrimaryModel(),
      temperature: 0.25,
      maxTokens: 4500,
      signal: params.signal,
    });

    return {
      ...result.data,
      usage: result.usage,
      model: result.model,
      provider: result.provider,
    };
  }

  /**
   * Generates a dynamic comparison matrix for any selected technology category via live AI.
   */
  public async generateComparisons(params: {
    project: Project;
    categoryFilter: string;
    requirements?: Requirement[];
    technologies?: Technology[];
    signal?: AbortSignal;
  }): Promise<{ comparisons: TechComparisonGroup; usage: AiProviderUsage; model: string; provider: string }> {
    const cleanCat = sanitizeUserPrompt(params.categoryFilter || 'Databases', 80);
    const systemPrompt = `You are StackMatch Technology Evaluator.
Compare 3 realistic candidate technologies in the "${cleanCat}" category specifically for the given project.
Highlight exactly 1 recommended option ("isRecommended": true) that aligns best with the project's requirements.

Return strictly valid JSON:
{
  "category": "${cleanCat}",
  "title": "${cleanCat} Comparison for ${sanitizeUserPrompt(params.project.name, 80)}",
  "technologies": [
    {
      "name": "string",
      "matchScore": 90,
      "dataStructure": "architecture/data model",
      "relationships": "integration/flow pattern",
      "scalability": "string",
      "learningCurve": "Easy" | "Medium" | "Hard",
      "bestFor": "string",
      "realWorldUsage": "string",
      "community": "string",
      "isRecommended": true,
      "tradeOffs": "string"
    }
  ]
}`;

    const userPrompt = `<PROJECT>
${formatProjectContextBlock(params.project)}
Existing Stack: ${(params.technologies || []).map((t) => `${t.name} (${t.category})`).join(', ') || 'Pending'}
Requirements: ${(params.requirements || []).slice(0, 8).map((r) => r.title).join('; ') || 'From description'}
Category Requested: ${cleanCat}
</PROJECT>`;

    const result = await openCodeAiService.structuredJson({
      systemPrompt,
      userPrompt,
      validate: (raw) => validateComparisonGroup(raw, params.project.name),
      model: openCodeAiService.getFastModel(),
      temperature: 0.25,
      maxTokens: 1600,
      signal: params.signal,
    });

    return {
      comparisons: result.data,
      usage: result.usage,
      model: result.model,
      provider: result.provider,
    };
  }

  /**
   * Generates custom system architecture topology, deep architectural design, Mermaid diagram,
   * consistency validation, and technical risk analysis via live AI.
   */
  public async generateArchitectureAndRisks(params: {
    project: Project;
    requirements: Requirement[];
    technologies: Technology[];
    analysis?: IdeaAnalysisResult | null;
    signal?: AbortSignal;
  }): Promise<{
    architecture: ArchitectureNode[];
    architectureDesign: ArchitectureDesignDetails;
    validationReport: ArchitectureValidationReport;
    complexityInsight: ProjectComplexityInsight;
    usage: AiProviderUsage;
    model: string;
    provider: string;
  }> {
    const stackSummary = params.technologies.map((t) => `${t.name} [${t.category}]`).join(', ');
    const reqSummary = params.requirements.map((r) => `- ${r.title}: ${r.description}`).join('\n');

    const systemPrompt = `You are StackMatch Chief System Architect.
Design a concise, project-specific system architecture (4-6 nodes), project folder structure (4-6 paths), Mermaid flowchart diagram, consistency validation (2-3 findings), and risk assessment (3-4 risks) using ONLY the actual project requirements and selected technologies. Keep every description crisp (1-2 sentences).

Return strictly valid JSON:
{
  "architecture": [
    {
      "id": "arch_node_1",
      "name": "Component Name",
      "layer": "client" | "api" | "data" | "services" | "external",
      "layerTitle": "1. Client Tier | 2. API & Services Tier | 3. Data & Persistence Tier | 4. External Integrations",
      "technology": "Specific technology from stack",
      "description": "Component responsibilities",
      "iconName": "Layout" | "Smartphone" | "Server" | "Database" | "CreditCard" | "HardDrive" | "Layers",
      "connectsTo": ["arch_node_2"]
    }
  ],
  "architectureDesign": {
    "frontendArchitecture": "string",
    "backendArchitecture": "string",
    "apiDesign": "REST/GraphQL/WebSocket endpoints & contracts",
    "databaseDesign": "Core entities, indexing, relations/collections",
    "authAndAuthorization": "Authentication & RBAC strategy",
    "fileStorage": "Media/object storage approach or N/A",
    "aiIntegration": "AI inference/embeddings/RAG strategy or N/A",
    "externalIntegrations": "Third-party services",
    "deploymentArchitecture": "Hosting, containers, CI/CD",
    "securityConsiderations": "Threat mitigations & secrets",
    "scalabilityConsiderations": "Bottleneck scaling plan",
    "mermaidDiagram": "flowchart TD\\n  A[Client] --> B[API]",
    "projectStructure": [
      { "path": "apps/web/", "responsibility": "..." }
    ]
  },
  "validationReport": {
    "status": "consistent" | "warnings_detected" | "critical_issues",
    "score": 90,
    "summary": "string",
    "findings": [
      {
        "id": "val_1",
        "severity": "info" | "warning" | "critical",
        "category": "compatibility" | "redundancy" | "missing-layer" | "security" | "infrastructure" | "monitoring",
        "title": "string",
        "description": "string",
        "consequence": "string",
        "actionableSuggestion": "string",
        "affectedTechnologies": ["Tech"]
      }
    ]
  },
  "complexityInsight": {
    "overallComplexity": "Low" | "Medium" | "High",
    "score": 65,
    "confidenceLevel": "High" | "Moderate" | "Limited Data (Assumptions Stated)",
    "keyDrivers": ["string"],
    "bottlenecks": ["string"],
    "testingRequirements": ["string"],
    "deploymentConsiderations": ["string"],
    "risks": [
      {
        "id": "risk_1",
        "category": "technical" | "dependency" | "integration" | "security" | "bottleneck" | "maintenance",
        "title": "string",
        "severity": "low" | "medium" | "high",
        "likelihood": "low" | "medium" | "high",
        "impact": "string",
        "practicalMitigation": "string"
      }
    ]
  }
}`;

    const userPrompt = `<PROJECT>
${formatProjectContextBlock(params.project)}
</PROJECT>
<SELECTED_STACK>
${stackSummary}
</SELECTED_STACK>
<REQUIREMENTS>
${reqSummary}
</REQUIREMENTS>
${params.analysis ? `<CONSTRAINTS>\n${params.analysis.constraints.join('; ')}\n</CONSTRAINTS>` : ''}`;

    const result = await openCodeAiService.structuredJson({
      systemPrompt,
      userPrompt,
      validate: (raw) => validateArchitectureAndRisksPayload(raw, params.project.id),
      model: openCodeAiService.getPrimaryModel(),
      temperature: 0.25,
      maxTokens: 4500,
      signal: params.signal,
    });

    return {
      ...result.data,
      usage: result.usage,
      model: result.model,
      provider: result.provider,
    };
  }

  /**
   * Generates a scope-driven phased roadmap (labeled as AI estimates) and verified learning resources.
   */
  public async generateRoadmapAndResources(params: {
    project: Project;
    requirements: Requirement[];
    technologies: Technology[];
    signal?: AbortSignal;
  }): Promise<{
    roadmap: RoadmapPhase[];
    resources: ResourceItem[];
    usage: AiProviderUsage;
    model: string;
    provider: string;
  }> {
    const stackSummary = params.technologies.map((t) => t.name).join(', ');
    const reqSummary = params.requirements.map((r) => `- [${r.priority}] ${r.title}`).join('\n');

    const systemPrompt = `You are StackMatch Delivery Planner.
Create a crisp 4-phase development roadmap (3 deliverables per phase, 1 acceptance criterion per deliverable, 1-2 items for risks/testing/completion) and 4-5 curated official documentation links tailored to THIS project's actual scope and stack.
NOTE: Durations are planning estimates, not guaranteed delivery dates. Keep text concise.

Return strictly valid JSON:
{
  "roadmap": [
    {
      "phaseNumber": 1,
      "title": "Phase 1: ...",
      "duration": "2-3 weeks",
      "status": "in-progress" | "upcoming",
      "objective": "string",
      "estimatedComplexity": "Low" | "Medium" | "High",
      "prerequisites": ["string"],
      "dependencies": ["string"],
      "potentialRisks": ["string"],
      "testingRequirements": ["string"],
      "completionCriteria": ["string"],
      "deliverables": [
        {
          "title": "specific task",
          "completed": false,
          "priority": "high" | "medium" | "low",
          "acceptanceCriteria": ["measurable criterion"]
        }
      ]
    }
  ],
  "resources": [
    {
      "title": "Official documentation title",
      "category": "Official Documentation" | "Tutorials" | "Guides" | "Examples",
      "description": "why it applies to this project",
      "technology": "exact technology from stack",
      "url": "https://...",
      "difficulty": "Beginner" | "Intermediate" | "Advanced",
      "relevanceReason": "string",
      "readTimeOrDuration": "15 min read"
    }
  ]
}`;

    const userPrompt = `<PROJECT>
${formatProjectContextBlock(params.project)}
</PROJECT>
<SELECTED_STACK>
${stackSummary}
</SELECTED_STACK>
<REQUIREMENTS>
${reqSummary}
</REQUIREMENTS>`;

    const result = await openCodeAiService.structuredJson({
      systemPrompt,
      userPrompt,
      validate: validateRoadmapAndResourcesPayload,
      model: openCodeAiService.getPrimaryModel(),
      temperature: 0.25,
      maxTokens: 4500,
      signal: params.signal,
    });

    return {
      ...result.data,
      usage: result.usage,
      model: result.model,
      provider: result.provider,
    };
  }

  /**
   * Consolidates AI-generated planning artifacts into a structured ProjectContext.
   */
  public synthesizeProjectContext(params: {
    project: Project;
    requirements: Requirement[];
    technologies: Technology[];
    analysis?: IdeaAnalysisResult | null;
    estimatedComplexity?: 'Low' | 'Medium' | 'High';
    estimatedTimeline?: string;
    budgetEstimate?: string;
  }): ProjectContext {
    const fnReqs = params.requirements.filter((r) => r.type === 'functional').length;
    const nonFnReqs = params.requirements.filter((r) => r.type === 'non-functional').length;
    const selectedTechNames = params.technologies.map((t) => t.name);

    const targetUsers =
      params.analysis?.targetUsers ||
      params.project.summary?.primaryUsers ||
      ['End Users'];

    const platforms =
      params.analysis?.platformRequirements ||
      (params.project.summary?.projectType ? [params.project.summary.projectType] : ['Web Application']);

    const complexityLevel =
      params.estimatedComplexity || params.project.summary?.estimatedComplexity || 'Medium';

    const complexityFactors: string[] = [
      `${targetUsers.length} user role(s)/persona(s): ${targetUsers.join(', ')}`,
      `${params.requirements.length} scoped requirements (${fnReqs} functional, ${nonFnReqs} non-functional)`,
      `Target platforms: ${platforms.join(', ')}`,
      selectedTechNames.length
        ? `Evaluated stack (${selectedTechNames.length} technologies): ${selectedTechNames.slice(0, 5).join(', ')}`
        : 'Technology stack pending AI evaluation',
    ];

    return {
      projectId: params.project.id,
      projectName: params.project.name,
      originalIdea: params.project.description || params.project.name,
      problemStatement:
        params.analysis?.problemStatement ||
        params.project.problemStatement ||
        params.project.description ||
        'Pending AI requirement analysis.',
      targetUsers,
      platforms,
      budgetEstimate:
        params.budgetEstimate || 'AI estimate pending full stack evaluation',
      timelineEstimate:
        params.estimatedTimeline ||
        params.project.summary?.estimatedTimeline ||
        'AI estimate pending roadmap generation',
      complexityLevel,
      complexityFactors,
      functionalRequirementsCount: fnReqs,
      nonFunctionalRequirementsCount: nonFnReqs,
      selectedTechnologies: selectedTechNames,
      knownConstraints: params.analysis?.constraints || params.project.summary?.constraints || [],
      unresolvedQuestions: params.analysis?.unresolvedQuestions || [],
      assumptions: params.analysis?.assumptions || params.project.summary?.assumptions || [],
    };
  }

  /**
   * Wave 1: Generates problem analysis, requirements, and evaluated technology stack in parallel.
   */
  public async generatePlanFoundation(params: {
    project: Project;
    promptText: string;
    onboarding?: UserOnboardingData | null;
    existingAnalysis?: IdeaAnalysisResult | null;
    signal?: AbortSignal;
  }): Promise<{
    analysis: IdeaAnalysisResult;
    requirements: Requirement[];
    technologies: Technology[];
    comparisons: TechComparisonGroup;
    estimatedComplexity: 'Low' | 'Medium' | 'High';
    estimatedTimeline: string;
    budgetEstimate: string;
    usage: AiProviderUsage;
    model: string;
    provider: string;
  }> {
    const usages: AiProviderUsage[] = [];
    const existingAnalysis = params.existingAnalysis || null;
    const analysisPromise: Promise<{ analysis: IdeaAnalysisResult; usage: AiProviderUsage | null }> =
      existingAnalysis
        ? Promise.resolve({
            analysis: existingAnalysis,
            usage: null,
          })
        : this.analyzeIdea(params.promptText, params.project.name, {
            project: params.project,
            onboarding: params.onboarding,
            signal: params.signal,
          });

    const [analysisRes, reqRes, stackRes] = await Promise.all([
      analysisPromise,
      this.generateRequirements({
        project: params.project,
        analysis: existingAnalysis || undefined,
        prompt: params.promptText,
        onboarding: params.onboarding,
        signal: params.signal,
      }),
      this.recommendTechStack({
        project: params.project,
        requirements: [],
        analysis: existingAnalysis || undefined,
        onboarding: params.onboarding,
        signal: params.signal,
      }),
    ]);

    if (analysisRes.usage) usages.push(analysisRes.usage);
    usages.push(reqRes.usage, stackRes.usage);

    const totalUsage = sumUsage(usages);
    return {
      analysis: analysisRes.analysis,
      requirements: reqRes.requirements,
      technologies: stackRes.technologies,
      comparisons: stackRes.comparisons,
      estimatedComplexity: stackRes.estimatedComplexity,
      estimatedTimeline: stackRes.estimatedTimeline,
      budgetEstimate: stackRes.budgetEstimate,
      usage: totalUsage,
      model: totalUsage.model,
      provider: totalUsage.provider,
    };
  }

  /**
   * Wave 2: Generates tailored system architecture, risks, roadmap, and resources in parallel.
   */
  public async generatePlanDesign(params: {
    project: Project;
    analysis?: IdeaAnalysisResult | null;
    requirements: Requirement[];
    technologies: Technology[];
    estimatedComplexity?: 'Low' | 'Medium' | 'High';
    estimatedTimeline?: string;
    budgetEstimate?: string;
    signal?: AbortSignal;
  }): Promise<{
    architecture: ArchitectureNode[];
    architectureDesign: ArchitectureDesignDetails;
    validationReport: ArchitectureValidationReport;
    complexityInsight: ProjectComplexityInsight;
    roadmap: RoadmapPhase[];
    resources: ResourceItem[];
    context: ProjectContext;
    usage: AiProviderUsage;
    model: string;
    provider: string;
  }> {
    const [archRes, roadmapRes] = await Promise.all([
      this.generateArchitectureAndRisks({
        project: params.project,
        requirements: params.requirements,
        technologies: params.technologies,
        analysis: params.analysis || null,
        signal: params.signal,
      }),
      this.generateRoadmapAndResources({
        project: params.project,
        requirements: params.requirements,
        technologies: params.technologies,
        signal: params.signal,
      }),
    ]);

    const context = this.synthesizeProjectContext({
      project: params.project,
      requirements: params.requirements,
      technologies: params.technologies,
      analysis: params.analysis || null,
      estimatedComplexity: params.estimatedComplexity,
      estimatedTimeline: params.estimatedTimeline,
      budgetEstimate: params.budgetEstimate,
    });

    const totalUsage = sumUsage([archRes.usage, roadmapRes.usage]);
    return {
      architecture: archRes.architecture,
      architectureDesign: archRes.architectureDesign,
      validationReport: archRes.validationReport,
      complexityInsight: archRes.complexityInsight,
      roadmap: roadmapRes.roadmap,
      resources: roadmapRes.resources,
      context,
      usage: totalUsage,
      model: totalUsage.model,
      provider: totalUsage.provider,
    };
  }

  /**
   * Orchestrates complete live AI project plan generation with progress callbacks.
   */
  public async generateCompleteProjectPlan(params: {
    project: Project;
    promptText: string;
    onboarding?: UserOnboardingData | null;
    signal?: AbortSignal;
    onStageChange?: (stage: string) => void | Promise<void>;
  }): Promise<{
    analysis: IdeaAnalysisResult;
    requirements: Requirement[];
    technologies: Technology[];
    comparisons: TechComparisonGroup;
    architecture: ArchitectureNode[];
    architectureDesign: ArchitectureDesignDetails;
    validationReport: ArchitectureValidationReport;
    complexityInsight: ProjectComplexityInsight;
    roadmap: RoadmapPhase[];
    resources: ResourceItem[];
    context: ProjectContext;
    estimatedComplexity: 'Low' | 'Medium' | 'High';
    estimatedTimeline: string;
    budgetEstimate: string;
    usage: AiProviderUsage;
    model: string;
    provider: string;
  }> {
    await params.onStageChange?.('Evaluating requirements and comparing suitable technologies...');
    const foundation = await this.generatePlanFoundation({
      project: params.project,
      promptText: params.promptText,
      onboarding: params.onboarding,
      signal: params.signal,
    });

    await params.onStageChange?.('Designing application architecture & AI delivery roadmap...');
    const design = await this.generatePlanDesign({
      project: params.project,
      analysis: foundation.analysis,
      requirements: foundation.requirements,
      technologies: foundation.technologies,
      estimatedComplexity: foundation.estimatedComplexity,
      estimatedTimeline: foundation.estimatedTimeline,
      budgetEstimate: foundation.budgetEstimate,
      signal: params.signal,
    });

    await params.onStageChange?.('Validating generated output and saving blueprint...');
    const totalUsage = sumUsage([foundation.usage, design.usage]);
    return {
      analysis: foundation.analysis,
      requirements: foundation.requirements,
      technologies: foundation.technologies,
      comparisons: foundation.comparisons,
      architecture: design.architecture,
      architectureDesign: design.architectureDesign,
      validationReport: design.validationReport,
      complexityInsight: design.complexityInsight,
      roadmap: design.roadmap,
      resources: design.resources,
      context: design.context,
      estimatedComplexity: foundation.estimatedComplexity,
      estimatedTimeline: foundation.estimatedTimeline,
      budgetEstimate: foundation.budgetEstimate,
      usage: totalUsage,
      model: totalUsage.model,
      provider: totalUsage.provider,
    };
  }
}

export const aiPlanningService = new AiPlanningService();
