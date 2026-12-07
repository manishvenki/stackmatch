import mongoose, { Schema } from 'mongoose';
import { AiGenerationOperation, AiGenerationStatus, AiProviderUsage } from '../types/index';

export interface IAiGeneration {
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
  result?: any;
  error?: string;
  errorCode?: string;
  version: number;
  previousVersionId?: string;
  createdAt: Date;
  completedAt?: Date | null;
  updatedAt: Date;
}

const AiGenerationSchema = new Schema<IAiGeneration>(
  {
    id: { type: String, required: true, unique: true, index: true },
    projectId: { type: String, required: true, index: true },
    userId: { type: String, required: true, index: true },
    operation: {
      type: String,
      enum: ['chat', 'analyze-idea', 'generate-plan', 'regenerate-section', 'comparisons'],
      required: true,
    },
    section: { type: String },
    prompt: { type: String, required: true },
    normalizedRequirements: { type: Schema.Types.Mixed },
    model: { type: String, required: true },
    provider: { type: String, required: true },
    status: {
      type: String,
      enum: ['queued', 'processing', 'completed', 'failed', 'cancelled'],
      default: 'processing',
      index: true,
    },
    stage: { type: String },
    usage: { type: Schema.Types.Mixed },
    result: { type: Schema.Types.Mixed },
    error: { type: String },
    errorCode: { type: String },
    version: { type: Number, default: 1 },
    previousVersionId: { type: String },
    completedAt: { type: Date, default: null },
  },
  { timestamps: true }
);

AiGenerationSchema.index({ projectId: 1, createdAt: -1 });
AiGenerationSchema.index({ userId: 1, projectId: 1, createdAt: -1 });

export const AiGenerationModel =
  mongoose.models.AiGeneration ||
  mongoose.model<IAiGeneration>('AiGeneration', AiGenerationSchema);
