export type ProjectStage = 'idea' | 'requirements' | 'planning' | 'finalize';

export type ProjectStatus = 'draft' | 'in-progress' | 'completed' | 'archived';

export type RequirementType = 'functional' | 'non-functional';
export type PriorityLevel = 'high' | 'medium' | 'low';

export interface UserOnboardingData {
  roles: string[];
  technicalBackground: string;
  experienceLevel: string;
  projectInterests: string[];
  customProjectInterest?: string;
  familiarTechnologies: string[];
  customTechnologies?: string;
  goals: string[];
  completedAt?: string;
}

export interface User {
  id: string;
  name: string;
  username?: string;
  email: string;
  role?: string;
  emailVerified?: boolean;
  emailVerifiedAt?: string;
  emailDeliveryStatus?: 'pending' | 'sent' | 'failed' | 'unconfigured';
  onboardingCompleted?: boolean;
  onboardingResponses?: UserOnboardingData;
  createdAt: string;
  updatedAt?: string;
}

export interface ProjectCollaborator {
  userId?: string;
  email: string;
  name?: string;
  role: 'editor' | 'viewer';
  joinedAt: string;
}

export interface TeamInvitation {
  id: string;
  projectId: string;
  projectName: string;
  inviterId: string;
  inviterName: string;
  inviteeEmail: string;
  role: 'editor' | 'viewer';
  status: 'pending' | 'accepted' | 'rejected' | 'expired' | 'revoked';
  expiresAt: string;
  respondedAt?: string;
  createdAt: string;
}

export interface AuthResponse {
  user: User;
  token: string;
}

export interface ProjectSummary {
  projectType: string;
  primaryUsers: string[];
  industry: string;
  keyFeatures: string[];
  estimatedComplexity: 'Low' | 'Medium' | 'High';
  estimatedTimeline: string;
  goals: string[];
  targetAudience: string[];
  problemStatement?: string;
  category?: string;
  objectives?: string[];
  constraints?: string[];
  assumptions?: string[];
  exclusions?: string[];
  userRoles?: string[];
}

export interface Project {
  id: string;
  userId: string;
  name: string;
  description: string;
  status: ProjectStatus;
  currentStage: ProjectStage;
  category?: string;
  problemStatement?: string;
  summary?: ProjectSummary;
  collaborators?: ProjectCollaborator[];
  createdAt: string;
  updatedAt: string;
}

export interface CreateProjectInput {
  name: string;
  description?: string;
  problemStatement?: string;
  category?: string;
  primaryUsers?: string[];
  goals?: string[];
  objectives?: string[];
  initialRequirements?: Array<{
    title: string;
    description: string;
    type?: RequirementType;
    priority?: PriorityLevel;
    category?: string;
  }>;
  status?: ProjectStatus;
}

export interface UpdateProjectInput {
  name?: string;
  description?: string;
  status?: ProjectStatus;
  currentStage?: ProjectStage;
  category?: string;
  problemStatement?: string;
  summary?: Partial<ProjectSummary>;
}

export interface Requirement {
  id: string;
  projectId: string;
  title: string;
  description: string;
  type: RequirementType;
  priority: PriorityLevel;
  category?: string;
  userStory?: string;
  acceptanceCriteria?: string[];
  isMvpScope?: boolean;
}

export interface TechKeyInfo {
  category: string;
  type: string;
  license: string;
  learningCurve: 'Easy' | 'Medium' | 'Hard';
  scalability: 'Good' | 'High' | 'Very High' | 'Excellent';
  ecosystem: 'Moderate' | 'High' | 'Very High';
  costProfile?: 'Low / Open-Source' | 'Moderate / Tiered' | 'High / Enterprise';
}

export interface TechMetrics {
  popularity: number; // 0 to 100
  easeOfLearning: number; // 0 to 100
  scalability: number; // 0 to 100
  ecosystem: number; // 0 to 100
}

export interface Technology {
  id: string;
  name: string;
  category:
    | 'Frontend'
    | 'Backend'
    | 'Database'
    | 'Authentication'
    | 'Payments'
    | 'Deployment'
    | 'DevOps'
    | 'Cloud & Hosting'
    | 'AI Integration'
    | 'Mobile'
    | 'Storage'
    | 'Monitoring'
    | 'Caching'
    | 'Real-Time';
  tagline: string;
  description: string;
  matchScore: number; // StackMatch Suitability Assessment
  isRecommended?: boolean;
  keyInfo: TechKeyInfo;
  metrics: TechMetrics;
  whyRecommended: string[];
  benefits: string[];
  tradeOffs: string[];
  alternatives: string[];
  realWorldUsage: string;
  officialDocsUrl?: string;
  learningResourcesCount?: number;
  roleInArchitecture?: string;
  integrationConsiderations?: string[];
  complexity?: 'Low' | 'Medium' | 'High';
  costConsiderations?: string;
  compatibility?: string[];
  confidenceStatus?: 'Verified Match' | 'Recommended Estimate' | 'Alternative Option';
  scoringCriteriaExplanation?: string;
}

export interface ComparisonItem {
  name: string;
  matchScore: number;
  dataStructure?: string;
  relationships?: string;
  scalability: string;
  learningCurve: string;
  bestFor: string;
  realWorldUsage: string;
  community: string;
  isRecommended?: boolean;
  tradeOffs?: string;
}

export interface TechComparisonGroup {
  category: string;
  title: string;
  technologies: ComparisonItem[];
  availableCategories?: string[];
}

export interface ArchitectureNode {
  id: string;
  name: string;
  layer: 'client' | 'api' | 'data' | 'services' | 'external';
  layerTitle: string;
  technology: string;
  description: string;
  iconName: string;
  connectsTo: string[];
}

export type ValidationSeverity = 'info' | 'warning' | 'critical';

export interface ArchitectureValidationFinding {
  id: string;
  severity: ValidationSeverity;
  category: 'compatibility' | 'redundancy' | 'missing-layer' | 'security' | 'infrastructure' | 'monitoring';
  title: string;
  description: string;
  consequence: string;
  actionableSuggestion: string;
  affectedTechnologies?: string[];
}

export interface ArchitectureValidationReport {
  projectId: string;
  status: 'consistent' | 'warnings_detected' | 'critical_issues';
  score: number; // 0 - 100 consistency score
  summary: string;
  findings: ArchitectureValidationFinding[];
  lastValidatedAt: string;
}

export type RiskSeverity = 'low' | 'medium' | 'high';

export interface ProjectRiskItem {
  id: string;
  category: 'technical' | 'dependency' | 'integration' | 'security' | 'bottleneck' | 'maintenance';
  title: string;
  severity: RiskSeverity;
  likelihood: 'low' | 'medium' | 'high';
  impact: string;
  practicalMitigation: string;
}

export interface ProjectComplexityInsight {
  overallComplexity: 'Low' | 'Medium' | 'High';
  score: number; // 0-100
  confidenceLevel: 'High' | 'Moderate' | 'Limited Data (Assumptions Stated)';
  keyDrivers: string[];
  bottlenecks: string[];
  testingRequirements: string[];
  deploymentConsiderations: string[];
  risks: ProjectRiskItem[];
}

export interface ProjectContext {
  projectId: string;
  projectName: string;
  originalIdea: string;
  problemStatement: string;
  targetUsers: string[];
  platforms: string[];
  budgetEstimate: string;
  timelineEstimate: string;
  complexityLevel: 'Low' | 'Medium' | 'High';
  complexityFactors: string[];
  functionalRequirementsCount: number;
  nonFunctionalRequirementsCount: number;
  selectedTechnologies: string[];
  knownConstraints: string[];
  unresolvedQuestions: string[];
  assumptions: string[];
}

export interface RoadmapDeliverable {
  title: string;
  completed: boolean;
  priority?: PriorityLevel;
  acceptanceCriteria?: string[];
}

export interface RoadmapPhase {
  phaseNumber: number;
  title: string;
  duration: string;
  status: 'completed' | 'in-progress' | 'upcoming';
  objective?: string;
  estimatedComplexity?: 'Low' | 'Medium' | 'High';
  prerequisites?: string[];
  deliverables: RoadmapDeliverable[];
  dependencies?: string[];
  potentialRisks?: string[];
  testingRequirements?: string[];
  completionCriteria?: string[];
  isAiEstimate?: boolean;
}

export type ResourceCategory = 'Official Documentation' | 'YouTube' | 'Tutorials' | 'Examples' | 'Guides';

export interface ResourceItem {
  id: string;
  title: string;
  category: ResourceCategory;
  description: string;
  technology: string;
  url: string;
  difficulty?: 'Beginner' | 'Intermediate' | 'Advanced';
  relevanceReason?: string;
  readTimeOrDuration?: string;
  isVerified?: boolean;
}

export interface BlueprintSection {
  title: string;
  description: string;
  status: 'included' | 'ready';
}

export interface BlueprintChecklistItem {
  id: string;
  category: string;
  title: string;
  completed: boolean;
}

export interface ArchitectureDesignDetails {
  frontendArchitecture?: string;
  backendArchitecture?: string;
  apiDesign?: string;
  databaseDesign?: string;
  authAndAuthorization?: string;
  fileStorage?: string;
  aiIntegration?: string;
  externalIntegrations?: string;
  deploymentArchitecture?: string;
  securityConsiderations?: string;
  scalabilityConsiderations?: string;
  mermaidDiagram?: string;
  projectStructure?: Array<{ path: string; responsibility: string }>;
}

export interface ProjectBlueprint {
  projectId: string;
  projectName: string;
  generatedDate: string;
  version: string;
  sections: BlueprintSection[];
  description?: string;
  problemStatement?: string;
  category?: string;
  objectives?: string[];
  targetAudience?: string[];
  primaryUsers?: string[];
  summary?: ProjectSummary;
  requirements?: Requirement[];
  technologies?: Technology[];
  architectureNodes?: ArchitectureNode[];
  architectureDesign?: ArchitectureDesignDetails;
  roadmapPhases?: RoadmapPhase[];
  risks?: ProjectRiskItem[];
  resources?: ResourceItem[];
  checklist?: BlueprintChecklistItem[];
  aiMetadata?: {
    model: string;
    provider: string;
    generationId: string;
    generatedAt: string;
    version: number;
    estimateNotice?: string;
  };
  lastUpdated?: string;
}

export interface ProjectReport {
  id: string;
  projectId: string;
  userId: string;
  title: string;
  status: 'generating' | 'completed' | 'failed';
  completedAt?: string;
  idempotencyKey?: string;
  notificationStatus: 'pending' | 'sent' | 'failed';
  notificationSentAt?: string;
  notificationAttempts: number;
  notificationError?: string;
  blueprint: ProjectBlueprint;
  createdAt: string;
  updatedAt: string;
}

export interface FollowUpQuestion {
  id: string;
  question: string;
  context?: string;
  options: string[];
}

export interface IdeaAnalysisResult {
  problemStatement: string;
  objectives?: string[];
  targetUsers: string[];
  mainGoals: string[];
  proposedSolution: string;
  platformRequirements: string[];
  functionalRequirementsSummary?: string[];
  nonFunctionalRequirementsSummary?: string[];
  coreFeatures?: string[];
  optionalFeatures?: string[];
  confirmedRequirements?: string[];
  constraints: string[];
  assumptions: string[];
  risks?: string[];
  unresolvedQuestions: string[];
  followUpQuestions: FollowUpQuestion[];
}

export interface AiProviderUsage {
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
  latencyMs: number;
  model: string;
  provider: string;
}

export type AiGenerationStatus = 'queued' | 'processing' | 'completed' | 'failed' | 'cancelled';
export type AiGenerationOperation =
  | 'chat'
  | 'analyze-idea'
  | 'generate-plan'
  | 'regenerate-section'
  | 'comparisons';

export interface AiGenerationRecord {
  id: string;
  projectId: string;
  userId: string;
  operation: AiGenerationOperation;
  section?: string;
  prompt: string;
  normalizedRequirements?: Record<string, any>;
  model: string;
  provider: string;
  status: AiGenerationStatus;
  stage?: string;
  usage?: AiProviderUsage;
  error?: string;
  errorCode?: string;
  version: number;
  previousVersionId?: string;
  createdAt: string;
  completedAt?: string;
}

export interface MessageMetadata {
  suggestedResponses?: string[];
  stage?: ProjectStage;
  followUpQuestion?: FollowUpQuestion;
  analysisSummary?: Partial<IdeaAnalysisResult>;
  status?: 'pending' | 'sent' | 'failed';
  errorText?: string;
  isLiveAi?: boolean;
  model?: string;
  provider?: string;
  generationId?: string;
  usage?: AiProviderUsage;
  streaming?: boolean;
}

export interface Message {
  id: string;
  projectId: string;
  role: 'user' | 'assistant' | 'system';
  content: string;
  timestamp: string;
  metadata?: MessageMetadata;
}

export interface Conversation {
  id: string;
  projectId: string;
  messages: Message[];
  createdAt: string;
  updatedAt: string;
}

// API Response envelopes
export interface ApiResponse<T> {
  success: boolean;
  data?: T;
  error?: string;
  message?: string;
}
