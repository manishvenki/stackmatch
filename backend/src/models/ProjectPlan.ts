import mongoose, { Schema } from 'mongoose';

export interface IProjectPlan {
  projectId: string;
  userId: string;
  version: number;
  analysis?: any;
  requirements: any[];
  technologies: any[];
  comparisons?: any;
  comparisonsByCategory?: Record<string, any>;
  architecture: any[];
  architectureDesign?: any;
  roadmap: any[];
  resources: any[];
  context?: any;
  validationReport?: any;
  complexityInsight?: any;
  previousVersions: Array<{
    version: number;
    savedAt: string;
    generationId?: string;
    model?: string;
    analysis?: any;
    requirements?: any[];
    technologies?: any[];
    architecture?: any[];
    roadmap?: any[];
  }>;
  createdAt: Date;
  updatedAt: Date;
}

const ProjectPlanSchema = new Schema<IProjectPlan>(
  {
    projectId: { type: String, required: true, unique: true, index: true },
    userId: { type: String, required: true, index: true },
    version: { type: Number, default: 1 },
    analysis: { type: Schema.Types.Mixed },
    requirements: { type: [Schema.Types.Mixed] as any, default: [] },
    technologies: { type: [Schema.Types.Mixed] as any, default: [] },
    comparisons: { type: Schema.Types.Mixed },
    comparisonsByCategory: { type: Schema.Types.Mixed, default: {} },
    architecture: { type: [Schema.Types.Mixed] as any, default: [] },
    architectureDesign: { type: Schema.Types.Mixed },
    roadmap: { type: [Schema.Types.Mixed] as any, default: [] },
    resources: { type: [Schema.Types.Mixed] as any, default: [] },
    context: { type: Schema.Types.Mixed },
    validationReport: { type: Schema.Types.Mixed },
    complexityInsight: { type: Schema.Types.Mixed },
    previousVersions: { type: [Schema.Types.Mixed] as any, default: [] },
  },
  { timestamps: true }
);

export const ProjectPlanModel =
  mongoose.models.ProjectPlan ||
  mongoose.model<IProjectPlan>('ProjectPlan', ProjectPlanSchema);
