import {
  IdeaAnalysisResult,
  Requirement,
  Technology,
  TechComparisonGroup,
  ArchitectureNode,
  ArchitectureDesignDetails,
  ArchitectureValidationReport,
  RoadmapPhase,
  ResourceItem,
  ProjectComplexityInsight,
  ProjectStage,
} from '../types/index';

function assertObject(val: unknown, label: string): Record<string, any> {
  if (!val || typeof val !== 'object' || Array.isArray(val)) {
    throw new Error(`${label} must be a JSON object.`);
  }
  return val as Record<string, any>;
}

function asNonEmptyString(val: unknown, label: string): string {
  if (typeof val !== 'string' || !val.trim()) {
    throw new Error(`${label} must be a non-empty string.`);
  }
  return val.trim();
}

function asStringArray(val: unknown, label: string, minItems = 0): string[] {
  if (!Array.isArray(val)) {
    throw new Error(`${label} must be an array of strings.`);
  }
  const cleaned = val
    .map((item) => (typeof item === 'string' ? item.trim() : String(item ?? '').trim()))
    .filter(Boolean);
  if (cleaned.length < minItems) {
    throw new Error(`${label} must contain at least ${minItems} item(s).`);
  }
  return cleaned;
}

function clampScore(val: unknown, fallback = 85): number {
  const n = typeof val === 'number' ? val : Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(1, Math.min(100, Math.round(n)));
}

const VALID_TECH_CATEGORIES: Technology['category'][] = [
  'Frontend',
  'Backend',
  'Database',
  'Authentication',
  'Payments',
  'Deployment',
  'DevOps',
  'Cloud & Hosting',
  'AI Integration',
  'Mobile',
  'Storage',
  'Monitoring',
  'Caching',
  'Real-Time',
];

function normalizeTechCategory(raw: unknown): Technology['category'] {
  const s = String(raw || '').trim();
  const exact = VALID_TECH_CATEGORIES.find((c) => c.toLowerCase() === s.toLowerCase());
  if (exact) return exact;
  const lower = s.toLowerCase();
  if (lower.includes('front') || lower.includes('ui')) return 'Frontend';
  if (lower.includes('back') || lower.includes('api') || lower.includes('server')) return 'Backend';
  if (lower.includes('data') || lower.includes('sql') || lower.includes('db')) return 'Database';
  if (lower.includes('auth') || lower.includes('identity') || lower.includes('security')) return 'Authentication';
  if (lower.includes('pay') || lower.includes('billing') || lower.includes('fintech')) return 'Payments';
  if (lower.includes('devops') || lower.includes('ci') || lower.includes('container') || lower.includes('docker')) return 'DevOps';
  if (lower.includes('cloud') || lower.includes('host')) return 'Cloud & Hosting';
  if (lower.includes('ai') || lower.includes('llm') || lower.includes('ml') || lower.includes('vector')) return 'AI Integration';
  if (lower.includes('mobile') || lower.includes('ios') || lower.includes('android')) return 'Mobile';
  if (lower.includes('stor') || lower.includes('s3') || lower.includes('media')) return 'Storage';
  if (lower.includes('monit') || lower.includes('observ') || lower.includes('log')) return 'Monitoring';
  if (lower.includes('cach') || lower.includes('redis')) return 'Caching';
  if (lower.includes('real') || lower.includes('socket') || lower.includes('stream')) return 'Real-Time';
  return 'Deployment';
}

export function validateChatTurnResponse(raw: unknown): {
  reply: string;
  stage: ProjectStage;
  suggestedResponses: string[];
  followUpQuestion?: {
    id: string;
    question: string;
    context?: string;
    options: string[];
  };
} {
  const obj = assertObject(raw, 'ChatTurnResponse');
  const reply = asNonEmptyString(obj.reply ?? obj.content ?? obj.message, 'reply');
  const rawStage = String(obj.stage || 'requirements').toLowerCase();
  const stage: ProjectStage = (['idea', 'requirements', 'planning', 'finalize'] as ProjectStage[]).includes(
    rawStage as ProjectStage
  )
    ? (rawStage as ProjectStage)
    : 'requirements';

  const suggestedResponses = Array.isArray(obj.suggestedResponses)
    ? obj.suggestedResponses
        .map((s: any) => String(s || '').trim())
        .filter(Boolean)
        .slice(0, 4)
    : [];

  let followUpQuestion;
  if (obj.followUpQuestion && typeof obj.followUpQuestion === 'object') {
    const fq = obj.followUpQuestion as Record<string, any>;
    if (typeof fq.question === 'string' && fq.question.trim() && Array.isArray(fq.options) && fq.options.length > 0) {
      followUpQuestion = {
        id: typeof fq.id === 'string' && fq.id.trim() ? fq.id.trim() : `fq_${Date.now()}`,
        question: fq.question.trim(),
        context: typeof fq.context === 'string' ? fq.context.trim() : undefined,
        options: fq.options.map((o: any) => String(o || '').trim()).filter(Boolean).slice(0, 4),
      };
    }
  }

  return { reply, stage, suggestedResponses, followUpQuestion };
}

export function validateIdeaAnalysis(raw: unknown): IdeaAnalysisResult {
  const obj = assertObject(raw, 'IdeaAnalysisResult');
  const problemStatement = asNonEmptyString(obj.problemStatement, 'problemStatement');
  const targetUsers = asStringArray(obj.targetUsers, 'targetUsers', 1);
  const mainGoals = asStringArray(obj.mainGoals ?? obj.objectives, 'mainGoals', 1);
  const objectives = obj.objectives ? asStringArray(obj.objectives, 'objectives', 1) : mainGoals;
  const proposedSolution = asNonEmptyString(obj.proposedSolution, 'proposedSolution');
  const platformRequirements = asStringArray(obj.platformRequirements, 'platformRequirements', 1);
  const constraints = asStringArray(obj.constraints ?? [], 'constraints', 0);
  const assumptions = asStringArray(obj.assumptions ?? [], 'assumptions', 0);
  const unresolvedQuestions = asStringArray(
    obj.unresolvedQuestions ?? obj.missingInformation ?? [],
    'unresolvedQuestions',
    0
  );
  const coreFeatures = Array.isArray(obj.coreFeatures) ? asStringArray(obj.coreFeatures, 'coreFeatures', 0) : [];
  const optionalFeatures = Array.isArray(obj.optionalFeatures)
    ? asStringArray(obj.optionalFeatures, 'optionalFeatures', 0)
    : [];
  const confirmedRequirements = Array.isArray(obj.confirmedRequirements)
    ? asStringArray(obj.confirmedRequirements, 'confirmedRequirements', 0)
    : [];
  const risks = Array.isArray(obj.risks) ? asStringArray(obj.risks, 'risks', 0) : [];

  const followUpQuestions = Array.isArray(obj.followUpQuestions)
    ? obj.followUpQuestions
        .filter((q: any) => q && typeof q.question === 'string' && Array.isArray(q.options) && q.options.length > 0)
        .map((q: any, idx: number) => ({
          id: typeof q.id === 'string' && q.id.trim() ? q.id.trim() : `q_${idx + 1}`,
          question: q.question.trim(),
          context: typeof q.context === 'string' ? q.context.trim() : undefined,
          options: q.options.map((o: any) => String(o || '').trim()).filter(Boolean).slice(0, 4),
        }))
    : [];

  return {
    problemStatement,
    objectives,
    targetUsers,
    mainGoals,
    proposedSolution,
    platformRequirements,
    functionalRequirementsSummary: Array.isArray(obj.functionalRequirementsSummary)
      ? asStringArray(obj.functionalRequirementsSummary, 'functionalRequirementsSummary', 0)
      : undefined,
    nonFunctionalRequirementsSummary: Array.isArray(obj.nonFunctionalRequirementsSummary)
      ? asStringArray(obj.nonFunctionalRequirementsSummary, 'nonFunctionalRequirementsSummary', 0)
      : undefined,
    coreFeatures,
    optionalFeatures,
    confirmedRequirements,
    constraints,
    assumptions,
    risks,
    unresolvedQuestions,
    followUpQuestions,
  };
}

export function validateRequirementsList(raw: unknown, projectId: string): Requirement[] {
  const obj = assertObject(raw, 'RequirementsPayload');
  const arr = Array.isArray(obj.requirements) ? obj.requirements : null;
  if (!arr || arr.length === 0) {
    throw new Error('requirements must be a non-empty array.');
  }

  return arr.map((item: any, idx: number) => {
    const r = assertObject(item, `requirements[${idx}]`);
    const type = String(r.type || 'functional').toLowerCase() === 'non-functional' ? 'non-functional' : 'functional';
    const rawPri = String(r.priority || 'medium').toLowerCase();
    const priority: Requirement['priority'] =
      rawPri === 'high' || rawPri === 'low' ? (rawPri as 'high' | 'low') : 'medium';
    return {
      id: `req_${Date.now()}_${idx + 1}`,
      projectId,
      title: asNonEmptyString(r.title, `requirements[${idx}].title`),
      description: asNonEmptyString(r.description, `requirements[${idx}].description`),
      type,
      priority,
      category: typeof r.category === 'string' && r.category.trim() ? r.category.trim() : 'Core Scope',
      userStory: typeof r.userStory === 'string' && r.userStory.trim() ? r.userStory.trim() : undefined,
      acceptanceCriteria: Array.isArray(r.acceptanceCriteria)
        ? r.acceptanceCriteria.map((a: any) => String(a || '').trim()).filter(Boolean)
        : undefined,
      isMvpScope: typeof r.isMvpScope === 'boolean' ? r.isMvpScope : priority === 'high',
    };
  });
}

export function validateTechStackPayload(
  raw: unknown,
  projectName: string
): {
  technologies: Technology[];
  comparisons: TechComparisonGroup;
  estimatedComplexity: 'Low' | 'Medium' | 'High';
  estimatedTimeline: string;
  budgetEstimate: string;
} {
  const obj = assertObject(raw, 'TechStackPayload');
  const rawTechs = Array.isArray(obj.technologies) ? obj.technologies : null;
  if (!rawTechs || rawTechs.length < 3) {
    throw new Error('technologies must contain at least 3 tailored recommendations.');
  }

  const technologies: Technology[] = rawTechs.map((item: any, idx: number) => {
    const t = assertObject(item, `technologies[${idx}]`);
    const name = asNonEmptyString(t.name, `technologies[${idx}].name`);
    const category = normalizeTechCategory(t.category);
    const keyInfoRaw = typeof t.keyInfo === 'object' && t.keyInfo ? t.keyInfo : {};
    const metricsRaw = typeof t.metrics === 'object' && t.metrics ? t.metrics : {};
    const rawCurve = String(keyInfoRaw.learningCurve || t.learningCurve || 'Medium');
    const learningCurve: Technology['keyInfo']['learningCurve'] =
      rawCurve === 'Easy' || rawCurve === 'Hard' ? rawCurve : 'Medium';
    const rawScal = String(keyInfoRaw.scalability || 'High');
    const scalability: Technology['keyInfo']['scalability'] =
      rawScal === 'Good' || rawScal === 'Very High' || rawScal === 'Excellent' ? rawScal : 'High';
    const rawEco = String(keyInfoRaw.ecosystem || 'High');
    const ecosystem: Technology['keyInfo']['ecosystem'] =
      rawEco === 'Moderate' || rawEco === 'Very High' ? rawEco : 'High';
    const rawComp = String(t.complexity || 'Medium');
    const complexity: Technology['complexity'] =
      rawComp === 'Low' || rawComp === 'High' ? rawComp : 'Medium';

    return {
      id: `tech_${name.toLowerCase().replace(/[^a-z0-9]+/g, '_')}_${idx + 1}`,
      name,
      category,
      tagline: asNonEmptyString(t.tagline || t.reason, `technologies[${idx}].tagline`),
      description: asNonEmptyString(t.description || t.tagline, `technologies[${idx}].description`),
      matchScore: clampScore(t.matchScore, 88),
      isRecommended: typeof t.isRecommended === 'boolean' ? t.isRecommended : true,
      keyInfo: {
        category: String(keyInfoRaw.category || category),
        type: String(keyInfoRaw.type || `${category} Solution`),
        license: String(keyInfoRaw.license || 'Open Source / Standard'),
        learningCurve,
        scalability,
        ecosystem,
        costProfile:
          keyInfoRaw.costProfile === 'Moderate / Tiered' || keyInfoRaw.costProfile === 'High / Enterprise'
            ? keyInfoRaw.costProfile
            : 'Low / Open-Source',
      },
      metrics: {
        popularity: clampScore(metricsRaw.popularity, 88),
        easeOfLearning: clampScore(metricsRaw.easeOfLearning, 80),
        scalability: clampScore(metricsRaw.scalability, 88),
        ecosystem: clampScore(metricsRaw.ecosystem, 90),
      },
      whyRecommended: asStringArray(t.whyRecommended ?? [t.tagline || t.description], `technologies[${idx}].whyRecommended`, 1),
      benefits: asStringArray(t.benefits ?? t.advantages ?? t.whyRecommended, `technologies[${idx}].benefits`, 1),
      tradeOffs: asStringArray(t.tradeOffs ?? t.limitations ?? ['Requires standard engineering configuration'], `technologies[${idx}].tradeOffs`, 1),
      alternatives: asStringArray(t.alternatives ?? [], `technologies[${idx}].alternatives`, 0),
      realWorldUsage: typeof t.realWorldUsage === 'string' && t.realWorldUsage.trim()
        ? t.realWorldUsage.trim()
        : `Selected specifically for ${projectName} requirements.`,
      officialDocsUrl: typeof t.officialDocsUrl === 'string' ? t.officialDocsUrl.trim() : undefined,
      roleInArchitecture: typeof t.roleInArchitecture === 'string' ? t.roleInArchitecture.trim() : undefined,
      integrationConsiderations: Array.isArray(t.integrationConsiderations)
        ? asStringArray(t.integrationConsiderations, `technologies[${idx}].integrationConsiderations`, 0)
        : undefined,
      complexity,
      costConsiderations: typeof t.costConsiderations === 'string' ? t.costConsiderations.trim() : undefined,
      compatibility: Array.isArray(t.compatibility)
        ? asStringArray(t.compatibility, `technologies[${idx}].compatibility`, 0)
        : undefined,
      confidenceStatus: 'Recommended Estimate',
      scoringCriteriaExplanation:
        typeof t.scoringCriteriaExplanation === 'string' && t.scoringCriteriaExplanation.trim()
          ? t.scoringCriteriaExplanation.trim()
          : 'AI suitability assessment weighted against project constraints, team context, and scalability needs.',
    };
  });

  const comparisons = validateComparisonGroup(
    obj.comparisons || {
      category: 'Primary Stack Trade-offs',
      title: `Technology Comparison Matrix for ${projectName}`,
      technologies: technologies.slice(0, 3).map((tech) => ({
        name: tech.name,
        matchScore: tech.matchScore,
        dataStructure: tech.keyInfo.type,
        relationships: tech.roleInArchitecture || tech.category,
        scalability: tech.keyInfo.scalability,
        learningCurve: tech.keyInfo.learningCurve,
        bestFor: tech.tagline,
        realWorldUsage: tech.realWorldUsage,
        community: tech.keyInfo.ecosystem,
        isRecommended: true,
        tradeOffs: tech.tradeOffs[0],
      })),
    },
    projectName
  );

  const rawComplexity = String(obj.estimatedComplexity || 'Medium');
  const estimatedComplexity: 'Low' | 'Medium' | 'High' =
    rawComplexity === 'Low' || rawComplexity === 'High' ? rawComplexity : 'Medium';

  return {
    technologies,
    comparisons,
    estimatedComplexity,
    estimatedTimeline:
      typeof obj.estimatedTimeline === 'string' && obj.estimatedTimeline.trim()
        ? obj.estimatedTimeline.trim()
        : 'AI estimate: 8–16 weeks for MVP (subject to team size & scope)',
    budgetEstimate:
      typeof obj.budgetEstimate === 'string' && obj.budgetEstimate.trim()
        ? obj.budgetEstimate.trim()
        : 'AI estimate based on selected managed & open-source infrastructure',
  };
}

export function validateComparisonGroup(raw: unknown, projectName: string): TechComparisonGroup {
  const obj = assertObject(raw, 'TechComparisonGroup');
  const items = Array.isArray(obj.technologies) ? obj.technologies : null;
  if (!items || items.length < 2) {
    throw new Error('comparisons.technologies must contain at least 2 candidate technologies.');
  }

  return {
    category: typeof obj.category === 'string' && obj.category.trim() ? obj.category.trim() : 'Databases',
    title:
      typeof obj.title === 'string' && obj.title.trim()
        ? obj.title.trim()
        : `Comparison Matrix for ${projectName}`,
    availableCategories: ['Databases', 'Frontend', 'Backend', 'Authentication', 'Cloud & Hosting', 'DevOps', 'AI Integration'],
    technologies: items.map((item: any, idx: number) => {
      const c = assertObject(item, `comparisons.technologies[${idx}]`);
      return {
        name: asNonEmptyString(c.name, `comparisons.technologies[${idx}].name`),
        matchScore: clampScore(c.matchScore, 80),
        dataStructure: typeof c.dataStructure === 'string' ? c.dataStructure : 'Modern Architecture',
        relationships: typeof c.relationships === 'string' ? c.relationships : 'Modular Integration',
        scalability: asNonEmptyString(c.scalability || 'High', `comparisons.technologies[${idx}].scalability`),
        learningCurve: asNonEmptyString(c.learningCurve || 'Medium', `comparisons.technologies[${idx}].learningCurve`),
        bestFor: asNonEmptyString(c.bestFor || 'Tailored workload', `comparisons.technologies[${idx}].bestFor`),
        realWorldUsage: typeof c.realWorldUsage === 'string' ? c.realWorldUsage : 'Production industry adoption',
        community: typeof c.community === 'string' ? c.community : 'Active ecosystem',
        isRecommended: Boolean(c.isRecommended),
        tradeOffs: typeof c.tradeOffs === 'string' ? c.tradeOffs : undefined,
      };
    }),
  };
}

export function validateArchitectureAndRisksPayload(
  raw: unknown,
  projectId: string
): {
  architecture: ArchitectureNode[];
  architectureDesign: ArchitectureDesignDetails;
  validationReport: ArchitectureValidationReport;
  complexityInsight: ProjectComplexityInsight;
} {
  const obj = assertObject(raw, 'ArchitecturePayload');
  const rawNodes = Array.isArray(obj.architecture) ? obj.architecture : null;
  if (!rawNodes || rawNodes.length < 3) {
    throw new Error('architecture must contain at least 3 architectural nodes.');
  }

  const validLayers: ArchitectureNode['layer'][] = ['client', 'api', 'data', 'services', 'external'];
  const architecture: ArchitectureNode[] = rawNodes.map((n: any, idx: number) => {
    const node = assertObject(n, `architecture[${idx}]`);
    const rawLayer = String(node.layer || 'services').toLowerCase();
    const layer: ArchitectureNode['layer'] = validLayers.includes(rawLayer as any)
      ? (rawLayer as ArchitectureNode['layer'])
      : 'services';

    return {
      id: typeof node.id === 'string' && node.id.trim() ? node.id.trim() : `arch_node_${idx + 1}`,
      name: asNonEmptyString(node.name, `architecture[${idx}].name`),
      layer,
      layerTitle: typeof node.layerTitle === 'string' && node.layerTitle.trim() ? node.layerTitle.trim() : layer.toUpperCase(),
      technology: asNonEmptyString(node.technology, `architecture[${idx}].technology`),
      description: asNonEmptyString(node.description, `architecture[${idx}].description`),
      iconName: typeof node.iconName === 'string' && node.iconName.trim() ? node.iconName.trim() : 'Server',
      connectsTo: Array.isArray(node.connectsTo)
        ? node.connectsTo.map((c: any) => String(c || '').trim()).filter(Boolean)
        : [],
    };
  });

  const designRaw = typeof obj.architectureDesign === 'object' && obj.architectureDesign ? obj.architectureDesign : {};
  const architectureDesign: ArchitectureDesignDetails = {
    frontendArchitecture: typeof designRaw.frontendArchitecture === 'string' ? designRaw.frontendArchitecture : undefined,
    backendArchitecture: typeof designRaw.backendArchitecture === 'string' ? designRaw.backendArchitecture : undefined,
    apiDesign: typeof designRaw.apiDesign === 'string' ? designRaw.apiDesign : undefined,
    databaseDesign: typeof designRaw.databaseDesign === 'string' ? designRaw.databaseDesign : undefined,
    authAndAuthorization: typeof designRaw.authAndAuthorization === 'string' ? designRaw.authAndAuthorization : undefined,
    fileStorage: typeof designRaw.fileStorage === 'string' ? designRaw.fileStorage : undefined,
    aiIntegration: typeof designRaw.aiIntegration === 'string' ? designRaw.aiIntegration : undefined,
    externalIntegrations: typeof designRaw.externalIntegrations === 'string' ? designRaw.externalIntegrations : undefined,
    deploymentArchitecture: typeof designRaw.deploymentArchitecture === 'string' ? designRaw.deploymentArchitecture : undefined,
    securityConsiderations: typeof designRaw.securityConsiderations === 'string' ? designRaw.securityConsiderations : undefined,
    scalabilityConsiderations: typeof designRaw.scalabilityConsiderations === 'string' ? designRaw.scalabilityConsiderations : undefined,
    mermaidDiagram: typeof designRaw.mermaidDiagram === 'string' ? designRaw.mermaidDiagram : undefined,
    projectStructure: Array.isArray(designRaw.projectStructure)
      ? designRaw.projectStructure
          .filter((p: any) => p && typeof p.path === 'string' && typeof p.responsibility === 'string')
          .map((p: any) => ({ path: p.path.trim(), responsibility: p.responsibility.trim() }))
      : undefined,
  };

  const valRaw = typeof obj.validationReport === 'object' && obj.validationReport ? obj.validationReport : {};
  const rawStatus = String(valRaw.status || 'consistent');
  const valStatus: ArchitectureValidationReport['status'] =
    rawStatus === 'warnings_detected' || rawStatus === 'critical_issues' ? rawStatus : 'consistent';

  const validationReport: ArchitectureValidationReport = {
    projectId,
    status: valStatus,
    score: clampScore(valRaw.score, 90),
    summary:
      typeof valRaw.summary === 'string' && valRaw.summary.trim()
        ? valRaw.summary.trim()
        : 'AI architecture consistency evaluation completed.',
    findings: Array.isArray(valRaw.findings)
      ? valRaw.findings.map((f: any, idx: number) => ({
          id: typeof f.id === 'string' && f.id.trim() ? f.id.trim() : `val_${idx + 1}`,
          severity: f.severity === 'critical' || f.severity === 'warning' ? f.severity : 'info',
          category: f.category || 'compatibility',
          title: asNonEmptyString(f.title || 'Architecture Advisory', `findings[${idx}].title`),
          description: asNonEmptyString(f.description || 'Review architectural boundary.', `findings[${idx}].description`),
          consequence: typeof f.consequence === 'string' && f.consequence.trim() ? f.consequence.trim() : 'Operational impact if unaddressed.',
          actionableSuggestion: typeof f.actionableSuggestion === 'string' && f.actionableSuggestion.trim() ? f.actionableSuggestion.trim() : 'Implement standard mitigation.',
          affectedTechnologies: Array.isArray(f.affectedTechnologies) ? f.affectedTechnologies.map(String) : undefined,
        }))
      : [],
    lastValidatedAt: new Date().toISOString(),
  };

  const compRaw = typeof obj.complexityInsight === 'object' && obj.complexityInsight ? obj.complexityInsight : {};
  const overallComp =
    compRaw.overallComplexity === 'Low' || compRaw.overallComplexity === 'High'
      ? compRaw.overallComplexity
      : 'Medium';

  const complexityInsight: ProjectComplexityInsight = {
    overallComplexity: overallComp,
    score: clampScore(compRaw.score, 62),
    confidenceLevel:
      compRaw.confidenceLevel === 'Moderate' || compRaw.confidenceLevel === 'Limited Data (Assumptions Stated)'
        ? compRaw.confidenceLevel
        : 'High',
    keyDrivers: asStringArray(compRaw.keyDrivers ?? ['Domain workflows & integration boundaries'], 'keyDrivers', 1),
    bottlenecks: asStringArray(compRaw.bottlenecks ?? ['Peak load & external API latency'], 'bottlenecks', 1),
    testingRequirements: asStringArray(compRaw.testingRequirements ?? ['Unit, integration, and end-to-end verification'], 'testingRequirements', 1),
    deploymentConsiderations: asStringArray(compRaw.deploymentConsiderations ?? ['Automated CI/CD & secret management'], 'deploymentConsiderations', 1),
    risks: Array.isArray(compRaw.risks) && compRaw.risks.length > 0
      ? compRaw.risks.map((r: any, idx: number) => ({
          id: typeof r.id === 'string' && r.id.trim() ? r.id.trim() : `risk_${idx + 1}`,
          category: r.category || 'technical',
          title: asNonEmptyString(r.title || 'Technical Risk', `risks[${idx}].title`),
          severity: r.severity === 'high' || r.severity === 'low' ? r.severity : 'medium',
          likelihood: r.likelihood === 'high' || r.likelihood === 'low' ? r.likelihood : 'medium',
          impact: asNonEmptyString(r.impact || 'Operational impact', `risks[${idx}].impact`),
          practicalMitigation: asNonEmptyString(r.practicalMitigation || 'Apply architectural safeguard', `risks[${idx}].practicalMitigation`),
        }))
      : [
          {
            id: 'risk_1',
            category: 'technical',
            title: 'Integration & Scaling Bottleneck',
            severity: 'medium',
            likelihood: 'medium',
            impact: 'Service degradation under unexpected concurrency.',
            practicalMitigation: 'Add monitoring, timeouts, and horizontal scaling.',
          },
        ],
  };

  return { architecture, architectureDesign, validationReport, complexityInsight };
}

export function validateRoadmapAndResourcesPayload(raw: unknown): {
  roadmap: RoadmapPhase[];
  resources: ResourceItem[];
} {
  const obj = assertObject(raw, 'RoadmapResourcesPayload');
  const rawPhases = Array.isArray(obj.roadmap) ? obj.roadmap : null;
  if (!rawPhases || rawPhases.length < 2) {
    throw new Error('roadmap must contain at least 2 development phases.');
  }

  const roadmap: RoadmapPhase[] = rawPhases.map((p: any, idx: number) => {
    const phase = assertObject(p, `roadmap[${idx}]`);
    const rawDeliverables = Array.isArray(phase.deliverables) ? phase.deliverables : [];
    if (rawDeliverables.length === 0) {
      throw new Error(`roadmap[${idx}].deliverables must not be empty.`);
    }
    const rawStatus = String(phase.status || (idx === 0 ? 'in-progress' : 'upcoming')).toLowerCase();
    const status: RoadmapPhase['status'] =
      rawStatus === 'completed' || rawStatus === 'in-progress' ? rawStatus : 'upcoming';
    const rawComp = String(phase.estimatedComplexity || 'Medium');
    const estimatedComplexity: RoadmapPhase['estimatedComplexity'] =
      rawComp === 'Low' || rawComp === 'High' ? rawComp : 'Medium';

    return {
      phaseNumber: typeof phase.phaseNumber === 'number' ? phase.phaseNumber : idx + 1,
      title: asNonEmptyString(phase.title, `roadmap[${idx}].title`),
      duration: `${asNonEmptyString(phase.duration, `roadmap[${idx}].duration`)} (AI estimate)`,
      status,
      objective: typeof phase.objective === 'string' ? phase.objective.trim() : undefined,
      estimatedComplexity,
      prerequisites: Array.isArray(phase.prerequisites)
        ? phase.prerequisites.map((x: any) => String(x || '').trim()).filter(Boolean)
        : undefined,
      deliverables: rawDeliverables.map((d: any) => {
        const del = assertObject(d, `roadmap[${idx}].deliverables`);
        const rawPri = String(del.priority || 'medium').toLowerCase();
        return {
          title: asNonEmptyString(del.title, 'deliverable.title'),
          completed: Boolean(del.completed),
          priority: rawPri === 'high' || rawPri === 'low' ? (rawPri as 'high' | 'low') : 'medium',
          acceptanceCriteria: Array.isArray(del.acceptanceCriteria)
            ? del.acceptanceCriteria.map((a: any) => String(a || '').trim()).filter(Boolean)
            : undefined,
        };
      }),
      dependencies: Array.isArray(phase.dependencies)
        ? phase.dependencies.map((x: any) => String(x || '').trim()).filter(Boolean)
        : undefined,
      potentialRisks: Array.isArray(phase.potentialRisks)
        ? phase.potentialRisks.map((x: any) => String(x || '').trim()).filter(Boolean)
        : undefined,
      testingRequirements: Array.isArray(phase.testingRequirements)
        ? phase.testingRequirements.map((x: any) => String(x || '').trim()).filter(Boolean)
        : undefined,
      completionCriteria: Array.isArray(phase.completionCriteria)
        ? phase.completionCriteria.map((x: any) => String(x || '').trim()).filter(Boolean)
        : undefined,
      isAiEstimate: true,
    };
  });

  const rawResources = Array.isArray(obj.resources) ? obj.resources : [];
  const validCategories: ResourceItem['category'][] = [
    'Official Documentation',
    'YouTube',
    'Tutorials',
    'Examples',
    'Guides',
  ];

  const resources: ResourceItem[] = rawResources
    .filter((r: any) => r && typeof r.title === 'string' && typeof r.url === 'string' && /^https?:\/\//i.test(r.url))
    .map((r: any, idx: number) => {
      const cat = validCategories.find((c) => c.toLowerCase() === String(r.category || '').toLowerCase()) || 'Official Documentation';
      const diff =
        r.difficulty === 'Beginner' || r.difficulty === 'Advanced' ? r.difficulty : 'Intermediate';
      return {
        id: `res_${Date.now()}_${idx + 1}`,
        title: r.title.trim(),
        category: cat,
        description: typeof r.description === 'string' && r.description.trim() ? r.description.trim() : r.title.trim(),
        technology: typeof r.technology === 'string' && r.technology.trim() ? r.technology.trim() : 'Architecture',
        url: r.url.trim(),
        difficulty: diff,
        relevanceReason: typeof r.relevanceReason === 'string' ? r.relevanceReason.trim() : undefined,
        readTimeOrDuration: typeof r.readTimeOrDuration === 'string' ? r.readTimeOrDuration.trim() : '15 min read',
        isVerified: true,
      };
    });

  if (resources.length === 0) {
    throw new Error('resources must contain at least 1 valid resource with an https URL.');
  }

  return { roadmap, resources };
}
